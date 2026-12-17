// Travas de lógica pura (sem IA, sem Kommo). Rodar: node --env-file=.env.local node_modules/tsx/dist/cli.mjs scripts/test-unit.ts
import assert from 'assert'
import { camposDosDados } from '../lib/tools'
import { nomeDito as nd } from '../lib/llm'
import assert2 from 'assert'
// nome do card (06/12/2026)
const msg = (t: string) => [{ id: '1', dir: 'in' as const, text: t, ts: 1 }]
assert2.strictEqual(nd(msg('Oii Sofi, eu sou a Tati. A festa será para meu filho Arthur')), 'Tati')
assert2.strictEqual(nd(msg('Meu nome é Ana Clara e quero orçamento')), 'Ana Clara')
assert2.strictEqual(nd(msg('Sou recreadora e quero trabalhar')), null)
assert2.strictEqual(nd(msg('sou a monitora da escola')), null)
import { CRM_MAP, FUNIS_DO_ATENDIMENTO, VENDEDORAS, destinoDaPassagem, ehVendedora, etapaDoMotivo } from '../lib/crm-map'
import { dentroDoHorario, linhaDeAgora, proximaAbertura } from '../lib/horario'
import { garantirAvisoForaDoHorario, garantirSaudacao, naturalizar, nomeDito, primeiroNome, prometePassar, saudacao, SAUDACAO, semEmoji } from '../lib/llm'
import { ancoraDoFollow, planoFollow } from '../lib/follow'
import { semEco, aplicarBloco, BLOCO_SPASSO, MARCA_BLOCO, semTravessao } from '../lib/llm'
import { generoSpasso, fraseDoAniversariante, podeBloco } from '../lib/llm'

// pedidos das vendedoras e bugs de 25/11/2026
assert.deepStrictEqual(generoSpasso(['Obrigada pelo interesse em trabalhar com a Spasso!', 'A Spasso tem estrutura completa e a equipe da Spasso cuida de tudo.', 'Buffet Spasso Kids', 'festa na Spasso']),
  ['Obrigada pelo interesse em trabalhar com o Spasso!', 'O Spasso tem estrutura completa e a equipe do Spasso cuida de tudo.', 'Buffet Spasso Kids', 'festa no Spasso'])
assert.deepStrictEqual(fraseDoAniversariante(['Qual é o nome e a idade que o aniversariante vai fazer?']), ['Qual o nome do aniversariante e quantos anos vai fazer?'])
assert.deepStrictEqual(naturalizar(['Que delícia, 2 aninhos! Você já conhece nosso espaço?'], [], null), ['Você já conhece nosso espaço?'])
assert.deepStrictEqual(naturalizar(['Que fofura! Crianças até 5 anos são cortesia.'], [], null), ['Crianças até 5 anos são cortesia.'])
assert.deepStrictEqual(naturalizar(['Que delícia!', 'Quantos convidados?'], [], null), ['Quantos convidados?'])
{
  const oi = [{ id: '1', dir: 'in' as const, text: 'OI', ts: 1 }, { id: '2', dir: 'out' as const, text: 'Oi, Wendell! Eu sou a Sofi do Spasso Kids. Como posso te ajudar?', ts: 2 },
    { id: '3', dir: 'in' as const, text: 'Bom dia', ts: 3 }, { id: '4', dir: 'out' as const, text: 'Bom dia! Tudo bem por aqui. Como posso te ajudar?', ts: 4 }]
  assert.ok(podeBloco(oi), 'Wendell: só cumprimentos, o bloco ainda pode sair')
  assert.ok(!podeBloco([...oi, { id: '5', dir: 'out' as const, text: 'Quantos convidados?', ts: 5 }]))
  // Elisa: se despediu, não recebe follow
  const H = 3_600_000
  const elisa = [{ id: 'a', dir: 'out' as const, text: 'Qual o nome do aniversariante?', ts: 1 }, { id: 'b', dir: 'in' as const, text: 'moro longe, obrigada', ts: 2 },
    { id: 'c', dir: 'out' as const, text: 'Entendo! Se precisar, estamos à disposição.', ts: 3 }]
  assert.deepStrictEqual(planoFollow(elisa, null, 3 + 5 * H, 0), { acao: 'nada', motivo: 'sem pergunta pendente' })
}

// sem travessão (24/11/2026)
assert.deepStrictEqual(semTravessao(['A melhor forma é vir fazer uma visita com degustação — tenho certeza de que vocês vão se encantar.']),
  ['A melhor forma é vir fazer uma visita com degustação, tenho certeza de que vocês vão se encantar.'])
assert.deepStrictEqual(semTravessao(['Tatuapé – SP.', 'Pré-venda e bem-vinda']), ['Tatuapé, SP.', 'Pré-venda e bem-vinda'])

// bloco fixo de apresentação (opção A, 24/11/2026)
{
  const h1 = [{ id: 'a', dir: 'in' as const, text: 'quero orçamento', ts: 1 }]
  assert.deepStrictEqual(aplicarBloco(['Oi! Eu sou a Sofi', MARCA_BLOCO, 'Qual a data?'], h1), ['Oi! Eu sou a Sofi', BLOCO_SPASSO, 'Qual a data?'])
  assert.deepStrictEqual(aplicarBloco([`${MARCA_BLOCO} Qual a data?`], h1), [BLOCO_SPASSO, 'Qual a data?'])
  const jaFoi = [...h1, { id: 'b', dir: 'out' as const, text: BLOCO_SPASSO, ts: 2 }]
  assert.deepStrictEqual(aplicarBloco([MARCA_BLOCO, 'Qual a data?'], jaFoi), ['Qual a data?'], 'não repete')
  const andou = [...h1, { id: 'b', dir: 'out' as const, text: 'x', ts: 2 }, { id: 'c', dir: 'out' as const, text: 'y', ts: 3 }]
  assert.deepStrictEqual(aplicarBloco([MARCA_BLOCO, 'Ok?'], andou), ['Ok?'], 'conversa já andou: marca some')
}

// sem papagaio e sem "Anotei" (casos reais de 24/11/2026)
{
  const cli = (t: string) => [{ id: 'x', dir: 'out' as const, text: 'Qual a idade?', ts: 1 }, { id: 'y', dir: 'in' as const, text: t, ts: 2 }]
  assert.deepStrictEqual(semEco(['A Liz vai fazer 7 anos 🎉', 'Você já conhece nosso espaço pessoalmente?'], cli('Liz , vai fazer 7 anos')),
    ['Você já conhece nosso espaço pessoalmente?'])
  assert.deepStrictEqual(semEco(['A festa ficou para 10/01, com aproximadamente 50 a 70 convidados, para Samuel, Miguel e Gabriel. Qual idade cada um vai fazer?'],
    cli('a festa é para 3 Samuel, Miguel e Gabriel, a data seria 10/01 e a quantidade 50 a 70 convidados')), ['Qual idade cada um vai fazer?'])
  assert.deepStrictEqual(semEco(['Anotei a data de 9 de janeiro e aproximadamente 200 convidados 😊', 'Qual é o nome e a idade do aniversariante?'], cli('9 de janeiro uns 200 convidados')),
    ['Qual é o nome e a idade do aniversariante?'])
  assert.deepStrictEqual(semEco(['Anotei para domingo, 16 de maio de 2027, para 80 convidados. Qual é o nome?'], cli('No domingo')), ['Qual é o nome?'])
  // frase com informação da Sofi fica
  const preco = 'O valor depende da data e dos convidados; a vendedora confirma a disponibilidade de 12/01/2027. Qual o nome do aniversariante?'
  assert.deepStrictEqual(semEco([preco], cli('valor para 12/01/2027, 80 convidados')), [preco])
  // sem pergunta (passagem): não mexe
  assert.deepStrictEqual(semEco(['A Liz vai fazer 7 anos 🎉'], cli('Liz , 7 anos')), ['A Liz vai fazer 7 anos 🎉'])
  assert.deepStrictEqual(semEco(['Que delícia!', 'Quantos convidados?'], cli('dia 23/01')), ['Que delícia!', 'Quantos convidados?'])
}

// follow-up da Triagem (3 h, 24 h, 72 h; fecha em 96 h)
{
  const H = 3_600_000, t = 1_000_000_000_000
  const conv = [
    { id: '1', dir: 'in' as const, text: 'quero orçamento', ts: t },
    { id: '2', dir: 'out' as const, text: 'Qual a data?', ts: t + 1000 },
    { id: '3', dir: 'out' as const, text: 'toque 1', ts: t + 4 * H },
  ]
  assert.strictEqual(ancoraDoFollow(conv), t + 1000, 'âncora = 1ª fala da Sofi depois do cliente; o toque não desloca')
  assert.strictEqual(ancoraDoFollow([...conv, { id: '4', dir: 'in' as const, text: 'oi', ts: t + 5 * H }]), null, 'cliente falou por último')
  const a = t + 1000
  assert.deepStrictEqual(planoFollow(conv, null, a + 2 * H, 0), { acao: 'nada', motivo: 'ainda não venceu' })
  assert.deepStrictEqual(planoFollow(conv, null, a + 3 * H, 0), { acao: 'enviar', toque: 1, ancora: a })
  assert.deepStrictEqual(planoFollow(conv, { ancora: a, enviados: 1 }, a + 10 * H, 0), { acao: 'nada', motivo: 'ainda não venceu' })
  assert.deepStrictEqual(planoFollow(conv, { ancora: a, enviados: 1 }, a + 24 * H, 0), { acao: 'enviar', toque: 2, ancora: a })
  assert.deepStrictEqual(planoFollow(conv, null, a + 80 * H, 0), { acao: 'enviar', toque: 3, ancora: a }, 'atrasado: manda só o mais recente')
  assert.deepStrictEqual(planoFollow(conv, { ancora: a, enviados: 3 }, a + 90 * H, 0), { acao: 'nada', motivo: 'esperando o fechamento' })
  assert.deepStrictEqual(planoFollow(conv, { ancora: a, enviados: 3 }, a + 96 * H, 0), { acao: 'fechar', ancora: a })
  assert.deepStrictEqual(planoFollow(conv, { ancora: a - 5, enviados: 3 }, a + 3 * H, 0), { acao: 'enviar', toque: 1, ancora: a }, 'âncora nova zera a cadência')
  assert.deepStrictEqual(planoFollow(conv, null, a + 3 * H, a + 1), { acao: 'nada', motivo: 'backlog (antes da ativação)' })
  assert.deepStrictEqual(semEmoji(['Fico no aguardo 😊', '🎉']), ['Fico no aguardo'])
}

// trava do Pix (24/11/2026): prometeu passar sem chamar a ferramenta
assert.ok(prometePassar('A vendedora vai te enviar os dados do pagamento. Vou passar seu atendimento para ela agora.'))
assert.ok(prometePassar('Já repassei sua mensagem para a equipe.'))
assert.ok(prometePassar('Claro, conversem com calma. A vendedora continua o atendimento por aqui.'))
assert.ok(!prometePassar('Assim que tiver a data, vou passar para a vendedora. Qual a data da festa?'))
assert.ok(!prometePassar('O valor depende da data e dos convidados, a vendedora monta a proposta. Já tem uma data em mente?'))
assert.ok(!prometePassar('Claro, fico no aguardo 😊'))
import { dadosDoCard, gateDoLead } from '../lib/agent'

const F = CRM_MAP.fields
const brt = (iso: string) => Date.parse(iso + '-03:00')

// campos
const c = camposDosDados({ data_festa: '2027-01-23', convidados: 80.4, aniversariante: ' Theo ', idade: 5, periodo: 'Jantar', tipo_evento: 'Inventado' })
assert.deepStrictEqual(c.find(x => x.field_id === F.convidados.id)?.values, [{ value: 80 }])
assert.strictEqual(c.find(x => x.field_id === F.aniversariante.id)?.values[0].value, 'Theo')
assert.strictEqual(c.find(x => x.field_id === F.periodo.id)?.values[0].enum_id, 134350843)
assert.ok(!c.some(x => x.field_id === F.tipoEvento.id), 'opção inexistente não grava')
const ep = Number(c.find(x => x.field_id === F.dataFesta.id)?.values[0].value)
assert.strictEqual(new Date(ep * 1000).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }), '23/01/2027')
assert.strictEqual(camposDosDados({ data_festa: '23/01', idade: 300 }).length, 0)

// etapas
assert.strictEqual(etapaDoMotivo('Qualificado'), CRM_MAP.stages.qualificado.id)
assert.strictEqual(etapaDoMotivo('Quer visita'), CRM_MAP.stages.querVisita.id)
assert.strictEqual(etapaDoMotivo('Não é cliente'), CRM_MAP.stages.naoECliente.id)
assert.strictEqual(etapaDoMotivo('Reclamação'), CRM_MAP.stages.comVendedora.id)

// passagem: número da vendedora → funil dela
const N = VENDEDORAS.naomy, E = VENDEDORAS.edi
assert.deepStrictEqual(destinoDaPassagem('naomy', 'Qualificado'), { pipeline_id: N.pipelineId, status_id: N.etapas.novo, responsible_user_id: N.userId })
assert.deepStrictEqual(destinoDaPassagem('edi', 'Quer visita'), { pipeline_id: E.pipelineId, status_id: E.etapas.agendarVisita, responsible_user_id: E.userId })
assert.strictEqual(destinoDaPassagem('edi', 'Reclamação').status_id, E.etapas.emAtendimento)
assert.deepStrictEqual(destinoDaPassagem('edi', 'Currículo / vaga'), { pipeline_id: E.pipelineId, status_id: E.etapas.curriculo, responsible_user_id: E.userId })
assert.strictEqual(destinoDaPassagem('kuma', 'Currículo / vaga').status_id, CRM_MAP.stages.naoECliente.id)
assert.deepStrictEqual(destinoDaPassagem('naomy', 'Não é cliente'), { pipeline_id: CRM_MAP.pipelineId, status_id: CRM_MAP.stages.naoECliente.id })
assert.deepStrictEqual(destinoDaPassagem('kuma', 'Qualificado'), { pipeline_id: CRM_MAP.pipelineId, status_id: CRM_MAP.stages.qualificado.id })
assert.ok(!ehVendedora('toString'), 'nome de propriedade não vira vendedora')
assert.ok(FUNIS_DO_ATENDIMENTO.includes(N.pipelineId) && FUNIS_DO_ATENDIMENTO.includes(E.pipelineId))

// horário (sex 20/11/2026)
assert.ok(dentroDoHorario(brt('2026-11-20T10:00:00')))
assert.ok(!dentroDoHorario(brt('2026-11-20T18:00:00')))
assert.ok(!dentroDoHorario(brt('2026-11-21T12:30:00'))) // sábado depois das 12h
assert.ok(!dentroDoHorario(brt('2026-11-22T11:00:00'))) // domingo
assert.strictEqual(proximaAbertura(brt('2026-11-21T13:00:00')), brt('2026-11-23T10:00:00')) // sáb tarde → segunda
assert.ok(/volta amanhã às 10h/.test(linhaDeAgora(brt('2026-11-20T19:00:00'))))
assert.ok(/volta segunda-feira às 10h/.test(linhaDeAgora(brt('2026-11-21T15:00:00'))))

// saudação obrigatória só na primeira fala
const h0 = [{ id: '1', dir: 'in' as const, text: 'tem data 23/01?', ts: 1 }]
assert.ok(garantirSaudacao(['Vou anotar!'], h0)[0].startsWith('Oii! Eu sou a Sofi'))
assert.deepStrictEqual(garantirSaudacao([SAUDACAO], h0), [SAUDACAO])
assert.deepStrictEqual(garantirSaudacao(['Ok'], [...h0, { id: '2', dir: 'out', text: 'x', ts: 2 }]), ['Ok'])
// com nome, sem "oi" repetido no balão seguinte e no máximo 1 emoji (caso Mayara, 23/11/2026)
const mayara = garantirSaudacao(['Oi, Mayara! Obrigada pelo interesse em trabalhar com a Spasso 😊 Vou repassar.'], h0, 'Mayara')
assert.deepStrictEqual(mayara, ['Oi, Mayara! Eu sou a Sofi do Spasso Kids.', 'Obrigada pelo interesse em trabalhar com a Spasso 😊 Vou repassar.'])
assert.deepStrictEqual(garantirSaudacao(['Olá! Tem sim.'], h0, null), ['Oii! Eu sou a Sofi do Spasso Kids 😊', 'Tem sim.'])
assert.deepStrictEqual(garantirSaudacao(['Oito convidados?'], h0, 'ana')[1], 'Oito convidados?')
assert.deepStrictEqual(garantirSaudacao(['Oi, Ana! Eu sou a Sofi do Spasso Kids 😊', 'Oi Ana, tem sim.'], h0, 'Ana'), ['Oi, Ana! Eu sou a Sofi do Spasso Kids 😊', 'Tem sim.'])
assert.strictEqual(saudacao('mayara silva'), 'Oi, Mayara! Eu sou a Sofi do Spasso Kids. Como posso te ajudar?')
assert.strictEqual(saudacao('~ May 🌸'), SAUDACAO)
assert.strictEqual(primeiroNome('TESTE SOFI - 1234'), null)
assert.strictEqual(primeiroNome('5511999999999'), null)

// nome com moderação e sem "Perfeito" (caso Maria Clara, 24/11/2026)
const mc = [{ id: 'a', dir: 'in' as const, text: 'Olá! Meu nome é Maria Clara, tenho 16 anos', ts: 1 }]
assert.strictEqual(nomeDito(mc), 'Maria Clara')
assert.strictEqual(primeiroNome('Maria Clara Pontes'), 'Maria Clara')
assert.strictEqual(primeiroNome('Maria da Silva'), 'Maria')
assert.deepStrictEqual(garantirSaudacao(['Obrigada pelo interesse em trabalhar com a Spasso, Maria Clara! Você tem experiência?'], mc, 'Maria Clara')[0], 'Oi, Maria Clara! Eu sou a Sofi do Spasso Kids 😊')
assert.deepStrictEqual(
  naturalizar(['Oi, Maria Clara! Eu sou a Sofi do Spasso Kids 😊', 'Obrigada pelo interesse em trabalhar com a Spasso, Maria Clara! Você tem experiência?'], mc, 'Maria Clara'),
  ['Oi, Maria Clara! Eu sou a Sofi do Spasso Kids 😊', 'Obrigada pelo interesse em trabalhar com a Spasso! Você tem experiência?'])
const meio = [...mc, { id: 'b', dir: 'out' as const, text: 'Você tem experiência, Maria Clara?', ts: 2 }, { id: 'c', dir: 'in' as const, text: 'tenho', ts: 3 }]
assert.deepStrictEqual(naturalizar(['Perfeito, Maria Clara! Vou anotar. Em qual bairro você mora?'], meio, 'Maria Clara'), ['Vou anotar. Em qual bairro você mora?'])
assert.deepStrictEqual(naturalizar(['Ótimo! Em qual bairro?'], meio, null), ['Em qual bairro?'])
assert.deepStrictEqual(naturalizar(['Certinho, qual bairro?'], meio, null), ['Certinho, qual bairro?'])
// nome volta a valer depois de 2 respostas sem ele (despedida)
const longe = [...meio, { id: 'd', dir: 'out' as const, text: 'Qual bairro?', ts: 4 }, { id: 'e', dir: 'out' as const, text: 'Pode mandar o currículo?', ts: 5 }]
assert.deepStrictEqual(naturalizar(['Obrigada, Maria Clara! Fica salvo.'], longe, 'Maria Clara'), ['Obrigada, Maria Clara! Fica salvo.'])

// aviso de fora do horário na passagem (sáb 21/11 15h → segunda)
const sab = brt('2026-11-21T15:00:00')
const av = garantirAvisoForaDoHorario(['Perfeito! Vou passar para a vendedora, que já chama você por aqui.'], 'Qualificado', sab)
assert.strictEqual(av.length, 2)
assert.ok(!/já chama/.test(av[0]) && /segunda-feira a partir das 10h/.test(av[1]))
assert.deepStrictEqual(garantirAvisoForaDoHorario(['Ela chama você segunda às 10h.'], 'Qualificado', sab), ['Ela chama você segunda às 10h.'])
assert.deepStrictEqual(garantirAvisoForaDoHorario(['Obrigada!'], 'Currículo / vaga', sab), ['Obrigada!'])
assert.deepStrictEqual(garantirAvisoForaDoHorario(['Ok'], 'Qualificado', brt('2026-11-20T11:00:00')), ['Ok'])
assert.deepStrictEqual(garantirAvisoForaDoHorario(['Ok'], '', sab), ['Ok'])

// gate (fail-closed)
const base = { id: 1, pipeline_id: CRM_MAP.pipelineId, status_id: CRM_MAP.stages.atendendo.id, _embedded: { tags: [{ id: 1, name: 'Sofi' }] } }
assert.ok(gateDoLead(base).ok)
assert.ok(!gateDoLead({ ...base, pipeline_id: 13303247 }).ok)
assert.ok(!gateDoLead({ ...base, _embedded: { tags: [] } }).ok)
assert.ok(!gateDoLead({ ...base, _embedded: { tags: [{ id: 1, name: 'sofi' }, { id: 2, name: 'atendimento-humano' }] } }).ok)

// dados do card
assert.strictEqual(dadosDoCard({ ...base, custom_fields_values: [{ field_id: F.convidados.id, values: [{ value: 80 }] }, { field_id: 999, values: [{ value: 'x' }] }] }), 'Convidados: 80')

// liberação (lista de teste ou todos; a Central grava em ak:liberacao)
import { liberadoPor } from '../lib/liberados'
const teste = { modo: 'teste' as const, numeros: ['5511999990000'] }
assert.ok(liberadoPor(teste, '5511999990000'))
assert.ok(liberadoPor(teste, '+55 (11) 99999-0000'))
assert.ok(liberadoPor(teste, '551199990000'), 'sem o 9º dígito')
assert.ok(!liberadoPor(teste, '5511988887777'))
assert.ok(!liberadoPor(teste, ''))
assert.ok(!liberadoPor({ modo: 'teste', numeros: [] }, '5511999990000'), 'lista vazia = ninguém')
assert.ok(liberadoPor({ modo: 'todos', numeros: [] }, '5511988887777'))

// fluxo de vagas (2026-12-04): textos fixos do Spasso, nunca do modelo
import { CARTAO_VITORIA, FECHAMENTO_GRUPO, FECHAMENTO_MENOR, FECHAMENTO_VITORIA, MARCA_VAGAS, VAGAS_COMO_FUNCIONA, VAGAS_VALORES, aplicarVagas, fecharVaga } from '../lib/vagas'
const sauda = 'Oi, Camila! Eu sou a Sofi do Spasso Kids 😊'
assert.deepStrictEqual(aplicarVagas([sauda, MARCA_VAGAS, 'Você já trabalhou de garçonete?'], [], true), [sauda, VAGAS_COMO_FUNCIONA, VAGAS_VALORES, 'Você já trabalhou de garçonete?'])
assert.deepStrictEqual(aplicarVagas([MARCA_VAGAS, 'Pergunta?'], [{ id: '1', dir: 'out', text: VAGAS_COMO_FUNCIONA, ts: 1 }], true), ['Pergunta?'], 'texto de vagas só uma vez')
assert.deepStrictEqual(aplicarVagas([`${MARCA_VAGAS} Pergunta?`], [], false), ['Pergunta?'], 'marca fora de hora some')
assert.ok(/Monitoria: R\$ 55/.test(VAGAS_VALORES) && /16 anos/.test(VAGAS_COMO_FUNCIONA))
const g = fecharVaga(['Obrigada pelas respostas!', 'Se tiver currículo, pode mandar aqui mesmo.', 'entra no grupo https://chat.whatsapp.com/xyz'], 'grupo')
assert.deepStrictEqual(g, ['Obrigada pelas respostas!', FECHAMENTO_GRUPO, CARTAO_VITORIA, 'Se tiver currículo, pode mandar aqui mesmo.'], 'link do modelo sai, o do código entra; currículo por último')
assert.ok(FECHAMENTO_GRUPO.includes('https://chat.whatsapp.com/I6ynnK1RGUqEQlMhKCZ1Xj') && !FECHAMENTO_GRUPO.includes('?s='), 'link sem parâmetros')
assert.deepStrictEqual(fecharVaga([sauda, 'Obrigada pelo interesse!'], 'vitoria'), [sauda, 'Obrigada pelo interesse!', FECHAMENTO_VITORIA, CARTAO_VITORIA])
const m = fecharVaga(['Obrigada pelo interesse!', 'Se tiver currículo, pode mandar.'], 'menor')
assert.deepStrictEqual(m, ['Obrigada pelo interesse!', FECHAMENTO_MENOR], 'menor: sem grupo, sem cartão, sem currículo')
assert.ok(!/[—–]/.test([VAGAS_COMO_FUNCIONA, VAGAS_VALORES, FECHAMENTO_GRUPO, FECHAMENTO_VITORIA, FECHAMENTO_MENOR].join(' ')), 'sem travessão')

// Mensagem que chega antes do card ser da Sofi (lib/pendentes.ts, 16/12/2026)
import { RECONFERIR_MIN, agendarReconferencia, equipeAssumiu, esperaDaReconferencia, guardarPendente, temPendente, tirarPendentes } from '../lib/pendentes'
import { recusaDaIA } from '../lib/llm'
assert.strictEqual(RECONFERIR_MIN.reduce((s, _, i) => s + esperaDaReconferencia(i)!, 0), 360, 'as esperas somam 6 h')
assert.strictEqual(esperaDaReconferencia(RECONFERIR_MIN.length), null, 'depois da última não agenda mais')
assert.ok(recusaDaIA(new Error('400 Request blocked.')) && recusaDaIA(new Error('input was flagged')) && !recusaDaIA(new Error('429 Rate limit')), 'recusa da OpenAI')
async function testePendentes(): Promise<void> {
  const tel = '5500900000001', msgP = (id: string) => ({ id, texto: id, tipo: '', lid: '', inst: 'edi', ts: 1 })
  const { redis } = await import('../lib/redis')
  const limpar = () => redis.del('sofi:pend:0000000001', 'sofi:equipe:0000000001')
  const fetchReal = globalThis.fetch, agendados: string[] = []
  // o QStash é simulado: nada é agendado de verdade
  globalThis.fetch = (async (u: any, o: any) => String(u).includes('/v2/publish/') ? (agendados.push(o.headers['Upstash-Delay']), new Response('{}')) : fetchReal(u, o)) as typeof fetch
  try {
    await limpar()
    await guardarPendente(tel, msgP('a')); await guardarPendente(tel, msgP('b'))
    assert.deepStrictEqual(agendados, ['1m'], 'agenda uma vez só, na primeira mensagem')
    assert.deepStrictEqual((await tirarPendentes(tel)).map(m => m.id), ['a', 'b'], 'sai tudo, na ordem')
    assert.strictEqual(await temPendente(tel), false)
    await guardarPendente(tel, msgP('c')); await agendarReconferencia(tel, RECONFERIR_MIN.length)
    assert.strictEqual(await temPendente(tel), false, 'acabaram as tentativas: apaga')
    await guardarPendente(tel, msgP('d')); await equipeAssumiu(tel)
    assert.strictEqual(await temPendente(tel), false, 'a equipe falou: descarta')
    await guardarPendente(tel, msgP('e'))
    assert.strictEqual(await temPendente(tel), false, 'conversa da equipe: não guarda')
  } finally { globalThis.fetch = fetchReal; await limpar() }
}
testePendentes().then(() => console.log('test-unit: todas as travas passaram')).catch(e => { console.error(e); process.exit(1) })
