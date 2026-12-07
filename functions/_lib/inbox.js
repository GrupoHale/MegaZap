const STORE_KEY = 'inbox-state'

export function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  })
}

export function errorResponse(error) {
  if (error instanceof RequestError) return json({ error: error.message }, error.status)
  return json({ error: 'Erro interno no servidor de teste.' }, 500)
}

export class RequestError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export async function readPayload(request) {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) {
    throw new RequestError(415, 'O conteúdo deve usar application/json.')
  }
  const text = await request.text()
  if (text.length > 1024 * 1024) throw new RequestError(413, 'O corpo da requisição excede o limite permitido.')
  let payload
  try {
    payload = JSON.parse(text)
  } catch {
    throw new RequestError(400, 'O corpo da requisição contém JSON inválido.')
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new RequestError(400, 'O corpo da requisição deve ser um objeto JSON.')
  }
  return payload
}

export function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15 ? digits : null
}

function phoneMatchKey(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.startsWith('55') && (digits.length === 12 || digits.length === 13)
    ? digits.slice(2)
    : digits
}

function samePhone(first, second) {
  const firstKey = phoneMatchKey(first)
  return Boolean(firstKey) && firstKey === phoneMatchKey(second)
}

export function getGupshupMode(env) {
  const configuredMode = String(env.GUPSHUP_MODE || '').trim().toLowerCase()
  if (configuredMode === 'sandbox' || configuredMode === 'production') return configuredMode
  const hasProductionCredentials = ['GUPSHUP_API_KEY', 'GUPSHUP_SOURCE', 'GUPSHUP_APP_NAME']
    .every((key) => typeof env[key] === 'string' && env[key].trim())
  return hasProductionCredentials ? 'production' : 'simulation'
}

export async function getState(env) {
  if (env.MEGAZAP_STATE) {
    const id = env.MEGAZAP_STATE.idFromName('megazap-inbox')
    const stub = env.MEGAZAP_STATE.get(id)
    const response = await stub.fetch('https://inbox/state')
    const state = await response.json()
    if (state) return state

    // Move the existing test inbox from KV the first time the Durable Object is used.
    const previousState = env.MEGAZAP_STORE
      ? await env.MEGAZAP_STORE.get(STORE_KEY, 'json')
      : null
    const initialState = previousState || createEmptyState()
    await stub.fetch('https://inbox/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(initialState),
    })
    return initialState
  }

  const state = await env.MEGAZAP_STORE.get(STORE_KEY, 'json')
  return state || createEmptyState()
}

export async function saveState(env, state) {
  if (env.MEGAZAP_STATE) {
    const id = env.MEGAZAP_STATE.idFromName('megazap-inbox')
    const stub = env.MEGAZAP_STATE.get(id)
    const response = await stub.fetch('https://inbox/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(state),
    })
    if (!response.ok) throw new Error('Não foi possível salvar o estado da caixa de entrada.')
    return
  }

  await env.MEGAZAP_STORE.put(STORE_KEY, JSON.stringify(state))
}

export async function notifyInboxSubscribers(env) {
  if (!env.MEGAZAP_STATE) return
  const id = env.MEGAZAP_STATE.idFromName('megazap-inbox')
  try {
    await env.MEGAZAP_STATE.get(id).fetch('https://inbox/notify', { method: 'POST' })
  } catch {
    // A falha de notificaÃ§Ã£o nÃ£o deve causar reenvio do webhook pelo provedor.
  }
}

function createEmptyState() {
  return { contacts: [], conversations: [], messagesByPhone: {}, processedWebhookIds: [] }
}

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
}

export function addMessage(state, phone, direction, text, providerId = null) {
  const now = new Date()
  const message = {
    id: providerId || crypto.randomUUID(),
    from: direction,
    text,
    date: now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }),
    time: now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }),
  }
  const conversation = state.conversations.find((item) => samePhone(item.phone, phone))
  const messagePhone = normalizePhone(conversation?.phone) || phone
  state.messagesByPhone[messagePhone] ||= []
  state.messagesByPhone[messagePhone].push(message)
  conversation.preview = text
  conversation.time = message.time
  conversation.online = true
  if (direction === 'customer') conversation.unread += 1
  return message
}

export function getOrCreateConversation(state, phone, name, direction) {
  const contactName = String(name || '').trim().slice(0, 100) || `+${phone}`
  let conversation = state.conversations.find((item) => samePhone(item.phone, phone))
  if (conversation) {
    if (contactName !== `+${phone}`) {
      conversation.name = contactName
      conversation.initials = initials(contactName)
      const contact = state.contacts.find((item) => samePhone(item.phone, conversation.phone))
      if (contact) Object.assign(contact, { name: contactName, initials: conversation.initials })
    }
    if (direction === 'customer' && conversation.status === 'Resolvido') {
      conversation.status = 'Aguardando'
      conversation.assignedOperator = null
      conversation.requiresOperatorStart = true
    }
    if (direction === 'customer') {
      conversation.queue = 'Suporte'
      conversation.departmentId = '2'
      conversation.departmentName = 'Suporte'
    }
    return conversation
  }

  const contact = {
    id: `gupshup-${phone}`, name: contactName, phone: `+${phone}`, email: '',
    company: 'Pessoa física', initials: initials(contactName) || 'WA', color: 'blue',
  }
  conversation = {
    id: `gupshup-${phone}`, phone: `+${phone}`, name: contactName,
    initials: contact.initials, color: 'blue', preview: '', time: '', unread: 0,
    queue: direction === 'customer' ? 'Suporte' : 'Vendas',
    departmentId: direction === 'customer' ? '2' : null,
    departmentName: direction === 'customer' ? 'Suporte' : '',
    status: direction === 'customer' ? 'Aguardando' : 'Em atendimento',
    online: true, assignedOperator: direction === 'customer' ? null : 'Ana Carolina',
    requiresOperatorStart: false,
  }
  state.contacts.push(contact)
  state.conversations.push(conversation)
  state.messagesByPhone[phone] ||= []
  return conversation
}

export function extractIncomingMessage(event) {
  const metaValue = event.entry?.[0]?.changes?.[0]?.value
  if (metaValue) {
    const message = metaValue.messages?.[0]
    // Meta v3 sends status updates and a set-callback event without a customer message.
    // Acknowledge those events without trying to create a conversation.
    if (!message) return null
    const contact = metaValue.contacts?.[0]
    event = {
      type: 'message',
      id: message.id,
      source: message.from,
      sender: { name: contact?.profile?.name },
      payload: {
        type: message.type,
        text: message.text?.body,
        caption: message.image?.caption || message.video?.caption || message.document?.caption,
      },
    }
  }
  const eventType = String(event.type || event.event || '').toLowerCase()
  if (eventType && !['message', 'incoming-message', 'message-received'].includes(eventType)) return null
  const eventPayload = event.payload && typeof event.payload === 'object' ? event.payload : {}
  const eventData = event.data && typeof event.data === 'object' ? event.data : {}
  const payload = Object.keys(eventPayload).length
    ? eventPayload
    : eventData.payload && typeof eventData.payload === 'object' ? eventData.payload : eventData
  const messagePayload = payload.payload && typeof payload.payload === 'object' ? payload.payload : {}
  const sender = payload.sender && typeof payload.sender === 'object' ? payload.sender : {}
  const phone = normalizePhone(payload.source || sender.phone || payload.from || event.source || event.from)
  const rawText = messagePayload.text || messagePayload.caption || payload.text || payload.message?.text
  const type = String(payload.type || messagePayload.type || '').toLowerCase()
  const text = typeof rawText === 'string' && rawText.trim()
    ? rawText.trim()
    : type && type !== 'text' ? `[Mensagem de ${type} recebida]` : ''
  if (!phone || !text) {
    throw new RequestError(400, 'O webhook de mensagem precisa conter o telefone de origem e o conteúdo da mensagem.')
  }
  return { phone, name: sender.name || payload.name || '', text, providerId: payload.id || payload.messageId || event.id || null }
}

async function postGupshupForm(env, path, form) {
  const required = ['GUPSHUP_API_KEY', 'GUPSHUP_SOURCE', 'GUPSHUP_APP_NAME']
  const missing = required.filter((key) => !env[key]?.trim())
  if (missing.length) throw new RequestError(503, `Configure as variáveis: ${missing.join(', ')}.`)
  let response
  try {
    response = await fetch(`https://api.gupshup.io/wa/api/v1/${path}`, {
      method: 'POST',
      headers: { 'Cache-Control': 'no-cache', 'Content-Type': 'application/x-www-form-urlencoded', apikey: env.GUPSHUP_API_KEY },
      body: form,
    })
  } catch {
    throw new RequestError(502, 'Não foi possível conectar à API da Gupshup.')
  }
  const responseBody = await response.text()
  let result
  try { result = JSON.parse(responseBody) } catch { result = null }
  const providerError = !response.ok
    || String(result?.status || '').toLowerCase() === 'error'
    || (!result && /^\s*(error|invalid|unauthorized|authentication failed)\b/i.test(responseBody))
  if (providerError) {
    const detail = String(result?.message || result?.error || responseBody || '').trim().slice(0, 400)
    throw new RequestError(502, `A Gupshup rejeitou a mensagem (HTTP ${response.status})${detail ? `: ${detail}` : '.'}`)
  }
  return result
}

export async function sendToGupshup(env, phone, text) {
  const form = new URLSearchParams({
    channel: 'whatsapp', source: env.GUPSHUP_SOURCE, destination: phone,
    message: JSON.stringify({ type: 'text', text, previewUrl: true }), 'src.name': env.GUPSHUP_APP_NAME,
  })
  return postGupshupForm(env, 'msg', form)
}

export async function sendTemplateToGupshup(env, phone, templateId, params, postbackTexts = []) {
  const form = new URLSearchParams({
    channel: 'whatsapp',
    source: env.GUPSHUP_SOURCE,
    destination: phone,
    'src.name': env.GUPSHUP_APP_NAME,
    template: JSON.stringify({ id: templateId, params }),
  })
  if (postbackTexts.length) form.set('postbackTexts', JSON.stringify(postbackTexts))
  return postGupshupForm(env, 'template/msg', form)
}

function normalizeGupshupTemplate(template, index) {
  const components = Array.isArray(template.components) ? template.components : []
  const bodyComponent = components.find((component) => String(component.type || '').toUpperCase() === 'BODY')
  const message = bodyComponent?.text
    || template.text
    || template.message
    || template.body
    || template.content
    || template.data
    || ''
  const rawStatus = String(template.status || template.templateStatus || '').toUpperCase()
  const rawLanguage = String(template.languageCode || template.language || '').replace('_', '-')
  const name = template.elementName || template.templateName || template.name || `Template ${index + 1}`
  const gupshupId = template.id || template.templateId || template.elementName || name

  return {
    id: gupshupId || `gupshup-template-${index + 1}`,
    name,
    gupshupId,
    category: String(template.category || 'UTILITY').toUpperCase(),
    language: rawLanguage.toLowerCase() === 'pt-br'
      ? 'Português (BR)'
      : rawLanguage || 'Português (BR)',
    status: ['APPROVED', 'APROVADO'].includes(rawStatus) ? 'Aprovado' : 'Rascunho',
    message,
  }
}

export async function fetchGupshupTemplates(env) {
  if (!env.GUPSHUP_API_KEY?.trim()) {
    throw new RequestError(503, 'Configure GUPSHUP_API_KEY para consultar os templates da Gupshup.')
  }
  let response
  try {
    response = await fetch('https://api.gupshup.io/wa/app/bf00ce26-a6aa-4b5a-96d3-7c70be307dba/template', {
      method: 'GET',
      headers: {
        apikey: env.GUPSHUP_API_KEY,
        accept: 'application/json',
      },
    })
  } catch {
    throw new RequestError(502, 'Não foi possível consultar os templates na Gupshup.')
  }

  const responseBody = await response.text()
  let result
  try { result = JSON.parse(responseBody) } catch { result = null }
  if (!response.ok) {
    const detail = String(result?.message || result?.error || responseBody || '').trim().slice(0, 400)
    throw new RequestError(response.status, `A Gupshup rejeitou a consulta${detail ? `: ${detail}` : '.'}`)
  }

  const rawTemplates = Array.isArray(result)
    ? result
    : result?.templates
      || result?.data?.templates
      || result?.data
      || []
  if (!Array.isArray(rawTemplates)) throw new RequestError(502, 'A Gupshup retornou uma lista de templates inválida.')
  return rawTemplates.map(normalizeGupshupTemplate)
}
