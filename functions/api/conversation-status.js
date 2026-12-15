import {
  appendConversationStatusEvent, errorResponse, getGupshupMode, getOrCreateConversation, getState, json,
  normalizePhone, readPayload, RequestError, saveState, notifyInboxSubscribers,
} from '../_lib/inbox.js'
import { getQueueNameForDepartment } from '../../src/utils/conversationQueue.js'

export async function onRequestPost({ request, env }) {
  try {
    const payload = await readPayload(request)
    const phone = normalizePhone(payload.destination ?? payload.phone)
    const status = typeof payload.status === 'string' ? payload.status.trim() : ''
    if (!phone) throw new RequestError(400, 'Informe um telefone válido.')
    if (!['Aguardando', 'Em atendimento', 'Resolvido'].includes(status)) {
      throw new RequestError(400, 'Status de conversa inválido.')
    }

    const state = await getState(env)
    const previousConversation = state.conversations.find((item) => normalizePhone(item.phone) === phone)
    const previousStatus = previousConversation?.status
    const previousOperator = previousConversation?.assignedOperator
    const conversation = getOrCreateConversation(state, phone, payload.name, 'agent')
    conversation.status = status
    if (typeof payload.queue === 'string' && payload.queue.trim()) {
      conversation.queue = payload.queue.trim()
    }
    if (typeof payload.departmentId === 'string' || typeof payload.departmentId === 'number') {
      conversation.departmentId = String(payload.departmentId)
    }
    if (typeof payload.departmentName === 'string' && payload.departmentName.trim()) {
      conversation.departmentName = payload.departmentName.trim()
    }
    if (status === 'Em atendimento') {
      if (conversation.queue === 'Chatbot') conversation.queue = getQueueNameForDepartment(conversation.departmentName)
      conversation.aiHandoff = false
    }
    conversation.assignedOperator = status === 'Em atendimento'
      ? (typeof payload.assignedOperator === 'string' && payload.assignedOperator.trim()
        ? payload.assignedOperator.trim()
        : 'Ana Carolina')
      : null
    conversation.requiresOperatorStart = status === 'Aguardando'
      ? conversation.requiresOperatorStart === true
      : false
    const eventOperator = status === 'Em atendimento'
      ? conversation.assignedOperator
      : payload.operatorName || previousOperator
    const messagePhone = normalizePhone(conversation.phone) || phone
    const messages = state.messagesByPhone[messagePhone] ||= []
    appendConversationStatusEvent(messages, previousStatus, status, eventOperator)
    await saveState(env, state)
    await notifyInboxSubscribers(env)
    return json({
      mode: getGupshupMode(env),
      contacts: state.contacts,
      conversations: state.conversations,
      messagesByPhone: state.messagesByPhone,
    })
  } catch (error) {
    return errorResponse(error)
  }
}
