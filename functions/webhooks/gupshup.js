import {
  addMessage, errorResponse, extractIncomingMessage, getGupshupMode, getOrCreateConversation,
  getState, json, normalizePhone, notifyInboxSubscribers, readPayload, saveState,
  sendToGupshup, storeIncomingMedia,
} from '../_lib/inbox.js'
import { generateGeminiLeadReply, isGeminiAutoReplyEnabled, isNewLead } from '../_lib/gemini.js'

export function onRequestGet() {
  return json({ status: 'ok', endpoint: 'gupshup-webhook' })
}

async function respondWithGemini(env, phone, incomingMessageId) {
  if (!isGeminiAutoReplyEnabled(env)) return

  const state = await getState(env)
  const normalizedPhone = normalizePhone(phone)
  const conversation = state.conversations.find((item) => normalizePhone(item.phone) === normalizedPhone)
  const history = state.messagesByPhone[normalizedPhone] || []
  const latestCustomerMessage = [...history].reverse().find((message) => message.from === 'customer')
  if (!conversation?.aiEnabled || conversation.aiHandoff || latestCustomerMessage?.id !== incomingMessageId) return
  if (history.some((message) => message.from === 'agent' && message.source !== 'gemini')) return

  const reply = await generateGeminiLeadReply(env, history)

  const currentState = await getState(env)
  const currentConversation = currentState.conversations.find((item) => normalizePhone(item.phone) === normalizedPhone)
  const currentHistory = currentState.messagesByPhone[normalizedPhone] || []
  const currentLatestCustomerMessage = [...currentHistory].reverse().find((message) => message.from === 'customer')
  if (!currentConversation?.aiEnabled || currentConversation.aiHandoff || currentLatestCustomerMessage?.id !== incomingMessageId) return
  if (currentHistory.some((message) => message.from === 'agent' && message.source !== 'gemini')) return

  const answer = reply.handoff
    ? 'Vou encaminhar sua dúvida para um atendente da equipe, tudo bem?'
    : reply.answer
  if (getGupshupMode(env) !== 'simulation') await sendToGupshup(env, phone, answer)

  const message = addMessage(currentState, phone, 'agent', answer)
  message.source = 'gemini'
  if (reply.handoff) currentConversation.aiHandoff = true
  await saveState(env, currentState)
  await notifyInboxSubscribers(env)
}

function logGeminiFailure(error) {
  console.error('Falha no atendimento por IA:', error.message)
}

export async function onRequestPost(context) {
  const { request, env } = context
  try {
    const event = await readPayload(request)
    const incoming = extractIncomingMessage(event)
    if (!incoming) return json({ received: true, ignored: true })
    const state = await getState(env)
    const key = incoming.providerId ? `${incoming.phone}:${incoming.providerId}` : null
    if (key && state.processedWebhookIds.includes(key)) return json({ received: true, duplicate: true })
    const newLead = isNewLead(state.contacts, incoming.phone)
    const conversation = getOrCreateConversation(state, incoming.phone, incoming.name, 'customer')
    if (newLead) conversation.aiEnabled = true
    const media = incoming.media
      ? await storeIncomingMedia(env, incoming, new URL(request.url).origin)
      : null
    const incomingMessage = addMessage(state, incoming.phone, 'customer', incoming.text, incoming.providerId, media)
    if (key) state.processedWebhookIds.push(key)
    await saveState(env, state)
    await notifyInboxSubscribers(env)
    if (conversation.aiEnabled && !incoming.media && isGeminiAutoReplyEnabled(env)) {
      const replyTask = respondWithGemini(env, incoming.phone, incomingMessage.id)
        .catch(logGeminiFailure)
      if (typeof context.waitUntil === 'function') context.waitUntil(replyTask)
      else await replyTask
    }
    return json({ received: true })
  } catch (error) {
    return errorResponse(error)
  }
}
