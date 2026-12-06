import { CONFIG } from './config'
import { redis } from './redis'

/** DDD + 8 últimos dígitos: tolera o 55 na frente e o 9º dígito presente ou não. */
export function chaveTel(tel: string | null | undefined): string {
  const d = String(tel || '').replace(/\D/g, '')
  const n = d.startsWith('55') && d.length >= 12 ? d.slice(2) : d
  return n.length >= 10 ? n.slice(0, 2) + n.slice(-8) : n
}

export interface Liberacao { modo: 'teste' | 'todos'; numeros: string[] }

/**
 * Liberação: só pelas envs (TESTE_NUMEROS / ATENDE_TRIAGEM), mudadas por deploy.
 * 🩸 06/12/2026: a Central gravava ak:liberacao ("todos") e isso gerou 16 cards duplicados. Decisão do dono:
 * a Central não mexe no atendimento (só pausa geral, pausa/devolução por card); ak:liberacao é ignorado.
 */
export async function liberacaoAtual(): Promise<Liberacao> {
  return { modo: CONFIG.atendeTodos ? 'todos' : 'teste', numeros: CONFIG.testeNumeros }
}

/** Quem a Sofi pode atender agora. Fail-closed: lista vazia = ninguém; "todos" = todos. */
export async function numeroLiberado(tel: string | null | undefined): Promise<boolean> {
  return liberadoPor(await liberacaoAtual(), tel)
}
export function liberadoPor(l: Liberacao, tel: string | null | undefined): boolean {
  if (l.modo === 'todos') return true
  const k = chaveTel(tel)
  return !!k && l.numeros.some(t => chaveTel(t) === k)
}

/** Pode receber resposta: número da lista OU (com ATENDE_TRIAGEM) qualquer card que já passou pelo gate. */
export async function podeAtender(tel: string | null | undefined): Promise<boolean> {
  return CONFIG.atendeTriagem || numeroLiberado(tel)
}

/** Pausa geral pela Central: a Sofi não responde ninguém enquanto estiver ligada. */
export async function pausaGeral(): Promise<boolean> {
  try { return !!(await redis.get('ak:pausa:geral')) } catch { return false }
}
