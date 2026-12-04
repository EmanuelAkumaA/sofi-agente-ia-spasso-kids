import type { ChatMsg } from './history'

/**
 * Fluxo de vagas (texto da Spasso, aprovado pelo dono em 2026-12-04).
 * Textos FIXOS: o modelo só decide QUANDO (marca [[VAGAS]] no começo, `vaga` na passagem); o código põe o texto,
 * sempre igual. Valores, link e telefone nunca passam pelo modelo.
 *   grupo   → freela de monitoria, garçom/garçonete ou cozinha: grupo da equipe + cartão da Vitória
 *   vitoria → vaga fixa (CLT) ou outra função: direto para a Vitória (cartão) e pede para chamar lá
 *   menor   → menos de 16 anos: agradece e convida a voltar quando completar
 */
export const MARCA_VAGAS = '[[VAGAS]]'
export const CARTAO_VITORIA = '[[CARTAO_VITORIA]]'
export const VITORIA = { nome: 'Vitória · Equipe Spasso Kids', telefone: '5511988384329', empresa: 'Spasso Kids & Teens' }
export const GRUPO_EQUIPE = 'https://chat.whatsapp.com/I6ynnK1RGUqEQlMhKCZ1Xj'

export const VAGAS_COMO_FUNCIONA = 'Que bom que você quer trabalhar com a gente! Funciona assim:\n'
  + '• Contratamos a partir de 16 anos.\n'
  + '• A equipe chega 3 horas antes do evento, e a festa dura 4h30.\n'
  + '• Pagamento: festas do dia 1 ao 15 são pagas no dia 20; festas do dia 16 ao 31, no dia 5.'
export const VAGAS_VALORES = 'Valores por evento realizado:\n'
  + '• Monitoria: R$ 55\n'
  + '• Garçom/garçonete: R$ 75\n'
  + '• Cozinha: R$ 75 a R$ 85'

export const FECHAMENTO_GRUPO = 'Para ficar por dentro das próximas festas e tirar suas dúvidas, entra no grupo da equipe:\n'
  + `${GRUPO_EQUIPE}\n\nQuem cuida da equipe é a Vitória, o contato dela vai aqui embaixo 👇`
export const FECHAMENTO_VITORIA = 'Para vaga fixa e para outras funções, quem cuida é a Vitória. '
  + 'Chama ela nesse contato aqui embaixo, que ela te explica tudo 👇'
export const FECHAMENTO_MENOR = 'Por enquanto contratamos a partir de 16 anos. '
  + 'Se quiser, é só chamar a gente de novo por aqui quando completar 😊'

export type FechamentoVaga = 'grupo' | 'vitoria' | 'menor'
export const FECHAMENTOS: FechamentoVaga[] = ['grupo', 'vitoria', 'menor']

export function vagasJaEnviado(history: ChatMsg[]): boolean {
  return history.some(m => m.dir === 'out' && m.text.startsWith('Que bom que você quer trabalhar com a gente! Funciona assim'))
}

/** Troca a marca pelos 2 balões de "como funciona" (uma vez por conversa, só no começo); marca fora de hora some. */
export function aplicarVagas(parts: string[], history: ChatMsg[], podeAgora: boolean): string[] {
  let usado = !podeAgora || vagasJaEnviado(history)
  const out: string[] = []
  for (const p of parts) {
    if (!p.includes(MARCA_VAGAS)) { out.push(p); continue }
    const resto = p.split(MARCA_VAGAS).join('').trim()
    if (!usado) { out.push(VAGAS_COMO_FUNCIONA, VAGAS_VALORES); usado = true }
    if (resto) out.push(resto)
  }
  return out
}

/**
 * Fechamento da vaga, sempre do código: o que o modelo escreveu fica (agradecimento, oferta do currículo),
 * menos link, telefone ou marcas soltas; depois vem o texto fixo e, quando é o caso, o cartão da Vitória.
 */
export function fecharVaga(parts: string[], tipo: FechamentoVaga): string[] {
  const limpas = parts
    .map(p => p.split(MARCA_VAGAS).join('').split(CARTAO_VITORIA).join('').trim())
    .filter(p => p && !/chat\.whatsapp\.com|98838|vit[óo]ria/i.test(p))
  if (tipo === 'menor') return [...limpas.filter(p => !/curr[íi]culo/i.test(p)), FECHAMENTO_MENOR]
  // o convite do currículo vai por último, depois do contato
  const curriculo = limpas.filter(p => /curr[íi]culo/i.test(p))
  const resto = limpas.filter(p => !/curr[íi]culo/i.test(p))
  return [...resto, tipo === 'grupo' ? FECHAMENTO_GRUPO : FECHAMENTO_VITORIA, CARTAO_VITORIA, ...curriculo]
}

/** Como o cartão fica no histórico da conversa (o modelo lê isto nas próximas respostas). */
export const CARTAO_NO_HISTORICO = '[cartão de contato enviado: Vitória, equipe do Spasso]'
