import {
  addMessage, errorResponse, getGupshupMode, getOrCreateConversation, getState,
  json, notifyInboxSubscribers, normalizePhone, RequestError, sanitizeMediaFilename,
  saveState, sendMediaToGupshup, storeMedia, validateMediaUpload,
} from '../_lib/inbox.js'

export async function onRequestPost({ request, env }) {
  let mediaId
  try {
    const form = await request.formData()
    const phone = normalizePhone(form.get('destination'))
    const name = typeof form.get('name') === 'string' ? form.get('name').trim().slice(0, 100) : ''
    const caption = typeof form.get('caption') === 'string' ? form.get('caption').trim().slice(0, 1024) : ''
    const file = form.get('file')
    if (!phone) throw new RequestError(400, 'Informe um telefone válido.')
    if (!file || typeof file.arrayBuffer !== 'function') throw new RequestError(400, 'Selecione um arquivo para enviar.')

    const { type, mimeType } = validateMediaUpload(file)
    const fileName = sanitizeMediaFilename(file.name)
    const data = await file.arrayBuffer()
    mediaId = crypto.randomUUID()
    await storeMedia(env, { id: mediaId, data, mimeType, fileName })

    const origin = new URL(request.url).origin
    const url = `${origin}/api/media/${mediaId}`
    const media = { type, url, fileName, mimeType, caption, size: data.byteLength }
    const mode = getGupshupMode(env)
    if (mode === 'sandbox' || mode === 'production') {
      try {
        await sendMediaToGupshup(env, phone, media, url)
      } catch (error) {
        await env.MEGAZAP_MEDIA.delete(mediaId)
        mediaId = null
        throw error
      }
    }

    const state = await getState(env)
    getOrCreateConversation(state, phone, name, 'agent')
    const text = caption || (type === 'image' ? '[Imagem enviada]' : type === 'audio' ? '[Áudio enviado]' : fileName)
    const message = addMessage(state, phone, 'agent', text, null, media)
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
    if (mediaId && env.MEGAZAP_MEDIA) await env.MEGAZAP_MEDIA.delete(mediaId)
    return errorResponse(error)
  }
}
