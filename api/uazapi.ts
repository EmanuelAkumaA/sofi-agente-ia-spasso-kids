import type { VercelRequest, VercelResponse } from '@vercel/node'
import { waitUntil } from '@vercel/functions'
import crypto from 'crypto'
import { CONFIG } from '../lib/config'
import { CRM_MAP, FUNIS_DO_ATENDIMENTO, VENDEDORAS, ehVendedora } from '../lib/crm-map'
import { gateDoLead, processLead } from '../lib/agent'
import { appendMessage, isEchoOfSent, seenMessage } from '../lib/history'
import { addLeadNote, addLeadTags, createLeadWithContact, findOpenLeadByPhone, getLead, patchLead, sleep, type KommoLead } from '../lib/kommo'
import { chaveTel, liberacaoAtual, liberadoPor } from '../lib/liberados'
import { redis } from '../lib/redis'
import { gravarInstancia, gravarLid } from '../lib/transport'
import { secretOk, textoDaMensagem } from './inbound'
import { logExec } from '../lib/execlog'
import { agendarReconferencia, equipeAssumiu, guardarPendente, temPendente, tirarPendentes, type MsgPendente } from '../lib/pendentes'

/**
 * Entrada pela uazapi (evento "messages"). Cada instância chama com ?inst=naomy|edi
 * (sem inst = "kuma": o repasse de teste do Ítalo SDR). A lista de números é conferida
 * aqui de novo (fail-closed). Mensagem enviada pelo próprio celular da vendedora
 * (fromMe, não veio da API) = ela assumiu: a Sofi sai daquele card.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'POST') return res.status(200).json({ ok: true, service: 'sofi-uazapi' })
  if (!secretOk(String(req.headers['x-webhook-secret'] || req.query.secret || ''))) return res.status(401).json({ error: 'unauthorized' })
  if (req.query.resgate) { // reconferência agendada pelo QStash (lib/pendentes.ts)
    const b = (req.body || {}) as { tel?: unknown; n?: unknown }
    return res.status(200).json({ ok: true, resgate: await resgatar(String(b.tel || ''), Number(b.n) || 0) })
  }
  const inst = String(req.query.inst || 'kuma').toLowerCase()
  if (!CONFIG.instancias[inst]) return res.status(400).json({ error: 'instância desconhecida' })
  const m = lerEvento(req.body)
  if (!m || m.grupo || !m.tel || !m.id) return res.status(200).json({ ok: true, ignorado: true })
  if (m.deMim && m.pelaApi) return res.status(200).json({ ok: true, ignorado: 'enviada pela Sofi' })
  // 🩸 06/12/2026: a Central gravou modo "todos" e todo lead virou "número de teste": a Sofi criava card
  // próprio (duplicado do round robin) e atendia até os leads do robô. Só número de teste EXPLÍCITO cria card;
  // "todos" = sem filtro de número, mas a Sofi só entra no card que o Kommo pôs na Triagem com a tag.
  const lib = await liberacaoAtual()
  const daLista = lib.modo === 'teste' && liberadoPor(lib, m.tel)
  if (!daLista && !CONFIG.atendeTriagem && lib.modo !== 'todos') return res.status(200).json({ ok: true, ignorado: 'número fora da lista' })
  waitUntil((m.deMim ? equipeRespondeu(m) : ingerir(m, inst, daLista)).catch(e => console.error('[uazapi]', e)))
  return res.status(200).json({ ok: true })
}

interface Recebida { id: string; tel: string; lid: string; texto: string; tipo: string; deMim: boolean; pelaApi: boolean; grupo: boolean; nome: string }

function lerEvento(corpo: any): Recebida | null {
  const m = corpo?.message ?? corpo?.messages?.[0] ?? corpo
  if (!m || typeof m !== 'object') return null
  const chat = String(m.chatid ?? m.sender ?? '')
  const grupo = chat.endsWith('@g.us') || m.isGroup === true
  const conteudo = typeof m.content === 'object' && m.content ? m.content : {}
  const texto = String(m.text ?? conteudo.text ?? m.caption ?? conteudo.caption ?? (typeof m.content === 'string' ? m.content : '') ?? '').trim()
  const t = String(m.messageType ?? m.mediaType ?? m.type ?? '').toLowerCase()
  return {
    id: String(m.messageid ?? m.id ?? ''),
    tel: grupo ? '' : chat.replace(/@.*/, '').replace(/\D/g, '') || String(m.sender_pn ?? '').replace(/\D/g, ''),
    texto,
    tipo: t.includes('audio') || t.includes('ptt') ? 'voice' : t.includes('image') ? 'picture' : t.includes('document') ? 'file' : '',
    lid: String(m.sender ?? '').endsWith('@lid') ? String(m.sender) : '',
    deMim: m.fromMe === true || m.fromMe === 'true',
    pelaApi: m.wasSentByApi === true || m.wasSentByApi === 'true',
    grupo,
    nome: String(m.senderName ?? m.pushName ?? ''),
  }
}

async function urlDaMidia(id: string, inst: string): Promise<string> {
  const u = CONFIG.instancias[inst]
  try {
    const r = await fetch(`${u.url}/message/download`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', token: u.token },
      body: JSON.stringify({ id, return_base64: false, generate_mp3: true }),
    })
    const j = await r.json() as { fileURL?: string; url?: string }
    return j.fileURL || j.url || ''
  } catch { return '' }
}

/**
 * Lead real (fora da lista): o round robin do Kommo decide. Espera o card aparecer na Triagem
 * com a tag `sofi` (3 tentativas de 6 s). Não apareceu = é do robô/vendedora: a Sofi não entra.
 */
const TENTATIVAS = 3, ESPERA_MS = 6000

// 🩸 27/11/2026: cada mensagem (do cliente e da vendedora) buscava o card no Kommo; a rajada fez o Kommo bloquear a API.
// Agora o telefone lembra o card da Sofi (30 dias) e o "não é da Sofi" (1 h, é do robô ou da vendedora).
const K_CARD = (tel: string) => `sofi:card:${chaveTel(tel)}`
const K_NAO = (tel: string) => `sofi:naosofi:${chaveTel(tel)}`
async function lembrarCard(tel: string, leadId: number): Promise<void> {
  await redis.set(K_CARD(tel), leadId, { ex: 30 * 86400 })
  await redis.del(K_NAO(tel))
}
/** O card da Sofi que este telefone já usou, se ainda vale (1 chamada ao Kommo em vez da busca). */
async function cardLembrado(tel: string): Promise<KommoLead | null> {
  const id = Number(await redis.get(K_CARD(tel)))
  if (!id) return null
  const lead = await getLead(id).catch(() => null)
  if (lead && lead.pipeline_id === CRM_MAP.pipelineId && gateDoLead(lead).ok) return lead
  await redis.del(K_CARD(tel))
  return null
}

async function cardDaSofi(tel: string): Promise<KommoLead | null> {
  const lembrado = await cardLembrado(tel)
  if (lembrado) return lembrado
  if (await redis.get(K_NAO(tel))) return null
  for (let i = 0; i < TENTATIVAS; i++) {
    const lead = await findOpenLeadByPhone(tel, [CRM_MAP.pipelineId])
    if (lead && gateDoLead(lead).ok) return lead
    if (i < TENTATIVAS - 1) await sleep(ESPERA_MS)
  }
  await redis.set(K_NAO(tel), 1, { ex: 3600 })
  return null
}

async function ingerir(m: Recebida, inst: string, daLista: boolean): Promise<void> {
  if (await seenMessage(`uazapi:${m.id}`)) return
  let lead = daLista ? await findOpenLeadByPhone(m.tel, FUNIS_DO_ATENDIMENTO) : await cardDaSofi(m.tel)
  const recebida: MsgPendente = { id: m.id, texto: m.texto, tipo: m.tipo, lid: m.lid, inst, ts: Date.now() }
  if (!lead && !daLista) { await guardarPendente(m.tel, recebida); return }
  if (!lead) {
    const id = await createLeadWithContact({
      name: `TESTE SOFI - ${m.nome || m.tel.slice(-4)}`, phone: m.tel, pipelineId: CRM_MAP.pipelineId, statusId: CRM_MAP.stages.atendendo.id,
      tags: [CONFIG.gateTag], responsibleUserId: ehVendedora(inst) ? VENDEDORAS[inst].userId : undefined,
    })
    await logExec({ ts: new Date().toISOString(), leadId: id, resultado: 'pulou', detalhe: `card de teste criado (número ${inst})`, duracaoMs: 0, tools: [] })
    lead = { id, status_id: CRM_MAP.stages.atendendo.id, pipeline_id: CRM_MAP.pipelineId }
  }
  // Já está no funil de uma vendedora: é dela, a Sofi não entra.
  if (lead.pipeline_id !== CRM_MAP.pipelineId) return
  await entregar(lead, m.tel, [...await tirarPendentes(m.tel), recebida])
}

/** O card apareceu? A mensagem guardada entra e a Sofi responde. Não apareceu: agenda a próxima. */
async function resgatar(tel: string, n: number): Promise<string> {
  if (!tel || !(await temPendente(tel))) return 'nada guardado'
  const lead = await findOpenLeadByPhone(tel, [CRM_MAP.pipelineId])
  if (!lead || !gateDoLead(lead).ok) { await agendarReconferencia(tel, n + 1); return 'ainda não é da Sofi' }
  const pend = await tirarPendentes(tel)
  if (!pend.length) return 'nada guardado'
  await logExec({ ts: new Date().toISOString(), leadId: lead.id, resultado: 'pulou', detalhe: `resgate: ${pend.length} mensagem(ns) que chegaram antes do card ser da Sofi`, duracaoMs: 0, tools: [] })
  await entregar(lead, tel, pend)
  return 'entregue'
}

async function entregar(lead: KommoLead, tel: string, msgs: MsgPendente[]): Promise<void> {
  await lembrarCard(tel, lead.id)
  // respondeu depois de um follow (ou do SEM RESPOSTA): o card volta para SOFI ATENDENDO
  const S = CRM_MAP.stages
  if (([S.follow1.id, S.follow2.id, S.follow3.id, S.semResposta.id] as number[]).includes(lead.status_id)) await patchLead(lead.id, { status_id: S.atendendo.id })
  let entrou = false
  for (const m of msgs) {
    await gravarInstancia(lead.id, m.inst)
    if (m.lid) await gravarLid(lead.id, m.lid)
    const link = m.tipo ? await urlDaMidia(m.id, m.inst) : ''
    const texto = await textoDaMensagem(m.texto, m.tipo, link)
    if (!texto || await isEchoOfSent(lead.id, texto)) continue
    await appendMessage(lead.id, { id: `uazapi:${m.id}`, dir: 'in', text: texto, ts: m.ts })
    entrou = true
  }
  if (entrou) await processLead(lead.id, crypto.randomUUID())
}

/** A vendedora escreveu pelo celular para um cliente que a Sofi está atendendo: a Sofi sai. */
async function equipeRespondeu(m: Recebida): Promise<void> {
  if (await seenMessage(`uazapi:${m.id}`)) return
  await equipeAssumiu(m.tel)
  // Só conversa que a Sofi já atendeu interessa; as demais mensagens da vendedora não consultam o Kommo.
  const lead = await cardLembrado(m.tel)
  if (!lead) return
  if (m.texto && await isEchoOfSent(lead.id, m.texto)) return // a própria Sofi (sem a marca da API)
  await appendMessage(lead.id, { id: `uazapi:${m.id}`, dir: 'out', text: `[equipe]: ${m.texto || '(mídia)'}`, ts: Date.now() })
  await addLeadTags(lead.id, [CONFIG.humanTag])
  await addLeadNote(lead.id, '🤖 Sofi saiu: a vendedora respondeu este cliente pelo celular.')
  await logExec({ ts: new Date().toISOString(), leadId: lead.id, resultado: 'pulou', detalhe: 'a vendedora respondeu pelo celular: Sofi desligada neste card', duracaoMs: 0, tools: [] })
}
