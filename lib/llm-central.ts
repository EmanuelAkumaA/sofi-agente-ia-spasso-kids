// Ponte da Central IAs Kuma para o modelo desta IA (aba "Treinar atendendo": escolher casos, simular o lead e avaliar).
// Só a Central chama (cabeçalho x-kuma-central); usa a chave e o modelo da própria IA. Não grava nada.
export async function llmCentral(b: any, modelo: string): Promise<string> {
  const r = await fetch('https://api.openai.com/v1/responses', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: modelo,
      instructions: String(b.instrucoes || '').slice(0, 250_000),
      input: String(b.entrada || '').slice(0, 250_000),
      reasoning: { effort: 'low' },
      max_output_tokens: Math.min(12_000, Number(b.max) || 4000),
      ...(b.json ? { text: { format: { type: 'json_object' } } } : {}),
    }),
    signal: AbortSignal.timeout(110_000),
  })
  const j: any = await r.json()
  if (!r.ok) throw new Error(`OpenAI ${r.status}: ${JSON.stringify(j.error || j).slice(0, 200)}`)
  return String(j.output_text || (j.output || []).flatMap((o: any) => o.content || []).map((c: any) => c.text).filter(Boolean).join('\n')).trim()
}
