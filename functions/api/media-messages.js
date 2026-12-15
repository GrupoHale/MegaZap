import {
  addMessage, errorResponse, getGupshupMode, getOrCreateConversation, getState,
  ensureMediaFilename, json, notifyInboxSubscribers, normalizePhone, RequestError,
  saveState, sendMediaToGupshup, storeTemporaryMedia, validateMediaUpload,
} from '../_lib/inbox.js'

export async function onRequestPost({ request, env }) {
  try {
    const form = await request.formData()
    const phone = normalizePhone(form.get('destination'))
    const name = typeof form.get('name') === 'string' ? form.get('name').trim().slice(0, 100) : ''
    const caption = typeof form.get('caption') === 'string' ? form.get('caption').trim().slice(0, 1024) : ''
    const operatorName = typeof form.get('operatorName') === 'string' ? form.get('operatorName').trim().slice(0, 100) : ''
    const file = form.get('file')
    if (!phone) throw new RequestError(400, 'Informe um telefone válido.')
    if (!file || typeof file.arrayBuffer !== 'function') throw new RequestError(400, 'Selecione um arquivo para enviar.')

    const { type, mimeType } = validateMediaUpload(file, { outgoing: true })
    const fileName = ensureMediaFilename(file.name, mimeType)
    const data = await file.arrayBuffer()
    const mediaId = crypto.randomUUID()
    await storeTemporaryMedia(env, { id: mediaId, data, mimeType, fileName })

    const origin = new URL(request.url).origin
    const url = `${origin}/api/media/${mediaId}`
    const media = { type, url, fileName, mimeType, caption, size: data.byteLength }
    const mode = getGupshupMode(env)
    if (mode === 'sandbox' || mode === 'production') await sendMediaToGupshup(env, phone, media, url)

    const state = await getState(env)
    getOrCreateConversation(state, phone, name, 'agent')
    const text = caption || (type === 'image' ? '[Imagem enviada]' : type === 'audio' ? '[Áudio enviado]' : fileName)
    const message = addMessage(state, phone, 'agent', text, null, media, operatorName)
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
