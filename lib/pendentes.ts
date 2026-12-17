import { CONFIG } from './config'
import { chaveTel } from './liberados'
import { redis } from './redis'

/**
 * MENSAGEM QUE CHEGOU ANTES DO CARD SER DA SOFI (13/12/2026, refeito na entrada da uazapi em 16/12/2026).
 *
 * 🩸 Casos 76948517, 76985113 e 77102269: a cliente escreveu e o card só entrou na Triagem com a tag `sofi`
 * depois (de 67 s a 2 h). A Sofi espera 18 s, desistia, e a mensagem se perdia.
 *
 * Agora a mensagem sem card fica guardada por telefone e o QStash reconfere em 1, 3, 10, 30, 90, 180 e 360 min
 * (uma reconferência agenda a próxima). Card apareceu: a mensagem entra e a Sofi responde. Se a vendedora ou o
 * robô falou com esse número (fromMe), a mensagem é descartada: não é da Sofi.
 */
export interface MsgPendente { id: string; texto: string; tipo: string; lid: string; inst: string; ts: number }

export const RECONFERIR_MIN = [1, 3, 10, 30, 90, 180, 360]
const TTL_S = 8 * 3600
const K = (tel: string) => `sofi:pend:${chaveTel(tel)}`
const K_EQUIPE = (tel: string) => `sofi:equipe:${chaveTel(tel)}`

/** Minutos até a reconferência nº `n`, contados da anterior. null = acabaram. */
export function esperaDaReconferencia(n: number): number | null {
  return n in RECONFERIR_MIN ? RECONFERIR_MIN[n] - (RECONFERIR_MIN[n - 1] || 0) : null
}

/** A equipe ou o robô falou com este número: descarta o que estava guardado e não guarda mais por 24 h. */
export async function equipeAssumiu(tel: string): Promise<void> {
  await redis.set(K_EQUIPE(tel), 1, { ex: 86400 })
  await redis.del(K(tel))
}

/** Guarda a mensagem e, na primeira do número, agenda a reconferência. */
export async function guardarPendente(tel: string, m: MsgPendente): Promise<void> {
  if (await redis.get(K_EQUIPE(tel))) return
  const tamanho = Number(await redis.rpush(K(tel), JSON.stringify(m)))
  await redis.expire(K(tel), TTL_S)
  if (tamanho === 1) await agendarReconferencia(tel, 0)
}

export async function temPendente(tel: string): Promise<boolean> {
  return Number(await redis.llen(K(tel))) > 0
}

/** Tira tudo de uma vez (atômico): duas entradas ao mesmo tempo não repetem a mensagem. */
export async function tirarPendentes(tel: string): Promise<MsgPendente[]> {
  const raw = (await redis.lpop<Array<string | MsgPendente>>(K(tel), 50)) || []
  return raw.map(r => (typeof r === 'string' ? JSON.parse(r) as MsgPendente : r))
}

/** Agenda a reconferência nº `n`. Acabaram as tentativas: apaga o que sobrou. */
export async function agendarReconferencia(tel: string, n: number): Promise<void> {
  const espera = esperaDaReconferencia(n)
  if (espera === null) { await redis.del(K(tel)); return }
  const token = process.env.QSTASH_TOKEN || '', self = (process.env.SELF_URL || '').replace(/\/+$/, '')
  if (!token || !self) throw new Error('pendentes: falta QSTASH_TOKEN ou SELF_URL')
  const base = (process.env.QSTASH_URL || 'https://qstash.upstash.io').replace(/\/+$/, '')
  const r = await fetch(`${base}/v2/publish/${self}/api/uazapi?resgate=1`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`, 'Content-Type': 'application/json',
      'Upstash-Delay': `${espera}m`, 'Upstash-Retries': '2', 'Upstash-Forward-x-webhook-secret': CONFIG.webhookSecret,
    },
    body: JSON.stringify({ tel, n }),
  })
  if (!r.ok) throw new Error(`pendentes: qstash ${r.status} ao agendar ${espera} min`)
}
