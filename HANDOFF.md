# Sofi · agente de IA da Spasso Kids & Teens — HANDOFF

**Estado em 2026-11-23: no ar, em teste, nos números da Naomy e da Edi** (servidor `UAZAPI_SPASSO_URL`, tokens `UAZAPI_TOKEN_NAOMY`/`_EDI`).
- Webhook de cada instância → `/api/uazapi?inst=naomy|edi&secret=...` (evento `messages`, exclui `wasSentByApi` e grupos). Sem `inst` = "kuma" (repasse do Ítalo SDR, mantido).
- `TESTE_NUMEROS` = dono + pessoais da Naomy e da Edi. Fora disso, ignora.
- Lead nasce na Triagem com a vendedora do número como responsável; a instância fica em `sofi:inst:<leadId>` (Redis) e a resposta sai por ela.
- Passagem (`destinoDaPassagem` em `lib/crm-map.ts`): Qualificado → NOVO DA SOFI, Quer visita → AGENDAR VISITA, demais → EM ATENDIMENTO, no funil "Naomy" (14814284) ou "Edi" (14814288); "Não é cliente" fica na Triagem.
- Lead aberto nos funis das vendedoras conta como o mesmo atendimento: a Sofi não abre card novo.
- Mensagem `fromMe` que não veio da API = a vendedora respondeu pelo celular → tag `atendimento-humano`.
- Os dois números também estão no Coex: o lead real nasce no "Funil de vendas / CONTATO NOVO" (responsável Ediane) e o robô de menu do Kommo responde.

**Mensagem antes do card (2026-12-16, commit ada86cf):** o card às vezes só ganha a Triagem + tag `sofi` depois dos 18 s que a Sofi espera. Agora a mensagem fica em `sofi:pend:<tel>` (8 h) e o QStash chama `/api/uazapi?resgate=1` em 1, 3, 10, 30, 90, 180 e 360 min (uma agenda a próxima). Card apareceu → `entregar()` e a Sofi responde. Mensagem `fromMe` (vendedora ou robô) descarta e bloqueia a guarda por 24 h (`sofi:equipe:<tel>`). Código em `lib/pendentes.ts`. Atenção: `api/inbound.ts` não recebe nada hoje (o Kommo não tem webhook); toda entrada é pela uazapi.
**Recusa da OpenAI:** `recusaDaIA()` (flagged, usage policy, request blocked) tenta mais uma vez; repetiu → passa para a vendedora. Evals 35/35.
**Instagram:** a Sofi não atende; cards de Instagram com a tag `sofi` ficam parados na Triagem (decisão do dono pendente).

**Teste valendo (2026-11-23, até o dono parar):** `ATENDE_TRIAGEM=sim`. O round robin do Kommo (configurado pelo dono) manda um lead para o robô e outro para a Triagem da Sofi com a tag `sofi`. Para número fora da lista, a Sofi procura o card na Triagem com a tag em até 3 tentativas de 6 s; achou → atende; não achou → ignora (é do robô). Nunca cria card para esses números. Resumo da passagem vai **só na nota** (campo Resumo não é mais gravado). Parar: pausa geral na Central IAs Kuma ou `ATENDE_TRIAGEM` fora + redeploy.

**Ajustes do 1º lead real (2026-11-23):** etapa **CURRÍCULO** no fim dos funis Naomy (114480904) e Edi (114480908) e motivo **"Currículo / vaga"** (enum 134351013): vai para o funil da vendedora do número, sem tarefa. Saudação com o nome quando parece nome de pessoa (`saudacao()` / `primeiroNome()` em `lib/llm.ts`); `garantirSaudacao` tira o "oi"/nome repetido do balão seguinte e deixa no máximo 1 emoji. Currículo e "Não é cliente": sem prometer retorno, prazo ou orientações. Evals 19/19.

**2026-11-24:** currículo ganhou **triagem** (prompt 8.1): agradece, pergunta função/serviço e freela ou fixo, experiência, disponibilidade + bairro e pede o currículo (PDF ou foto; o arquivo fica no chat do Kommo pelo Coex). Só então passa, com o resumo em ficha na nota. Fora do horário, na passagem, avisa que a vendedora entra em contato no horário de atendimento (dia e 10h). Evals 20 cenários (novo: `curriculo-completo`).
Depois: com as respostas 1 a 3 já passa (currículo opcional, oferecido na mensagem final). Aviso de fora do horário na passagem garantido no código (`garantirAvisoForaDoHorario` em `lib/llm.ts`, usa `quandoVolta` de `lib/horario.ts`); currículo e não cliente ficam sem prazo. Evals 20/20.

**2026-11-24 (tom):** `naturalizar()` em `lib/llm.ts` tira "Perfeito/Ótimo/Excelente/Maravilha/Show/Certo/Entendi/Combinado" do começo do balão e tira o nome do cliente se ele já apareceu nesta resposta ou nas 2 últimas da Sofi. `nomeDito()` pega o nome que o cliente escreveu ("meu nome é...") quando o contato não tem nome; `primeiroNome()` aceita compostos comuns (Maria Clara). Prompt: nome só na apresentação e no máximo mais 1 vez; sem narrar "vou anotar"; currículo de menor começa com `⚠️ Menor de idade (N anos)`. Evals 21 (checagem geral `VICIOS` em todos + `curriculo-menor-sem-repetir-nome`).

**2026-11-24 (espera do currículo):** se a pessoa diz que vai mandar o currículo agora, a Sofi usa `aguardar_curriculo` (não passa), grava o prazo em `sofi:aguarda:<lead>` e agenda no **QStash** (`QSTASH_URL`/`QSTASH_TOKEN`, os mesmos do SDR/Ítalo; `SELF_URL`) a chamada de `POST /api/finalizar` em 60 min (header `x-webhook-secret` repassado). Lá: prazo vencido e card ainda com a Sofi → `processLead` com ordem do sistema (despede e passa para CURRÍCULO; se o modelo não passar, o código passa). Currículo chegou antes → gate barra, nada acontece. Evals 22/22.

**2026-11-24 (trava de passagem):** se a resposta final promete passar (`prometePassar()` em `lib/llm.ts`: "vou passar/repassar/encaminhar", "a vendedora continua"…, só em resposta SEM pergunta) e `passar_para_vendedora` não foi chamada, o modelo recebe uma cobrança (1 vez) para chamar a ferramenta com o motivo certo ou reescrever sem prometer. Nasceu do cenário pix, que oscilou. Evals 22/22.

**2026-11-24 (follow-up da Triagem, base: skill followup-ia-metrik adaptada ao Kommo):** etapas **FOLLOW 1 · 3H** (114485104), **FOLLOW 2 · 24H** (114485108), **FOLLOW 3 · 72H** (114485112) depois de SOFI ATENDENDO.
- Varredura `/api/follow` agendada no QStash a cada 20 min (schedule `scd_5AnFL2ez4s5GKLhZMr7xA6D4cf3r`); só roda em horário comercial (seg–sex 10h–18h, sáb 10h–12h) e envia só com `FOLLOW_SEND=1` (`?dry=1` = só o plano). Até 5 envios por rodada.
- Regra em `lib/follow.ts` (testada no test-unit): âncora = 1ª fala da Sofi depois da última fala do cliente (os toques não deslocam); toques em 3/24/72 h; atrasado manda só o mais recente; esgotou + 96 h → **SEM RESPOSTA** com nota. `FOLLOW_DESDE` (2026-11-24T02:51Z) congela o backlog. Estado em `sofi:follow:<lead>`.
- O toque é escrito pela Sofi em **modo follow** (conversa até a última fala dela, sem ferramentas, sem emoji, sem se apresentar): `instrucaoDoToque()`.
- Cliente respondeu: o card volta para SOFI ATENDENDO e a cadência recomeça na próxima parada. Lead esperando currículo fica fora.
- Desligar: `FOLLOW_SEND` fora + redeploy, ou apagar o schedule no QStash. Evals 24/24.

Estado em 2026-11-20: **em teste pelo número da Kuma** (TRANSPORT=uazapi com a instância do Ítalo SDR). O SDR repassa para `/api/uazapi` só os números de `SOFI_TESTE_NUMEROS` (no SDR); a Sofi confere `TESTE_NUMEROS` na entrada, no atendimento e no envio (vazio = ninguém, `todos` = todos). Para desligar o teste: apagar `SOFI_TESTE_NUMEROS`/`SOFI_URL` no SDR e redeploy; na Sofi, `TRANSPORT=dry`.

## Onde está
- Produção: https://sofi-agente-ia-spasso-kids.vercel.app (Vercel, time kumatech4-8384s-projects, projeto `sofi-agente-ia-spasso-kids`, deploy pela CLI).
- Código: este repositório (GitHub `EmanuelAkumaA/sofi-agente-ia-spasso-kids`). Commits com autor kumatech4.
- Segredos: `.env.local` (fora do Git) e envs de produção da Vercel. Variáveis em `.env.local.example`.
- Base de conhecimento: `../CONHECIMENTO-DAS-CONVERSAS.md` e `../PLANO.md`.

## Como funciona
Webhook `add_message` do Kommo → `api/inbound.ts` → gate (funil Triagem + tag `sofi` + sem `atendimento-humano`)
→ áudio/imagem/PDF viram texto → histórico no Redis → espera 12 s (junta mensagens) → `lib/llm.ts` (OpenAI Responses,
`prompt.md`) com 2 ferramentas (`lib/tools.ts`) → envio (`lib/transport.ts`) → diário (`ak:exec`).
- `registrar_dados`: grava data, convidados, aniversariante, idade, tipo de evento, período, conhece o espaço, visita, cliente da casa.
- `passar_para_vendedora`: motivo + resumo, move a etapa, põe `atendimento-humano`, nota e tarefa para o responsável. A Sofi para.
- Mensagem "outgoing" que não é eco da Sofi (vendedora respondeu pelo celular ou Kommo) → `atendimento-humano`: a Sofi sai.

## Kommo (criado em 2026-11-20, IDs em `lib/crm-map.ts`)
Funil **Triagem Sofi (IA)**: Leads de entrada → SOFI ATENDENDO → QUALIFICADO - VENDEDORA / QUER VISITA - AGENDAR /
COM A VENDEDORA / SEM RESPOSTA / NÃO É CLIENTE. 11 campos novos + "Data da Festa" (já existia). Tags `sofi`, `atendimento-humano`.
As etapas de sistema ficaram "Incoming leads / Closed - won / Closed - lost" (a API não renomeia; trocar na tela).

## Regras do dono (2026-11-20)
Nome Sofi; abre com "Oii! Eu sou a Sofi da Spasso Kids. Como posso te ajudar?"; só diz que é assistente se perguntarem;
**não fala valores** nem tabela; não diz quem paga (criança) → vendedora explica; qualifica e/ou identifica interesse em visita
e passa para a vendedora agendar. Exceção mantida do FAQ da cliente: cashback de R$ 300 da decoração e 20 cervejas de cortesia.

## Testes
- `node --env-file=.env.local node_modules/tsx/dist/cli.mjs scripts/test-unit.ts` (travas de lógica)
- `node --env-file=.env.local node_modules/tsx/dist/cli.mjs scripts/evals.ts [filtro] [--vezes=N] [--ver]` (18 cenários, juiz) — **18/18 antes de publicar prompt**.
- Laboratório em produção: `POST /api/teste` com `x-webhook-secret` — `{acao:'criar'}`, `{acao:'falar',leadId,texto}`, `historico`, `limpar`, `diario`.
- `GET /api/validate` confere o mapa contra o Kommo vivo.
- E2E de 2026-11-20 no lead de teste 76324737 ("TESTE SOFI (Kuma) - pode apagar"): 5 respostas, 7 campos, etapa Qualificado, nota, tarefa, silêncio depois. ~R$ 0,01 a conversa.

## Pegadinhas
- O `&` em "SPASSO KIDS & TEENS" quebra `npm`/`npx`/`.cmd` no Windows: rode `node node_modules/typescript/bin/tsc`, `node node_modules/tsx/dist/cli.mjs` e a CLI da Vercel por `node <caminho>/vercel/dist/vc.js`.
- A API do Kommo não cria lead na etapa "Leads de entrada" (NotSupportedChoice): o card de teste nasce em SOFI ATENDENDO.

## Para ir ao ar (pendente)
1. Conectar o número (Coex) e uma instância uazapi no mesmo número; envs `UAZAPI_BASE_URL`, `UAZAPI_TOKEN`, `TRANSPORT=uazapi`, redeploy.
2. Fonte do número → funil Triagem; desligar os robôs de menu (boas-vindas e FONTE) nesse número.
3. Automação no Kommo: tag `sofi` em quem entra na Triagem (rampagem: 1 número de teste → 10 leads → todos).
4. Criar o webhook `add_message` apontando para `/api/inbound?secret=...` (via API).
5. Teste E2E no número do dono, depois rampagem.
Depois: follow-up (2 toques, dia seguinte), lembrete de visita, origem do lead, relatório no grupo, envio de materiais.

**2026-11-24 (análise dos 10 primeiros leads reais):** corrigido: papagaio e "Anotei" (prompt + `semEco()` em `lib/llm.ts`: tira "Anotei/Vou anotar/Registrei..." do começo do balão e a frase sem pergunta com 2+ números/nomes que o cliente acabou de mandar, se a resposta tem pergunta); mensagem nova no meio da resposta agora refaz também quando ela só gravou dados (`processLead`); nunca repetir pergunta, resposta vaga vale, não perguntar ano óbvio; visita convidada uma vez e, já qualificado pedindo orçamento, passa na hora como Qualificado; faixa de datas não vira `data_festa` (vai no resumo). Evals 28/28 (novos: sem-papagaio, orcamento-ja-qualificado, faixa-de-datas, ano-obvio).
Conflito aberto (Kommo/vendedoras, não código): o robô de menu e a mensagem pronta "Seja bem-vinda… Sou a Naomy" ainda saem em cards da Sofi e a tiram do atendimento.

**2026-11-24 (bloco de apresentação, opção A + sem travessão):** na primeira resposta de cliente de festa, o modelo põe `[[APRESENTACAO]]` num balão e o código troca pelo texto fixo `BLOCO_SPASSO` (`lib/llm.ts`: espaço 1.300 m² no Tatuapé, pé-direito 10 m, brinquedos, finger food, 4 h + 30 min, 50 a 350 convidados, cortesia até 5 anos). Só no começo (`podeBloco`: no máximo a saudação enviada), uma vez por conversa; não sai para currículo/fornecedor/pós-venda. **Cortesia até 5 anos liberada** (antes a Sofi não dizia quem paga). Travessão proibido no prompt e trocado por vírgula no código (`semTravessao`). Regra do orçamento precisada: passa na hora só se já convidou para a visita. Evals 31/31.

**2026-11-25 (pedido das vendedoras + bugs do dia):** "o Spasso" (saudação "Eu sou a Sofi do Spasso Kids", prompt e trava `generoSpasso()`); sem reação sem nexo ("Que delícia!" para idade: prompt + `REACAO_SEM_NEXO` no `naturalizar`); **sem convite à visita**: com os 3 dados passa na hora como Qualificado ("a vendedora envia o orçamento e as informações"), visita só se o cliente pedir ("Quer visita" tem prioridade); frase do aniversariante padronizada (`fraseDoAniversariante()`). Bugs: envio que falha com "not on WhatsApp" tenta de novo pelo @lid de quem escreveu (`sofi:lid:<lead>`, `lib/transport.ts`); follow só com pergunta pendente (despedida não recebe toque); bloco sai mesmo se o cliente mandou "bom dia/tudo bem" antes (`podeBloco`); `TESTE_NUMEROS=nenhum` (a Sofi não responde mais conversa interna da equipe nos números da Naomy/Edi; o teste pelo WhatsApp da Kuma também parou). Evals 31/31.

**2026-12-06 (cards duplicados e Central fora do atendimento):** a Central gravou `ak:liberacao` = "todos" e a Sofi tratou todo lead como número de teste: criou card próprio "TESTE SOFI" (16 duplicados num dia) e atendeu até leads do robô. Corrigido: só número de teste explícito (`TESTE_NUMEROS`, modo teste) cria card; nos demais a Sofi espera o card do round robin (Triagem + tag). **Decisão do dono: a Central não interfere no atendimento.** `ak:liberacao` é ignorado (`liberacaoAtual()` só lê as envs) e `POST ?r=liberacao` responde 403; a Central segue com pausa geral, pausa/devolução por card, responder e follow. Também: o card é renomeado com o nome que a pessoa diz (`nomeDito()`: "meu nome é", "me chamo", "sou a Tati"; só troca nome padrão "Lead #"/"TESTE SOFI"); conversa recusada pela OpenAI ("flagged") passa para a vendedora como "Pedido fora do padrão". Evals 35/35.
