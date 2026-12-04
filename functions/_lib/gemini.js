import {
  addMessage,
  getGupshupMode,
  sendToGupshup,
} from './inbox.js'

const systemPrompt = `Voce e o assistente virtual da MegaZap no WhatsApp.
Responda somente em portugues brasileiro.
Sobre a MegaZap:
- Plataforma de atendimento pelo WhatsApp com caixa de entrada compartilhada.
- CRM para contatos, empresas e oportunidades.
- Agenda para serviços e equipe técnica.
- Rotina para tarefas e próximos contatos.
- Templates aprovados, filas, setores e transferência entre operadores.
- Tem suporte a atendimento humano.

Objetivo:
1. Tire dúvidas sobre o produto e os serviços de forma clara e objetiva.
2. Não invente preços, promoções, prazos ou integrações não confirmados.
3. Quando o cliente demonstrar interesse real em contratar, comprar ou solicitar proposta, encaminhe para o Comercial.
4. Não considere interesse apenas dúvidas ou pedidos de horário.

Retorne somente JSON valido no formato:
{"reply":"texto da resposta","interested":true}`

export async function respondWithGemini({ env, state, phone, customerText }) {
  const apiKey = env.GEMINI_API_KEY?.trim()
  if (!apiKey) return null

  const conversation = state.conversations.find((item) => item.phone === `+${phone}`)
  if (!conversation || conversation.status === 'Em atendimento' || conversation.aiEnabled === false) return null
  if (conversation.aiHandoff) return null

  const model = env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite'
  const history = (state.messagesByPhone[phone] || []).slice(-12).map((message) => (
    `${message.from === 'customer' ? 'Cliente' : 'Assistente'}: ${message.text}`
  ))
  const input = [
    systemPrompt,
    '',
    'Historico recente:',
    ...history,
  ].join('\n')

  let response
  try {
    response = await fetch(
      'https://generativelanguage.googleapis.com/v1beta/interactions',
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          model,
          input,
        }),
      },
    )
  } catch {
    throw new Error('Não foi possível conectar à API Gemini.')
  }

  const body = await response.text()
  if (!response.ok) throw new Error(`A API Gemini rejeitou a solicitação (HTTP ${response.status}).`)

  let result
  try {
    result = JSON.parse(body)
  } catch {
    throw new Error('A API Gemini retornou uma resposta inválida.')
  }

  const rawReply = (
    result.text
    || result.output_text
    || result.outputs?.filter((output) => typeof output.text === 'string').map((output) => output.text).join('\n')
    || ''
  ).trim()
  if (!rawReply) throw new Error('A API Gemini não gerou uma resposta.')

  let aiResult
  try {
    aiResult = JSON.parse(rawReply)
  } catch {
    aiResult = { reply: rawReply, interested: false }
  }

  const reply = typeof aiResult.reply === 'string' ? aiResult.reply.trim().slice(0, 4096) : rawReply.slice(0, 4096)
  if (!reply) throw new Error('A API Gemini não gerou uma resposta.')

  if (aiResult.interested === true) {
    conversation.aiHandoff = true
    conversation.queue = 'Vendas'
    conversation.departmentId = '1'
    conversation.departmentName = 'Comercial'
    conversation.status = 'Aguardando'
    conversation.assignedOperator = null
  }

  const mode = getGupshupMode(env)
  if (mode === 'sandbox' || mode === 'production') {
    await sendToGupshup(env, phone, reply)
  }
  addMessage(state, phone, 'agent', reply)
  return { reply, interested: aiResult.interested === true }
}
