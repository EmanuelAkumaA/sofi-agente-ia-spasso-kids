import { CONFIG } from './config'
import { getLeadPhone, sleep, type KommoLead } from './kommo'
import { rememberSent } from './history'
import { podeAtender } from './liberados'
import { redis } from './redis'
import { CARTAO_VITORIA, VITORIA } from './vagas'

/**
 * Saída da Sofi. TRANSPORT=dry: não envia nada (testes sem número conectado).
 * TRANSPORT=uazapi: envia cada balão pela MESMA instância por onde o cliente chegou
 * (Naomy, Edi ou, no teste antigo, a da Kuma).
 */
export interface SendResult { ok: boolean; dry: boolean; erro?: string }

const instKey = (leadId: number) => `sofi:inst:${leadId}`
export async function gravarInstancia(leadId: number, inst: string): Promise<void> {
  await redis.set(instKey(leadId), inst, { ex: 90 * 86400 })
}
// Identificador privado do WhatsApp (@lid) de quem escreveu: a uazapi às vezes diz "not on WhatsApp" para o
// número de um contato que só aparece por @lid (bug de 25/11/2026). Aí o envio tenta de novo por ele.
const lidKey = (leadId: number) => `sofi:lid:${leadId}`
export async function gravarLid(leadId: number, lid: string): Promise<void> {
  if (lid.endsWith('@lid')) await redis.set(lidKey(leadId), lid, { ex: 90 * 86400 })
}

/** Por qual número o lead chegou. Sem registro = "kuma" (o teste antigo). */
export async function instanciaDoLead(leadId: number): Promise<string> {
  try { return (await redis.get<string>(instKey(leadId))) || 'kuma' } catch { return 'kuma' }
}

export async function sendReply(lead: KommoLead, parts: string[]): Promise<SendResult> {
  for (const p of parts) await rememberSent(lead.id, p)
  if (CONFIG.transport === 'dry') return { ok: true, dry: true }
  const inst = await instanciaDoLead(lead.id)
  const u = CONFIG.instancias[inst]
  if (!u?.url || !u.token) return { ok: false, dry: false, erro: `uazapi não configurada (${inst})` }
  const phone = await getLeadPhone(lead)
  if (!phone) return { ok: false, dry: false, erro: 'lead sem telefone' }
  if (!(await podeAtender(phone))) return { ok: false, dry: false, erro: 'número fora da lista de teste (trava de rampagem)' }
  let destino = phone
  // O cartão da Vitória (fluxo de vagas) sai como contato do WhatsApp, que salva com um toque.
  const enviar = (number: string, text: string) => text === CARTAO_VITORIA
    ? fetch(`${u.url}/send/contact`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', token: u.token },
      body: JSON.stringify({ number, fullName: VITORIA.nome, phoneNumber: VITORIA.telefone, organization: VITORIA.empresa, delay: 1200 }),
    })
    : fetch(`${u.url}/send/text`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', token: u.token },
      body: JSON.stringify({ number, text, delay: Math.min(4000, 800 + text.length * 25) }),
    })
  for (const text of parts) {
    let res = await enviar(destino, text)
    let erro = res.ok ? '' : (await res.text()).slice(0, 200)
    if (!res.ok && /not on whatsapp/i.test(erro)) {
      const lid = await redis.get<string>(lidKey(lead.id)).catch(() => null)
      if (lid) {
        res = await enviar(lid, text)
        if (res.ok) destino = lid
        else erro = `${erro} | pelo @lid: ${(await res.text()).slice(0, 150)}`
      }
    }
    if (!res.ok) return { ok: false, dry: false, erro: `uazapi ${inst} ${res.status}: ${erro}` }
    await sleep(600)
  }
  return { ok: true, dry: false }
}

/** Follow-up da Central (2026-12-06): imagem, vídeo ou áudio por link (https), pela mesma instância do lead. */
export async function sendMediaUrl(lead: KommoLead, tipo: 'image' | 'video' | 'ptt', url: string, legenda = ''): Promise<SendResult> {
  if (CONFIG.transport === 'dry') return { ok: true, dry: true }
  const inst = await instanciaDoLead(lead.id), u = CONFIG.instancias[inst]
  if (!u?.url || !u.token) return { ok: false, dry: false, erro: `uazapi não configurada (${inst})` }
  const phone = await getLeadPhone(lead)
  if (!phone) return { ok: false, dry: false, erro: 'lead sem telefone' }
  if (!(await podeAtender(phone))) return { ok: false, dry: false, erro: 'número fora da lista de teste (trava de rampagem)' }
  const res = await fetch(`${u.url}/send/media`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', token: u.token },
    body: JSON.stringify({ number: phone, type: tipo, file: url, ...(legenda ? { text: legenda } : {}), delay: 1200 }),
  })
  if (legenda) await rememberSent(lead.id, legenda)
  return res.ok ? { ok: true, dry: false } : { ok: false, dry: false, erro: `uazapi ${inst} ${res.status}: ${(await res.text()).slice(0, 150)}` }
}
