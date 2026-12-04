import {
  errorResponse, getState, json, normalizePhone, notifyInboxSubscribers, readPayload, saveState,
} from '../_lib/inbox.js'

export async function onRequestPost({ request, env }) {
  try {
    const payload = await readPayload(request)
    const phone = normalizePhone(payload.destination ?? payload.phone)
    if (!phone || typeof payload.enabled !== 'boolean') {
      return json({ error: 'Informe o telefone e o status da IA.' }, 400)
    }

    const state = await getState(env)
    const conversation = state.conversations.find((item) => item.phone === `+${phone}`)
    if (!conversation) return json({ error: 'Conversa não encontrada.' }, 404)

    conversation.aiEnabled = payload.enabled
    if (payload.enabled) conversation.aiHandoff = false
    await saveState(env, state)
    await notifyInboxSubscribers(env)
    return json({
      mode: env.GEMINI_API_KEY ? 'configured' : 'missing-key',
      conversations: state.conversations,
    })
  } catch (error) {
    return errorResponse(error)
  }
}
