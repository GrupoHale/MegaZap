import {
  addMessage, errorResponse, extractIncomingMessage, getGupshupMode, getOrCreateConversation,
  getState, json, normalizePhone, notifyInboxSubscribers, readPayload, saveState,
  sendToGupshup, storeIncomingMedia,
} from '../_lib/inbox.js'
import { generateGeminiLeadReply, isGeminiAutoReplyEnabled } from '../_lib/gemini.js'

export function onRequestGet() {
  return json({ status: 'ok', endpoint: 'gupshup-webhook' })
}

async function respondWithGemini(env, phone, incomingMessageId) {
  if (!isGeminiAutoReplyEnabled(env)) {
    console.info('Gemini auto-reply skipped', { reason: 'disabled' })
    return
  }

  const state = await getState(env)
  const normalizedPhone = normalizePhone(phone)
  const conversation = state.conversations.find((item) => normalizePhone(item.phone) === normalizedPhone)
  const history = state.messagesByPhone[normalizedPhone] || []
  const latestCustomerMessage = [...history].reverse().find((message) => message.from === 'customer')
  if (!conversation) {
    console.info('Gemini auto-reply skipped', { reason: 'conversation-not-found' })
    return
  }
  if (conversation.status !== 'Aguardando') {
    console.info('Gemini auto-reply skipped', { reason: 'operator-started', status: conversation.status })
    return
  }
  if (conversation.aiHandoff) {
    console.info('Gemini auto-reply skipped', { reason: 'handoff-to-operator' })
    return
  }
  if (latestCustomerMessage?.id !== incomingMessageId || history[history.length - 1]?.id !== incomingMessageId) {
    console.info('Gemini auto-reply skipped', { reason: 'message-no-longer-latest' })
    return
  }

  console.info('Gemini reply generation started')
  const reply = await generateGeminiLeadReply(env, history)
  console.info('Gemini reply generated', { handoff: reply.handoff })

  const currentState = await getState(env)
  const currentConversation = currentState.conversations.find((item) => normalizePhone(item.phone) === normalizedPhone)
  const currentHistory = currentState.messagesByPhone[normalizedPhone] || []
  const currentLatestCustomerMessage = [...currentHistory].reverse().find((message) => message.from === 'customer')
  if (!currentConversation) {
    console.info('Gemini reply discarded', { reason: 'conversation-not-found' })
    return
  }
  if (currentConversation.status !== 'Aguardando' || currentConversation.aiHandoff) {
    console.info('Gemini reply discarded', { reason: currentConversation.aiHandoff ? 'handoff-to-operator' : 'operator-started' })
    return
  }
  if (currentLatestCustomerMessage?.id !== incomingMessageId
    || currentHistory[currentHistory.length - 1]?.id !== incomingMessageId) {
    console.info('Gemini reply discarded', { reason: 'message-no-longer-latest' })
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
    console.info('Gemini reply recorded in simulation')
  }

  const message = addMessage(currentState, phone, 'agent', answer)
  message.source = 'gemini'
  if (reply.handoff) currentConversation.aiHandoff = true
  await saveState(env, currentState)
  await notifyInboxSubscribers(env)
  console.info('Gemini reply saved to inbox')
}

function logGeminiFailure(error) {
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
    const autoReplyEnabled = isGeminiAutoReplyEnabled(env)
    console.info('Gupshup inbound stored', {
      status: conversation.status,
      mode: getGupshupMode(env),
      autoReplyEnabled,
      hasMedia: Boolean(incoming.media),
    })
    if (!autoReplyEnabled) {
      console.info('Gemini auto-reply skipped', { reason: 'disabled' })
    } else if (incoming.media) {
      console.info('Gemini auto-reply skipped', { reason: 'media-not-supported' })
    } else if (conversation.status !== 'Aguardando') {
      console.info('Gemini auto-reply skipped', { reason: 'operator-started', status: conversation.status })
    } else {
      console.info('Gemini auto-reply scheduled')
      const replyTask = respondWithGemini(env, incoming.phone, incomingMessage.id)
        .catch(logGeminiFailure)
      if (typeof context.waitUntil === 'function') context.waitUntil(replyTask)
      else await replyTask
    }
    return json({ received: true })
  } catch (error) {
    console.error('Falha ao processar webhook Gupshup:', error.message)
    return errorResponse(error)
  }
}
