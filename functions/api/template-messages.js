import {
  addMessage, appendConversationStatusEvent, errorResponse, getGupshupMode, getOrCreateConversation, getState,
  json, notifyInboxSubscribers,
  normalizePhone, readPayload, RequestError, saveState, sendTemplateToGupshup, toWhatsAppDestination,
} from '../_lib/inbox.js'
import { getQueueNameForDepartment } from '../../src/utils/conversationQueue.js'

export async function onRequestPost({ request, env }) {
  try {
    const payload = await readPayload(request)
    const phone = normalizePhone(payload.destination)
    const destination = toWhatsAppDestination(phone)
    const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
    const templateId = typeof payload.templateId === 'string' ? payload.templateId.trim() : ''
    const params = payload.params ?? []
    const previewText = typeof payload.previewText === 'string' ? payload.previewText.trim() : ''
    const postbackTexts = payload.postbackTexts ?? []

    if (!phone || !templateId || templateId.length > 200) {
      throw new RequestError(400, 'Informe um telefone válido e o ID do template aprovado na Gupshup.')
    }
    if (!previewText) throw new RequestError(400, 'O conteúdo do template não foi carregado. Atualize os templates da Gupshup e tente novamente.')
    if (!Array.isArray(params) || params.length > 20 || params.some((value) => typeof value !== 'string' || value.length > 1024)) {
      throw new RequestError(400, 'Os parâmetros do template devem ser uma lista de até 20 textos.')
    }
    if (!Array.isArray(postbackTexts) || postbackTexts.length > 10 || postbackTexts.some((item) => (
      !item || !Number.isInteger(item.index) || typeof item.text !== 'string' || item.text.length > 256
    ))) {
      throw new RequestError(400, 'Os postbacks do template são inválidos.')
    }

    const mode = getGupshupMode(env)
    if (!['sandbox', 'production'].includes(mode)) {
      throw new RequestError(503, 'Configure GUPSHUP_API_KEY, GUPSHUP_SOURCE e GUPSHUP_APP_NAME para enviar templates.')
    }

    await sendTemplateToGupshup(env, destination, templateId, params, postbackTexts)

    const state = await getState(env)
    const previousConversation = state.conversations.find((item) => normalizePhone(item.phone) === phone)
    const previousStatus = previousConversation?.status
    const conversation = getOrCreateConversation(state, destination, name, 'agent')
    conversation.status = 'Em atendimento'
    if (conversation.queue === 'Chatbot') conversation.queue = getQueueNameForDepartment(conversation.departmentName)
    conversation.aiHandoff = false
    const operatorName = typeof payload.operatorName === 'string' && payload.operatorName.trim()
      ? payload.operatorName.trim().slice(0, 100)
      : conversation.assignedOperator || null
    conversation.assignedOperator = conversation.assignedOperator || operatorName
    conversation.requiresOperatorStart = false
    conversation.online = true
    const messagePhone = normalizePhone(conversation.phone) || phone
    const messages = state.messagesByPhone[messagePhone] ||= []
    appendConversationStatusEvent(messages, previousStatus, conversation.status, conversation.assignedOperator)
    const message = addMessage(state, destination, 'agent', previewText, null, null, operatorName)
    await saveState(env, state)
    await notifyInboxSubscribers(env)

    return json({
      mode,
      contacts: state.contacts,
      conversations: state.conversations,
      messagesByPhone: state.messagesByPhone,
      message,
      delivery: mode,
    }, 201)
  } catch (error) {
    return errorResponse(error)
  }
}
