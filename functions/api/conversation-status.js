import {
  errorResponse, getGupshupMode, getOrCreateConversation, getState, json,
  normalizePhone, readPayload, RequestError, saveState, notifyInboxSubscribers,
} from '../_lib/inbox.js'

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
    const conversation = getOrCreateConversation(state, phone, payload.name, 'agent')
    conversation.status = status
    conversation.assignedOperator = status === 'Em atendimento'
      ? (typeof payload.assignedOperator === 'string' && payload.assignedOperator.trim()
        ? payload.assignedOperator.trim()
        : 'Ana Carolina')
      : null
    conversation.requiresOperatorStart = status === 'Aguardando'
      ? conversation.requiresOperatorStart === true
      : false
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
