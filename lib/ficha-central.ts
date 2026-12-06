// Ficha da Sofi para a aba "Ficha da IA" da Central IAs Kuma (GET /api/kuma-central?r=ficha).
// Atualizar junto com o código quando a regra mudar (prompt.md, lib/tools.ts, lib/crm-map.ts, lib/follow.ts).
export const FICHA: Array<{ titulo: string; itens: string[] }> = [
  {
    titulo: 'O que a Sofi faz',
    itens: [
      'Atende o WhatsApp do Buffet Spasso Kids & Teens (Tatuapé, São Paulo) pelos números da Naomy e da Edi, com texto, áudio, foto e PDF.',
      'Recebe quem chega, tira dúvidas sobre o espaço e a festa e entende o que a pessoa quer.',
      'Qualifica a festa: data, número de convidados, nome e idade do aniversariante.',
      'Passa o cliente pronto para a vendedora do número (Naomy ou Edi), que manda o orçamento, agenda a visita e fecha.',
      'Nunca fala valores nem tabela. Só diz que crianças até 5 anos são cortesia.',
      'Não diz que é assistente virtual sem ser perguntada.',
    ],
  },
  {
    titulo: 'Funil que ela gerencia',
    itens: [
      'Triagem Sofi (IA): Leads de entrada → SOFI ATENDENDO → FOLLOW 1 · 3H → FOLLOW 2 · 24H → FOLLOW 3 · 72H → SEM RESPOSTA / NÃO É CLIENTE.',
      'Só atende card na Triagem com a tag sofi e sem a tag atendimento-humano.',
      'Lead que já está aberto no funil de uma vendedora conta como o mesmo atendimento: ela não abre card novo.',
    ],
  },
  {
    titulo: 'Onde ela larga o lead',
    itens: [
      'Qualificado (data, convidados e aniversariante): funil da vendedora, etapa NOVO DA SOFI. Ela avisa que a vendedora manda o orçamento por ali mesmo.',
      'Quer visita (só quando o cliente pede): etapa AGENDAR VISITA. A vendedora confirma o horário; a Sofi não confirma.',
      'Desconto, pediu atendente, pós-venda, financeiro, reclamação, assunto delicado ou pergunta que ela não sabe: etapa EM ATENDIMENTO.',
      'Currículo ou vaga: triagem curta (função, experiência, dias e bairro) e etapa CURRÍCULO. O sistema manda o grupo da equipe ou o contato da Vitória.',
      'Fornecedor, parceria ou engano: fica em NÃO É CLIENTE.',
      'Em toda passagem: nota com resumo, tarefa para a vendedora e tag atendimento-humano. A Sofi para de responder.',
      'Fora do horário da equipe (seg a sex, 10h às 18h; sábado, 10h às 12h), avisa quando a vendedora vai chamar.',
    ],
  },
  {
    titulo: 'Regras do follow-up',
    itens: [
      'Só manda em horário comercial (seg a sex, 10h às 18h; sábado, 10h às 12h).',
      'Cliente parou de responder: toques em 3 horas, 24 horas e 72 horas, escritos pela Sofi a partir da conversa.',
      'Sem resposta depois dos 3 toques e mais 96 horas: o card vai para SEM RESPOSTA com nota.',
      'Cliente respondeu: o card volta para SOFI ATENDENDO e a conversa segue.',
    ],
  },
  {
    titulo: 'Quando ela sai de cena',
    itens: [
      'Card com a tag atendimento-humano.',
      'A vendedora respondeu pelo celular ou pelo Kommo: o card ganha atendimento-humano e a Sofi sai.',
      'Depois de passar para a vendedora.',
      'Pausada pela Central de IA da Kuma.',
    ],
  },
]

export const FICHA_CENTRAL = {
  fontes: [
    { icone: 'bot', titulo: 'Base da Sofi', quem: 'mantida pela Kuma', texto: 'O que o Spasso confirmou com a Kuma: endereço, horários, espaço, festas, gastronomia, decoração, cortesias, formas de pagamento e as vagas.', itens: ['Inclui o FAQ do Spasso: cashback de R$ 300 da decoração e 20 cervejas de cortesia são as únicas exceções à regra de não falar valores.', 'Muda por Ensinar a Sofi: a Kuma aplica e testa antes de publicar.'] },
    { icone: 'message-circle', titulo: 'A conversa', quem: 'o que o cliente manda', texto: 'Texto, áudio, foto e PDF. O áudio vira texto antes de a Sofi ler; foto e PDF ela lê e entende (tema de decoração, comprovante, currículo).', itens: ['Comprovante de pagamento vai direto para a vendedora (financeiro).', 'Ela junta as mensagens que chegam em sequência e responde tudo de uma vez.'] },
    { icone: 'clock', titulo: 'O que ela não vê', quem: 'fica com a vendedora', texto: 'A Sofi não vê a agenda nem a tabela de preços. Nunca diz que uma data está livre ou ocupada, nem quanto custa.', itens: ['Data, valor, desconto e horário de visita: a vendedora confirma.', 'Nunca manda chave Pix nem dado bancário.'] },
  ],
  passos: [
    ['O cliente pergunta', 'Por texto, áudio, foto ou PDF.'],
    ['Procura na base', 'Espaço, festas, cortesias, pagamento. Achou, responde e volta à qualificação.'],
    ['Precisa da agenda ou do preço', 'Diz que a vendedora confirma e segue pegando os dados da festa.'],
    ['Não achou: não inventa', 'Diz que vai confirmar com a vendedora e passa como "Pedido fora do padrão".'],
  ],
  campos: [
    { campo: 'Data da Festa', valores: [], texto: 'Só quando o cliente crava um dia. Faixa de datas ("22 a 24/01") ou só o mês não vira data: vai no resumo.', de: 'pessoa' },
    { campo: 'Convidados', valores: [], texto: 'Número aproximado que o cliente disser.', de: 'pessoa' },
    { campo: 'Aniversariante e Idade', valores: [], texto: 'Nome do aniversariante (ou homenageado) e a idade que vai fazer.', de: 'pessoa' },
    { campo: 'Tipo de evento', valores: ['Aniversário infantil', 'Aniversário teen', 'Festa adulta', 'Formatura / festa escolar', 'Confraternização', 'Chá revelação / bebê', 'Outro'], texto: 'Quando aparece na conversa. Ela não pergunta só para preencher.', de: 'pessoa' },
    { campo: 'Período', valores: ['Almoço', 'Jantar', 'A definir'], texto: 'Quando o cliente souber. Ela não pergunta só para preencher.', de: 'pessoa' },
    { campo: 'Conhece o espaço', valores: ['Sim', 'Não'], texto: 'Se o cliente contar que já veio ou nunca veio.', de: 'pessoa' },
    { campo: 'Interesse em visita', valores: ['Quer visitar', 'Talvez', 'Não agora'], texto: 'Quando o cliente fala em conhecer o espaço. Com a preferência de dia e período, em texto.', de: 'pessoa' },
    { campo: 'Cliente da casa', valores: ['Novo', 'Já fez festa'], texto: 'Se o cliente disser que já fez festa no Spasso.', de: 'pessoa' },
    { campo: 'Motivo da passagem', valores: ['Qualificado', 'Quer visita', 'Desconto / negociação', 'Pós-venda', '+7'], texto: 'Por que ela passou para a vendedora. Decide a etapa em que o card cai.', de: 'conversa' },
  ],
  nota: ['Quem é e o que quer', 'Dados da festa (data ou faixa de datas, convidados, aniversariante)', 'O que já foi conversado', 'Próximo passo', 'Em vaga: função, freela ou fixo, experiência, disponibilidade, bairro e se mandou currículo'],
  etiquetas: ['sofi', 'atendimento-humano'],
}
