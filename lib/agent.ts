import { CONFIG } from './config'
import { CRM_MAP } from './crm-map'
import { adoptToken, currentToken, debounceAndClaim, releaseLock } from './buffer'
import { appendMessage, getHistory } from './history'
import { getContactName, getLead, getLeadPhone, patchLead, tagNames, type KommoLead } from './kommo'
import { podeAtender, pausaGeral } from './liberados'
import { generateReply, nomeDito } from './llm'
import { runTool } from './tools'
import { sendReply } from './transport'
import { CARTAO_NO_HISTORICO, CARTAO_VITORIA } from './vagas'
import { logExec } from './execlog'
import { calculateExecutionCost } from './cost'

/**
 * O ciclo de uma resposta: espera a rajada → confere o gate → gera → envia → registra.
 * Gate (fail-closed): funil da Triagem + tag `sofi` + sem tag de atendimento humano.
 */
export function gateDoLead(lead: KommoLead): { ok: boolean; motivo: string } {
  const tags = tagNames(lead)
  if (lead.pipeline_id !== CRM_MAP.pipelineId) return { ok: false, motivo: 'fora do funil da Triagem' }
  if (CONFIG.gateTag && !tags.includes(CONFIG.gateTag)) return { ok: false, motivo: `sem a tag ${CONFIG.gateTag}` }
  if (tags.includes(CONFIG.humanTag)) return { ok: false, motivo: 'atendimento humano' }
  if (lead.status_id === 142 || lead.status_id === 143) return { ok: false, motivo: 'card fechado' }
  return { ok: true, motivo: 'ok' }
}

const ROTULOS: Record<number, string> = {
  [CRM_MAP.fields.tipoEvento.id]: 'Tipo de evento',
  [CRM_MAP.fields.dataFesta.id]: 'Data da festa',
  [CRM_MAP.fields.periodo.id]: 'Período',
  [CRM_MAP.fields.convidados.id]: 'Convidados',
  [CRM_MAP.fields.aniversariante.id]: 'Aniversariante',
  [CRM_MAP.fields.idade.id]: 'Idade',
  [CRM_MAP.fields.conheceEspaco.id]: 'Conhece o espaço',
  [CRM_MAP.fields.interesseVisita.id]: 'Interesse em visita',
  [CRM_MAP.fields.preferenciaVisita.id]: 'Preferência de visita',
  [CRM_MAP.fields.clienteDaCasa.id]: 'Cliente da casa',
}

export function dadosDoCard(lead: KommoLead): string {
  const out: string[] = []
  for (const f of lead.custom_fields_values || []) {
    const rot = ROTULOS[f.field_id]
    let v = f.values?.[0]?.value
    if (!rot || v === undefined || v === null || v === '') continue
    if (f.field_id === CRM_MAP.fields.dataFesta.id) v = new Date(Number(v) * 1000).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })
    out.push(`${rot}: ${v}`)
  }
  return out.join('; ')
}

export interface OpcoesTurno {
  /** ordem do sistema sem mensagem nova do cliente (finalizar currículo, follow-up) */
  instrucao?: string
  /** se o modelo não passar o card, o código passa como Currículo / vaga */
  garantirPassagem?: boolean
  /** tira emoji da resposta (follow-up) */
  semEmoji?: boolean
  /** follow-up: conversa até a última fala da Sofi, sem ferramentas */
  modoFollow?: boolean
}

/** Devolve true se a resposta saiu (ou foi gerada no modo teste). */
export async function processLead(leadId: number, webhookId: string, esperaSegundos?: number, opts: OpcoesTurno = {}): Promise<boolean> {
  const { instrucao } = opts
  const claim = await debounceAndClaim(leadId, webhookId, esperaSegundos)
  if (!claim.proceed) return false
  const t0 = Date.now()
  try {
    for (let rodada = 0; rodada < 2; rodada++) {
      const lead = await getLead(leadId)
      const gate = gateDoLead(lead)
      if (!gate.ok) {
        await logExec({ ts: new Date().toISOString(), leadId, resultado: 'pulou', detalhe: `gate: ${gate.motivo}`, duracaoMs: Date.now() - t0, tools: [] })
        return false
      }
      // Rampagem por número: com envio real ligado, só atende quem está na lista de teste.
      if (await pausaGeral()) {
        await logExec({ ts: new Date().toISOString(), leadId, resultado: 'pulou', detalhe: 'pausa geral (Central)', duracaoMs: Date.now() - t0, tools: [] })
        return false
      }
      if (CONFIG.transport === 'uazapi' && !(await podeAtender(await getLeadPhone(lead)))) {
        await logExec({ ts: new Date().toISOString(), leadId, resultado: 'pulou', detalhe: 'número fora da lista de teste', duracaoMs: Date.now() - t0, tools: [] })
        return false
      }
      const history = await getHistory(leadId)
      if (!history.length || (!instrucao && history[history.length - 1].dir !== 'in')) return false
      const tokenAntes = await currentToken(leadId)

      // O card ganha o nome de quem está falando, quando a pessoa diz (pedido do dono, 06/12/2026). Só troca nome padrão.
      const nomeCli = nomeDito(history)
      if (nomeCli && !instrucao && /^(Lead #|TESTE SOFI|#)/.test(String(lead.name || ''))) {
        await patchLead(leadId, { name: nomeCli.split(' ').map(w => w[0].toUpperCase() + w.slice(1).toLowerCase()).join(' ') }).catch(() => null)
      }
      const reply = await generateReply(leadId, history, { nome: await getContactName(lead), dadosDoCard: dadosDoCard(lead), instrucao, semEmoji: opts.semEmoji, modoFollow: opts.modoFollow })
      if (!reply) {
        await logExec({ ts: new Date().toISOString(), leadId, resultado: 'erro', detalhe: 'modelo não devolveu texto', duracaoMs: Date.now() - t0, tools: [] })
        return false
      }
      const tokenDepois = await currentToken(leadId)
      // ordem do sistema (follow) e o cliente escreveu no meio: descarta, a resposta normal cuida dele
      if (instrucao && tokenDepois && tokenDepois !== tokenAntes) return false
      // Chegou mensagem nova enquanto gerava: refaz com a conversa completa, se ela só gravou dados
      // (regravar campo é inofensivo; passagem e espera de currículo não se desfazem).
      if (tokenDepois && tokenDepois !== tokenAntes && reply.toolsUsed.every(t => t === 'registrar_dados') && rodada === 0) {
        await adoptToken(leadId, tokenDepois)
        continue
      }

      // finalização do currículo: se o modelo não passou o card, passa assim mesmo (o card não pode ficar parado)
      if (opts.garantirPassagem && !reply.toolsUsed.includes('passar_para_vendedora')) {
        await runTool(leadId, 'passar_para_vendedora', { motivo: 'Currículo / vaga', resumo: 'Triagem de currículo: o currículo não chegou em 1 hora. Ver a conversa no card.' })
        reply.toolsUsed.push('passar_para_vendedora')
      }
      const envio = await sendReply(lead, reply.parts)
      for (const [i, p] of reply.parts.entries()) {
        await appendMessage(leadId, { id: `sofi:${Date.now()}:${i}`, dir: 'out', text: p === CARTAO_VITORIA ? CARTAO_NO_HISTORICO : p, ts: Date.now() })
      }
      const ultimaIn = [...history].reverse().find(m => m.dir === 'in')
      await logExec({
        ts: new Date().toISOString(), leadId,
        resultado: envio.ok ? 'respondeu' : 'erro',
        detalhe: (instrucao ? `[${instrucao.slice(0, 30)}] ` : '') + (envio.ok ? (envio.dry ? 'resposta gerada (modo teste: nada enviado)' : 'enviada') : `falha no envio: ${envio.erro}`),
        duracaoMs: Date.now() - t0, tools: reply.toolsUsed,
        turnoLead: ultimaIn?.text.slice(0, 500), resposta: reply.parts,
        envio: envio.dry ? 'dry' : CONFIG.transport,
        custo: calculateExecutionCost({ usage: reply.usage }),
      })
      return envio.ok
    }
  } catch (e) {
    console.error(`[agent] lead ${leadId}:`, e)
    await logExec({ ts: new Date().toISOString(), leadId, resultado: 'erro', detalhe: String((e as Error).message).slice(0, 400), duracaoMs: Date.now() - t0, tools: [] })
    // A OpenAI recusou a conversa ("flagged"): a Sofi não consegue seguir. Passa para a vendedora para o cliente
    // não ficar sem resposta (3 casos até 06/12/2026, um deles parou no meio da qualificação).
    if (/flagged|usage policy/i.test(String((e as Error).message)) && !opts.instrucao) {
      await runTool(leadId, 'passar_para_vendedora', { motivo: 'Pedido fora do padrão', resumo: 'A Sofi não conseguiu continuar esta conversa (a IA recusou responder). Ler o chat e assumir o atendimento.' }).catch(() => null)
    }
  } finally {
    await releaseLock(leadId, claim.lockOwner)
  }
  return false
}
