import {
  addMessage, errorResponse, extractIncomingMessage, getGupshupMode, getOrCreateConversation,
  getState, json, normalizePhone, notifyInboxSubscribers, readPayload, saveState,
  sendToGupshup, storeIncomingMedia,
} from '../_lib/inbox.js'
import { generateGroqLeadReply, isAiAutoReplyEnabled } from '../_lib/groq.js'

export function onRequestGet() {
  return json({ status: 'ok', endpoint: 'gupshup-webhook' })
}

async function respondWithAi(env, phone, incomingMessageId) {
  if (!isAiAutoReplyEnabled(env)) {
    console.info('AI auto-reply skipped', { reason: 'disabled' })
    return
  }

  const state = await getState(env)
  const normalizedPhone = normalizePhone(phone)
  const conversation = state.conversations.find((item) => normalizePhone(item.phone) === normalizedPhone)
  const history = state.messagesByPhone[normalizedPhone] || []
  const latestCustomerMessage = [...history].reverse().find((message) => message.from === 'customer')
  if (!conversation) {
    console.info('AI auto-reply skipped', { reason: 'conversation-not-found' })
    return
  }
  if (conversation.status !== 'Aguardando') {
    console.info('AI auto-reply skipped', { reason: 'operator-started', status: conversation.status })
    return
  }
  if (conversation.aiHandoff) {
    console.info('AI auto-reply skipped', { reason: 'handoff-to-operator' })
    return
  }
  if (latestCustomerMessage?.id !== incomingMessageId || history[history.length - 1]?.id !== incomingMessageId) {
    console.info('AI auto-reply skipped', { reason: 'message-no-longer-latest' })
    return
  }

  console.info('AI reply generation started', { provider: 'groq' })
  const reply = await generateGroqLeadReply(env, history)
  console.info('AI reply generated', { provider: 'groq', handoff: reply.handoff })

  const currentState = await getState(env)
  const currentConversation = currentState.conversations.find((item) => normalizePhone(item.phone) === normalizedPhone)
  const currentHistory = currentState.messagesByPhone[normalizedPhone] || []
  const currentLatestCustomerMessage = [...currentHistory].reverse().find((message) => message.from === 'customer')
  if (!currentConversation) {
    console.info('AI reply discarded', { reason: 'conversation-not-found' })
    return
  }
  if (currentConversation.status !== 'Aguardando' || currentConversation.aiHandoff) {
    console.info('AI reply discarded', { reason: currentConversation.aiHandoff ? 'handoff-to-operator' : 'operator-started' })
    return
  }
  if (currentLatestCustomerMessage?.id !== incomingMessageId
    || currentHistory[currentHistory.length - 1]?.id !== incomingMessageId) {
    console.info('AI reply discarded', { reason: 'message-no-longer-latest' })
    return
  }

  const answer = reply.handoff
    ? 'Vou encaminhar sua dúvida para um atendente da equipe, tudo bem?'
    : reply.answer
  const mode = getGupshupMode(env)
  if (mode !== 'simulation') {
    await sendToGupshup(env, phone, answer)
    console.info('Gupshup accepted AI reply', { mode })
  } else {
    console.info('AI reply recorded in simulation')
  }

  const message = addMessage(currentState, phone, 'agent', answer)
  message.source = 'ai'
  if (reply.handoff) currentConversation.aiHandoff = true
  await saveState(env, currentState)
  await notifyInboxSubscribers(env)
  console.info('AI reply saved to inbox')
}

function logAiFailure(error) {
  console.error('Falha no atendimento por IA:', error.message)
}

export async function onRequestPost(context) {
  const { request, env } = context
  try {
    const event = await readPayload(request)
    const incoming = extractIncomingMessage(event)
    if (!incoming) {
      console.info('Gupshup webhook ignored', { reason: 'no-customer-message' })
      return json({ received: true, ignored: true })
    }
    const state = await getState(env)
    const key = incoming.providerId ? `${incoming.phone}:${incoming.providerId}` : null
    if (key && state.processedWebhookIds.includes(key)) {
      console.info('Gupshup webhook ignored', { reason: 'duplicate' })
      return json({ received: true, duplicate: true })
    }
    const conversation = getOrCreateConversation(state, incoming.phone, incoming.name, 'customer')
    const media = incoming.media
      ? await storeIncomingMedia(env, incoming, new URL(request.url).origin)
      : null
    const incomingMessage = addMessage(state, incoming.phone, 'customer', incoming.text, incoming.providerId, media)
    if (key) state.processedWebhookIds.push(key)
    await saveState(env, state)
    await notifyInboxSubscribers(env)
    const autoReplyEnabled = isAiAutoReplyEnabled(env)
    console.info('Gupshup inbound stored', {
      status: conversation.status,
      mode: getGupshupMode(env),
      autoReplyEnabled,
      hasMedia: Boolean(incoming.media),
    })
    if (!autoReplyEnabled) {
      console.info('AI auto-reply skipped', { reason: 'disabled' })
    } else if (incoming.media) {
      console.info('AI auto-reply skipped', { reason: 'media-not-supported' })
    } else if (conversation.status !== 'Aguardando') {
      console.info('AI auto-reply skipped', { reason: 'operator-started', status: conversation.status })
    } else {
      console.info('AI auto-reply scheduled')
      const replyTask = respondWithAi(env, incoming.phone, incomingMessage.id)
        .catch(logAiFailure)
      if (typeof context.waitUntil === 'function') context.waitUntil(replyTask)
      else await replyTask
    }
    return json({ received: true })
  } catch (error) {
    console.error('Falha ao processar webhook Gupshup:', error.message)
    return errorResponse(error)
  }
}
