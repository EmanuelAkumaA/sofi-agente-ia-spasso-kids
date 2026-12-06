import type { VercelRequest, VercelResponse } from '@vercel/node'
import { createHash, timingSafeEqual } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { redis } from '../lib/redis'
import { listExec } from '../lib/execlog'
import { appendMessage, getHistory } from '../lib/history'
import { sendMediaUrl, sendReply } from '../lib/transport'
import { FICHA, FICHA_CENTRAL } from '../lib/ficha-central'
import { CONFIG } from '../lib/config'
import { llmCentral } from '../lib/llm-central'
import { liberacaoAtual, pausaGeral, podeAtender } from '../lib/liberados'
import { waitUntil } from '@vercel/functions'
import { gateDoLead, processLead } from '../lib/agent'
import { getLead, getLeadPhone } from '../lib/kommo'

/**
 * Rota da Central IAs Kuma (contrato em SISTEMAS/Central IAs Kuma/CONTRATO-AGENTE.md).
 * Cabeçalho x-kuma-central = KUMA_CENTRAL_SECRET. GET ?r=estado|diario|conversas|ensinar|ficha · POST ?r=pausa-geral|liberacao|ensinar
 */
function autorizado(req: VercelRequest): boolean {
  const s = process.env.KUMA_CENTRAL_SECRET || ''
  const v = String(req.headers['x-kuma-central'] || '')
  if (s.length < 32 || v.length !== s.length) return false
  return timingSafeEqual(Buffer.from(v), Buffer.from(s))
}

const versao = (() => {
  try { return 'prompt ' + createHash('sha1').update(fs.readFileSync(path.join(process.cwd(), 'prompt.md'))).digest('hex').slice(0, 7) } catch { return null }
})()

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (!autorizado(req)) return res.status(401).json({ erro: 'não autorizado' })
  const r = String(req.query.r || '')
  try {
    if (req.method === 'GET' && r === 'estado') {
      return res.json({ ia: 'Sofi', pausaGeral: await pausaGeral(), liberacao: CONFIG.atendeTriagem
        // em produção: atende o que o round robin do Kommo manda para a Triagem; não se muda pela Central (06/12/2026)
        ? { modo: 'todos', numeros: [], via: 'round robin do Kommo', editavel: false }
        : { ...(await liberacaoAtual()), editavel: false }, versao, testes: '18/18' })
    }
    if (req.method === 'GET' && r === 'ficha') return res.json({ secoes: FICHA, ...FICHA_CENTRAL })
    // Treinar atendendo: conversa completa de um card e a base (prompt.md; a Sofi não tem FAQ à parte).
    if (req.method === 'GET' && r === 'conversa') {
      const h = await getHistory(Number(req.query.lead) || 0)
      return res.json({ mensagens: h.map(m => ({ dir: m.dir, texto: m.text, em: new Date(m.ts).toISOString() })) })
    }
    if (req.method === 'GET' && r === 'base') return res.json({ prompt: fs.readFileSync(path.join(process.cwd(), 'prompt.md'), 'utf8'), faq: '' })
    if (req.method === 'GET' && r === 'diario') {
      const desde = Date.parse(String(req.query.desde || '')) || 0
      const limite = Math.min(500, Number(req.query.limite) || 200)
      const execucoes = (await listExec(limite)).filter(e => Date.parse(e.ts) >= desde).map(e => {
        const c = e.custo
        return {
          em: e.ts, leadId: e.leadId, resultado: e.resultado, detalhe: e.detalhe, ms: e.duracaoMs, tools: e.tools,
          cliente: e.turnoLead, resposta: e.resposta,
          custo: c ? { total: c.totalBrl, respostas: c.llmUsd * c.usdBrl, audio: c.sttUsd * c.usdBrl, midia: 0 } : undefined,
        }
      })
      return res.json({ execucoes })
    }
    if (req.method === 'GET' && r === 'conversas') {
      const leads = String(req.query.leads || '').split(',').map(Number).filter(Boolean).slice(0, 50)
      const out: Record<number, unknown> = {}
      await Promise.all(leads.map(async id => {
        const h = await getHistory(id)
        const u = h[h.length - 1]
        if (u) out[id] = { ultima: { dir: u.dir, texto: u.text.slice(0, 300), em: new Date(u.ts).toISOString() } }
      }))
      return res.json(out)
    }
    if (req.method === 'GET' && r === 'ensinar') {
      const raw = await redis.lrange<string | object>('ak:ensinar', 0, 99)
      return res.json({ pedidos: raw.map(x => (typeof x === 'string' ? JSON.parse(x) : x)) })
    }
    const b = (typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body) || {}
    if (req.method === 'POST' && r === 'llm') return res.json({ texto: await llmCentral(b, CONFIG.llmModel) })
    if (req.method === 'POST' && r === 'pausa-geral') {
      if (b.ligar) await redis.set('ak:pausa:geral', JSON.stringify({ por: b.por, em: new Date().toISOString() }))
      else await redis.del('ak:pausa:geral')
      return res.json({ ok: true })
    }
    // Fila da Central (2026-12-05): a Sofi responde agora quem está esperando. Checa antes o que o processLead checaria
    // calado (gate, pausa, número liberado) para dizer o motivo; `desde` = última mensagem da pessoa no Kommo (unix s).
    if (req.method === 'POST' && r === 'responder') {
      const leadId = Number(b.lead), desde = Number(b.desde) || 0
      if (!leadId) return res.status(400).json({ erro: 'lead inválido' })
      if (await pausaGeral()) return res.json({ ok: false, texto: 'A Sofi está em pausa geral. Ligue de novo para ela responder.' })
      const lead = await getLead(leadId), gate = gateDoLead(lead)
      // checar + devolver: a etiqueta da equipe vai sair, então ela não conta como motivo.
      if (!gate.ok && !(b.checar && b.devolver && gate.motivo === 'atendimento humano')) return res.json({ ok: false, texto: `A Sofi não pode responder esse card: ${gate.motivo}.` })
      if (CONFIG.transport === 'uazapi' && !(await podeAtender(await getLeadPhone(lead)))) return res.json({ ok: false, texto: 'Esse número não está liberado para a Sofi (modo teste). Libere em Configurações.' })
      const ultima = (await getHistory(leadId)).at(-1)
      if (ultima?.dir !== 'in') return res.json({ ok: false, texto: 'A Sofi não tem a última fala dessa pessoa (a conversa seguiu pela equipe). Responda pelo Kommo.' })
      if (desde && ultima.ts < (desde - 120) * 1000) return res.json({ ok: false, texto: 'A última mensagem dessa pessoa não chegou para a Sofi. Responda pelo Kommo.' })
      if (b.checar) return res.json({ ok: true }) // a Central confere antes de tirar a etiqueta da equipe
      waitUntil(processLead(leadId, `central-${Date.now()}`, 0).catch(e => console.error('[kuma-central] responder', leadId, e)))
      return res.json({ ok: true, texto: 'Sofi respondendo agora.' })
    }
    if (req.method === 'POST' && r === 'followup') {
      // Follow-up da Central (2026-12-06): a Central decide quando e o quê; aqui só confere as travas da Sofi e envia.
      const leadId = Number(b.lead), tipo = String(b.tipo || 'texto'), texto = String(b.texto || '').trim(), midia = String(b.midia || '')
      if (!leadId || !['texto', 'audio', 'imagem', 'video'].includes(tipo)) return res.status(400).json({ erro: 'pedido inválido' })
      if (await pausaGeral()) return res.json({ ok: false, motivo: 'desligada' })
      const lead = await getLead(leadId), gate = gateDoLead(lead)
      if (!gate.ok) return res.json({ ok: false, motivo: gate.motivo === 'atendimento humano' ? 'humano' : gate.motivo })
      if (CONFIG.transport === 'uazapi' && !(await podeAtender(await getLeadPhone(lead)))) return res.json({ ok: false, motivo: 'fora da liberação' })
      if ((await getHistory(leadId)).at(-1)?.dir === 'in') return res.json({ ok: false, motivo: 'respondeu' })
      if (b.checar) return res.json({ ok: true })
      if (tipo !== 'texto' && !/^https:\/\//.test(midia)) return res.status(400).json({ erro: tipo === 'audio' ? 'a Sofi não tem voz: áudio só por link' : 'arquivo sem link' })
      const r2 = tipo === 'texto' ? await sendReply(lead, [texto]) : await sendMediaUrl(lead, tipo === 'imagem' ? 'image' : tipo === 'video' ? 'video' : 'ptt', midia, tipo === 'audio' ? '' : texto)
      if (!r2.ok) return res.json({ ok: false, motivo: r2.erro || 'não enviou' })
      await appendMessage(leadId, { id: `fu-${Date.now()}`, dir: 'out', text: texto || `[${tipo}]`, ts: Date.now() })
      return res.json({ ok: true })
    }
    if (req.method === 'POST' && r === 'liberacao') {
      // Desligado (decisão do dono, 06/12/2026): a Central não muda quem a Sofi atende.
      return res.status(403).json({ ok: false, erro: 'liberação pela Central desligada; quem a Sofi atende é definido no deploy' })
    }
    if (req.method === 'POST' && r === 'ensinar') {
      const pedido = { id: Date.now().toString(36), em: new Date().toISOString(), tipo: b.tipo === 'correcao' ? 'correcao' : 'informacao', texto: String(b.texto || '').slice(0, 4000), conversa: String(b.conversa || '').slice(0, 4000), por: String(b.por || ''), situacao: 'novo' }
      await redis.lpush('ak:ensinar', JSON.stringify(pedido))
      await redis.ltrim('ak:ensinar', 0, 199)
      return res.json({ ok: true, id: pedido.id })
    }
    return res.status(400).json({ erro: 'pedido desconhecido' })
  } catch (e) {
    console.error('[kuma-central]', e)
    return res.status(500).json({ erro: 'falha interna' })
  }
}
