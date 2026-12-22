import {
  addMessage, errorResponse, extractIncomingMessage, getGupshupMode, getOrCreateConversation,
  getState, getStoredAppData, json, normalizePhone, notifyInboxSubscribers, readPayload, saveState,
  sendToGupshup, storeIncomingMedia,
} from '../_lib/inbox.js'
import { generateGroqLeadReply, isAiAutoReplyEnabled } from '../_lib/groq.js'
import { formatEnvironmentMessage, getInboundEnvironmentMessage, normalizeEnvironmentSettings } from '../../src/utils/environmentSettings.js'
import { getQueueNameForDepartment } from '../../src/utils/conversationQueue.js'

export function onRequestGet() {
  return json({ status: 'ok', endpoint: 'gupshup-webhook' })
}

async function respondWithAi(env, phone, incomingMessageId, environmentSettings) {
  if (!isAiAutoReplyEnabled(env, environmentSettings)) {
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
  const reply = await generateGroqLeadReply(env, history, {
    knowledgeBase: environmentSettings.ai.knowledgeBase,
  })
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
  currentConversation.aiHandoff = reply.handoff
  currentConversation.queue = reply.handoff
    ? getQueueNameForDepartment(currentConversation.departmentName)
    : 'Chatbot'
  await saveState(env, currentState)
  await notifyInboxSubscribers(env)
  console.info('AI reply saved to inbox')
}

async function handleAiFailure(env, phone, incomingMessageId, error) {
  console.error('Falha no atendimento por IA:', error.message)
  try {
    const state = await getState(env)
    const normalizedPhone = normalizePhone(phone)
    const conversation = state.conversations.find((item) => normalizePhone(item.phone) === normalizedPhone)
    const history = state.messagesByPhone[normalizedPhone] || []
    if (conversation?.status !== 'Aguardando' || conversation.aiHandoff
      || history[history.length - 1]?.id !== incomingMessageId) return

    conversation.aiHandoff = true
    conversation.queue = getQueueNameForDepartment(conversation.departmentName)
    await saveState(env, state)
    await notifyInboxSubscribers(env)
    console.info('AI failure routed conversation to waiting queue')
  } catch (recoveryError) {
    console.error('Falha ao encaminhar conversa para a fila de espera:', recoveryError.message)
  }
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
    const savedSettings = env.DATABASE_URL || env.DB
      ? await getStoredAppData(env, 'environment-settings')
      : null
    const environmentSettings = normalizeEnvironmentSettings(savedSettings ? JSON.parse(savedSettings.value) : null)
    const autoReplyEnabled = isAiAutoReplyEnabled(env, environmentSettings)
    const conversation = getOrCreateConversation(state, incoming.phone, incoming.name, 'customer')
    if (incoming.referral && !conversation.referral) conversation.referral = incoming.referral
    const automaticMessage = autoReplyEnabled ? null : getInboundEnvironmentMessage(environmentSettings)
    if (automaticMessage) {
      automaticMessage.text = formatEnvironmentMessage(automaticMessage.text, {
        operatorName: conversation.assignedOperator?.trim() || 'um atendente da equipe',
        contactName: conversation.name || incoming.name,
      })
    }
    const media = incoming.media
      ? await storeIncomingMedia(env, incoming, new URL(request.url).origin)
      : null
    const incomingMessage = addMessage(state, incoming.phone, 'customer', incoming.text, incoming.providerId, media)
    const shouldRouteToAi = !automaticMessage && autoReplyEnabled && !incoming.media
      && conversation.status === 'Aguardando' && !conversation.aiHandoff
    if (shouldRouteToAi) conversation.queue = 'Chatbot'
    if (key) state.processedWebhookIds.push(key)
    await saveState(env, state)
    await notifyInboxSubscribers(env)
    console.info('Gupshup inbound stored', {
      status: conversation.status,
      mode: getGupshupMode(env),
      autoReplyEnabled,
      routedToAi: shouldRouteToAi,
      conversationQueue: conversation.queue,
      hasMedia: Boolean(incoming.media),
    })
    if (automaticMessage) {
      const mode = getGupshupMode(env)
      if (mode !== 'simulation') await sendToGupshup(env, incoming.phone, automaticMessage.text)
      const reply = addMessage(state, incoming.phone, 'agent', automaticMessage.text)
      reply.source = 'automation'
      await saveState(env, state)
      await notifyInboxSubscribers(env)
      console.info('Environment auto-reply sent', { type: automaticMessage.type, mode })
      return json({ received: true, automaticMessage: automaticMessage.type })
    }
    if (!autoReplyEnabled) {
      console.info('AI auto-reply skipped', { reason: 'disabled' })
    } else if (incoming.media) {
      console.info('AI auto-reply skipped', { reason: 'media-not-supported' })
    } else if (conversation.status !== 'Aguardando') {
      console.info('AI auto-reply skipped', { reason: 'operator-started', status: conversation.status })
    } else if (conversation.aiHandoff) {
      console.info('AI auto-reply skipped', { reason: 'handoff-to-operator' })
    } else {
      console.info('AI auto-reply scheduled')
      const replyTask = respondWithAi(env, incoming.phone, incomingMessage.id, environmentSettings)
        .catch((error) => handleAiFailure(env, incoming.phone, incomingMessage.id, error))
      if (typeof context.waitUntil === 'function') context.waitUntil(replyTask)
      else await replyTask
    }
    return json({ received: true })
  } catch (error) {
    console.error('Falha ao processar webhook Gupshup:', error.message)
    return errorResponse(error)
  }
}
