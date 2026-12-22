import { normalizePhone, samePhone, toWhatsAppDestination } from '../../src/utils/phone.js'
import { DEFAULT_HUMAN_DEPARTMENT } from '../../src/utils/conversationQueue.js'
import { getDB } from './db.js'

const STORE_KEY = 'inbox-state'
const DEFAULT_GUPSHUP_APP_ID = 'bf00ce26-a6aa-4b5a-96d3-7c70be307dba'

export { normalizePhone, toWhatsAppDestination }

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
  console.error('Falha interna na API:', error)
  if (error?.code === '42P01' || error?.code === '42703' || /relation ["']?megazap\.(?:app_data|users|user_sessions|environments|announcements)["']? does not exist/i.test(error?.message || '')) {
    return json({
      error: 'O PostgreSQL ainda não tem o esquema da aplicação. Execute npm run db:migrate:postgres e publique novamente.',
    }, 503)
  }
  if (error?.code === '42501') {
    return json({ error: 'O usuário de banco configurado no Worker não tem permissão para alterar o schema MegaZap. Confira as permissões do DATABASE_URL.' }, 503)
  }
  if (/DATABASE_URL is not configured/i.test(error?.message || '')) {
    return json({
      error: 'DATABASE_URL não está configurada neste Worker. Cadastre-a como secret no Cloudflare e publique novamente.',
    }, 503)
  }
  if (/fetch failed|ECONNREFUSED|ETIMEDOUT|ENOTFOUND|connection (?:refused|failed)/i.test(error?.message || '')) {
    return json({
      error: 'O PostgreSQL configurado está inacessível. Confirme DATABASE_URL e a disponibilidade do banco.',
    }, 503)
  }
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

export function getGupshupMode(env) {
  if (env.DATABASE_TENANT_ID) {
    const hasTenantCredentials = ['GUPSHUP_API_KEY', 'GUPSHUP_SOURCE', 'GUPSHUP_APP_NAME']
      .every((key) => typeof env[key] === 'string' && env[key].trim())
    return hasTenantCredentials ? 'production' : 'simulation'
  }
  const configuredMode = String(env.GUPSHUP_MODE || '').trim().toLowerCase()
  if (['simulation', 'sandbox', 'production'].includes(configuredMode)) return configuredMode
  const hasProductionCredentials = ['GUPSHUP_API_KEY', 'GUPSHUP_SOURCE', 'GUPSHUP_APP_NAME']
    .every((key) => typeof env[key] === 'string' && env[key].trim())
  return hasProductionCredentials ? 'production' : 'simulation'
}

export async function getStoredAppData(env, key) {
  const db = getDB(env)
  if (env.DATABASE_URL) {
    if (!env.DATABASE_TENANT_ID) throw new Error('DATABASE_TENANT_ID is required to read tenant data.')
    return db.prepare('SELECT value FROM app_data WHERE key = ? AND tenant_id = ?')
      .bind(key, env.DATABASE_TENANT_ID).first()
  }
  return db.prepare('SELECT value FROM app_data WHERE key = ?').bind(key).first()
}

function getInboxStateStub(env) {
  const namespace = env.DATABASE_TENANT_ID || 'unassigned'
  const id = env.MEGAZAP_STATE.idFromName(`megazap-inbox:${namespace}`)
  return env.MEGAZAP_STATE.get(id)
}

function deduplicatePhoneRecords(records, preferActive = false) {
  const merged = []
  let changed = false
  for (const record of records) {
    const index = merged.findIndex((item) => samePhone(item.phone, record.phone))
    if (index === -1) {
      merged.push(record)
      continue
    }

    changed = true
    const existing = merged[index]
    const active = preferActive
      ? [existing, record].find((item) => item.status === 'Em atendimento')
      : null
    merged[index] = {
      ...existing,
      ...record,
      id: existing.id,
      phone: existing.phone || record.phone,
      ...(active ? {
        status: active.status,
        assignedOperator: active.assignedOperator,
        requiresOperatorStart: active.requiresOperatorStart,
      } : {}),
    }
  }
  return { records: changed ? merged : records, changed }
}

function deduplicateStatePhones(state) {
  const conversations = deduplicatePhoneRecords(state.conversations, true)
  const contacts = deduplicatePhoneRecords(state.contacts)
  if (conversations.changed) state.conversations = conversations.records
  if (contacts.changed) state.contacts = contacts.records
  return conversations.changed || contacts.changed
}

export async function getState(env) {
  if (env.DATABASE_URL || env.DB) {
    const db = getDB(env)
    const stored = await getStoredAppData(env, STORE_KEY)
    if (stored) {
      const state = JSON.parse(stored.value)
      if (deduplicateStatePhones(state)) await saveState(env, state)
      return state
    }

    const workspaceRecord = await getStoredAppData(env, 'workspace')
    const initialState = createEmptyState()
    if (workspaceRecord) {
      const workspace = JSON.parse(workspaceRecord.value)
      const workspaceContacts = workspace.data?.contacts
      if (Array.isArray(workspaceContacts)) {
        const contactsByPhone = new Map(initialState.contacts.map((contact) => [
          normalizePhone(contact.phone) || String(contact.id),
          contact,
        ]))
        for (const contact of workspaceContacts) {
          const key = normalizePhone(contact.phone) || String(contact.id)
          contactsByPhone.set(key, { ...contactsByPhone.get(key), ...contact })
        }
        initialState.contacts = [...contactsByPhone.values()]
      }
    }
    deduplicateStatePhones(initialState)
    await saveState(env, initialState)
    return initialState
  }

  return getLegacyState(env)
}

async function getLegacyState(env) {
  if (env.MEGAZAP_STATE) {
    const stub = getInboxStateStub(env)
    const response = await stub.fetch('https://inbox/state')
    const state = await response.json()
    if (state) {
      if (deduplicateStatePhones(state)) await saveState(env, state)
      return state
    }

    // Move the existing test inbox from KV the first time the Durable Object is used.
    const previousState = env.MEGAZAP_STORE
      ? await env.MEGAZAP_STORE.get(STORE_KEY, 'json')
      : null
    const initialState = previousState || createEmptyState()
    deduplicateStatePhones(initialState)
    await stub.fetch('https://inbox/state', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(initialState),
    })
    return initialState
  }

  if (!env.MEGAZAP_STORE) return null
  const state = await env.MEGAZAP_STORE.get(STORE_KEY, 'json') || createEmptyState()
  if (deduplicateStatePhones(state)) await env.MEGAZAP_STORE.put(STORE_KEY, JSON.stringify(state))
  return state
}

export async function saveState(env, state) {
  if (env.DATABASE_URL || env.DB) {
    await getDB(env).prepare(`
      INSERT INTO app_data (key, value, updated_at) VALUES (?, ?, ?)
      ON CONFLICT(tenant_id, key) WHERE tenant_id IS NOT NULL
      DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
    `).bind(STORE_KEY, JSON.stringify(state), Date.now()).run()
    return
  }

  if (env.MEGAZAP_STATE) {
    const stub = getInboxStateStub(env)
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
  try {
    await getInboxStateStub(env).fetch('https://inbox/notify', { method: 'POST' })
  } catch {
    // A falha de notificaÃ§Ã£o nÃ£o deve causar reenvio do webhook pelo provedor.
  }
}

const mediaLimits = {
  image: 5 * 1024 * 1024,
  audio: 16 * 1024 * 1024,
  file: 100 * 1024 * 1024,
}

const allowedMediaTypes = new Set([
  'image/jpeg',
  'image/png',
  'audio/aac',
  'audio/amr',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'audio/wav',
  'audio/x-wav',
  'audio/3gpp',
  'application/pdf',
])

const gupshupMediaTypes = new Set([
  'image/jpeg',
  'image/png',
  'audio/aac',
  'audio/amr',
  'audio/mp4',
  'audio/mpeg',
  'audio/ogg',
  'application/pdf',
])

export function validateMediaUpload(file, { outgoing = false } = {}) {
  const mimeType = String(file?.type || '').split(';')[0].trim().toLowerCase()
  const type = mimeType.startsWith('image/')
    ? 'image'
    : mimeType.startsWith('audio/')
      ? 'audio'
      : mimeType === 'application/pdf' ? 'file' : null
  if (!type || !allowedMediaTypes.has(mimeType) || (outgoing && !gupshupMediaTypes.has(mimeType))) {
    throw new RequestError(415, 'Formato não suportado. Envie uma imagem JPEG/PNG, áudio OGG/Opus, MP3, AMR, MP4/AAC ou documento PDF.')
  }
  if (!file.size || file.size > mediaLimits[type]) {
    const maximum = Math.floor(mediaLimits[type] / (1024 * 1024))
    throw new RequestError(413, `O arquivo deve ter no máximo ${maximum} MB.`)
  }
  return { type, mimeType }
}

export function sanitizeMediaFilename(value) {
  const filename = String(value || 'arquivo')
    .replace(/[\\/\u0000-\u001f\u007f"]/g, '_')
    .trim()
    .slice(0, 180)
  return filename || 'arquivo'
}

export function ensureMediaFilename(value, mimeType) {
  const extensions = {
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'audio/aac': 'aac',
    'audio/amr': 'amr',
    'audio/mp4': 'm4a',
    'audio/mpeg': 'mp3',
    'audio/ogg': 'ogg',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/3gpp': '3gp',
    'application/pdf': 'pdf',
  }
  const normalizedMimeType = String(mimeType || '').toLowerCase()
  const extension = extensions[normalizedMimeType]
  if (!extension) return sanitizeMediaFilename(value)

  const defaultName = normalizedMimeType.startsWith('audio/') ? 'audio'
    : normalizedMimeType.startsWith('image/') ? 'imagem' : 'documento'
  const filename = sanitizeMediaFilename(value || defaultName)
  if (filename.toLowerCase().endsWith(`.${extension}`)) return filename
  const nameWithoutExtension = filename.replace(/\.[^.]*$/, '') || defaultName
  return `${nameWithoutExtension}.${extension}`
}

function isAllowedIncomingMediaUrl(value, env) {
  let url
  try {
    url = new URL(value)
  } catch {
    return false
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false
  const configuredHosts = String(env.GUPSHUP_MEDIA_HOSTS || '')
    .split(',')
    .map((host) => host.trim().toLowerCase())
    .filter(Boolean)
  const allowedHosts = [...configuredHosts, 'gupshup.io', 'whatsapp.net', 'fbcdn.net']
  return allowedHosts.some((host) => url.hostname.toLowerCase() === host || url.hostname.toLowerCase().endsWith(`.${host}`))
}

export async function storeTemporaryMedia(env, { id, data, mimeType, fileName }) {
  if (!env.MEGAZAP_STATE) {
    throw new RequestError(503, 'Configure o Durable Object MEGAZAP_STATE para hospedar mídias temporárias.')
  }
  const stub = getInboxStateStub(env)
  const response = await stub.fetch(`https://inbox/media/${id}`, {
    method: 'PUT',
    headers: {
      'Content-Type': mimeType,
      'X-Media-Filename': sanitizeMediaFilename(fileName),
    },
    body: data,
  })
  if (!response.ok) throw new RequestError(502, 'Não foi possível hospedar a mídia temporariamente.')
}

export async function storeIncomingMedia(env, incoming, origin) {
  if (!incoming.media?.sourceUrl) return null
  if (!isAllowedIncomingMediaUrl(incoming.media.sourceUrl, env)) {
    throw new RequestError(400, 'A origem da mídia recebida não está autorizada. Configure GUPSHUP_MEDIA_HOSTS para esse domínio.')
  }

  let response
  try {
    response = await fetch(incoming.media.sourceUrl, { signal: AbortSignal.timeout(15000) })
  } catch {
    throw new RequestError(502, 'Não foi possível baixar a mídia recebida do WhatsApp.')
  }
  if (!response.ok) throw new RequestError(502, `O download da mídia recebida falhou (HTTP ${response.status}).`)

  const contentType = String(incoming.media.mimeType || response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  const fallbackMimeType = incoming.media.type === 'image' ? 'image/jpeg'
    : incoming.media.type === 'audio' ? 'audio/ogg' : 'application/pdf'
  const effectiveMimeType = allowedMediaTypes.has(contentType) ? contentType : fallbackMimeType
  const contentLength = Number(response.headers.get('content-length')) || 0
  if (contentLength > mediaLimits[incoming.media.type]) throw new RequestError(413, 'A mídia recebida excede o limite permitido.')
  const data = await response.arrayBuffer()
  const { type, mimeType } = validateMediaUpload({ type: effectiveMimeType, size: data.byteLength })
  if (type !== incoming.media.type) throw new RequestError(415, 'O tipo da mídia recebida não corresponde ao arquivo.')
  const fileName = ensureMediaFilename(incoming.media.fileName, mimeType)
  const id = crypto.randomUUID()
  await storeTemporaryMedia(env, { id, data, mimeType, fileName })
  return {
    type,
    url: `${origin}/api/media/${id}`,
    fileName,
    mimeType,
    caption: incoming.media.caption || '',
    size: data.byteLength,
  }
}

export async function sendMediaToGupshup(env, phone, media, url) {
  let message
  if (media.type === 'image') {
    message = { type: 'image', originalUrl: url, previewUrl: url }
    if (media.caption) message.caption = media.caption
  } else if (media.type === 'audio') {
    message = { type: 'audio', url }
  } else {
    message = { type: 'file', url, filename: media.fileName }
  }
  const form = new URLSearchParams({
    channel: 'whatsapp',
    source: env.GUPSHUP_SOURCE,
    destination: toWhatsAppDestination(phone),
    message: JSON.stringify(message),
    'src.name': env.GUPSHUP_APP_NAME,
  })
  return postGupshupForm(env, 'msg', form)
}

function createEmptyState() {
  return { contacts: [], conversations: [], messagesByPhone: {}, processedWebhookIds: [] }
}

function initials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0].toUpperCase()).join('')
}

export function addMessage(state, phone, direction, text, providerId = null, media = null, operatorName = null, source = null) {
  const now = new Date()
  const savedOperatorName = typeof operatorName === 'string' ? operatorName.trim().slice(0, 100) : ''
  const message = {
    id: providerId || crypto.randomUUID(),
    from: direction,
    text,
    ...(media ? { media } : {}),
    ...(savedOperatorName ? { operatorName: savedOperatorName } : {}),
    ...(source === 'automation' ? { source } : {}),
    timestamp: now.getTime(),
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

export function appendConversationStatusEvent(messages, previousStatus, nextStatus, operatorName) {
  const action = nextStatus === 'Em atendimento' && previousStatus !== 'Em atendimento'
    ? 'started'
    : nextStatus === 'Resolvido' && previousStatus === 'Em atendimento'
      ? 'ended'
      : null
  if (!action) return null

  const operator = typeof operatorName === 'string' && operatorName.trim()
    ? operatorName.trim().slice(0, 100)
    : 'Um operador'
  const now = new Date()
  const message = {
    id: `event-${crypto.randomUUID()}`,
    from: 'system',
    type: 'conversation_event',
    action,
    operator,
    text: `${operator} ${action === 'started' ? 'iniciou' : 'encerrou'} o atendimento`,
    timestamp: now.getTime(),
    date: now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }),
    time: now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }),
  }
  messages.push(message)
  return message
}

export function getOrCreateConversation(state, phone, name, direction) {
  const contactName = String(name || '').trim().slice(0, 100) || `+${phone}`
  const matchingConversations = state.conversations.filter((item) => samePhone(item.phone, phone))
  let conversation = matchingConversations.find((item) => item.status === 'Em atendimento')
    || matchingConversations.find((item) => item.status === 'Aguardando')
    || matchingConversations[0]
  if (conversation) {
    if (matchingConversations.length > 1) {
      state.conversations = state.conversations.filter((item) => (
        !samePhone(item.phone, phone) || item === conversation
      ))
    }
    const matchingContacts = state.contacts.filter((item) => samePhone(item.phone, phone))
    const contact = matchingContacts.find((item) => item.id === conversation.id) || matchingContacts[0]
    if (contactName !== `+${phone}`) {
      conversation.name = contactName
      conversation.initials = initials(contactName)
      if (contact) Object.assign(contact, { name: contactName, initials: conversation.initials })
    }
    if (matchingContacts.length > 1) {
      state.contacts = state.contacts.filter((item) => (
        !samePhone(item.phone, phone) || item === contact
      ))
    }
    if (direction === 'customer' && conversation.status === 'Resolvido') {
      conversation.status = 'Aguardando'
      conversation.assignedOperator = null
      conversation.requiresOperatorStart = true
      conversation.aiHandoff = false
    }
    if (direction === 'customer') {
      conversation.queue = DEFAULT_HUMAN_DEPARTMENT.queueName
      conversation.departmentId = DEFAULT_HUMAN_DEPARTMENT.id
      conversation.departmentName = DEFAULT_HUMAN_DEPARTMENT.name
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
    queue: direction === 'customer' ? DEFAULT_HUMAN_DEPARTMENT.queueName : 'Vendas',
    departmentId: direction === 'customer' ? DEFAULT_HUMAN_DEPARTMENT.id : null,
    departmentName: direction === 'customer' ? DEFAULT_HUMAN_DEPARTMENT.name : '',
    status: direction === 'customer' ? 'Aguardando' : 'Em atendimento',
    online: true, assignedOperator: direction === 'customer' ? null : 'Ana Carolina',
    requiresOperatorStart: false,
  }
  state.contacts.push(contact)
  state.conversations.push(conversation)
  state.messagesByPhone[phone] ||= []
  return conversation
}

function extractReferral(referral) {
  if (!referral || typeof referral !== 'object' || Array.isArray(referral)) return null

  const getSafeUrl = (value) => {
    if (typeof value !== 'string' || !value.trim()) return ''
    try {
      const url = new URL(value.trim().slice(0, 2048))
      return url.protocol === 'https:' ? url.href : ''
    } catch {
      return ''
    }
  }
  const getText = (key, maxLength) => (
    typeof referral[key] === 'string' ? referral[key].trim().slice(0, maxLength) : ''
  )
  const result = {
    headline: getText('headline', 300),
    body: getText('body', 2000),
    sourceType: getText('source_type', 40),
    sourceId: getText('source_id', 200),
    sourceUrl: getSafeUrl(referral.source_url),
    imageUrl: getSafeUrl(referral.image_url || referral.thumbnail_url),
  }
  return Object.values(result).some(Boolean) ? result : null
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
        url: message.image?.url || message.audio?.url || message.document?.url,
        fileName: message.document?.filename,
        mimeType: message.image?.mime_type || message.audio?.mime_type || message.document?.mime_type,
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
  const type = getIncomingMessageType(payload, messagePayload)
  const mediaType = ['image', 'audio'].includes(type) ? type : ['file', 'document', 'pdf'].includes(type) ? 'file' : null
  const mediaSource = messagePayload.url || messagePayload.fileUrl || payload.url
    || payload.fileurl?.url || payload.fileurl
  const mediaCaption = messagePayload.caption || payload.caption || ''
  const fileName = messagePayload.fileName || messagePayload.filename || payload.fileName || payload.filename
  const mimeType = messagePayload.mimeType || messagePayload.mime_type || payload.mimeType || payload.mime_type
  const text = typeof rawText === 'string' && rawText.trim()
    ? rawText.trim()
    : mediaType ? `[${mediaType === 'file' ? 'Documento' : mediaType === 'image' ? 'Imagem' : 'Áudio'} recebido]`
      : type && type !== 'text' ? `[Mensagem de ${type} recebida]` : ''
  if (!phone || !text) {
    throw new RequestError(400, 'O webhook de mensagem precisa conter o telefone de origem e o conteúdo da mensagem.')
  }
  return {
    phone,
    name: sender.name || payload.name || '',
    text,
    providerId: payload.id || payload.messageId || event.id || null,
    referral: extractReferral(payload.referral),
    media: mediaType && mediaSource
      ? { type: mediaType, sourceUrl: String(mediaSource), fileName, mimeType, caption: mediaCaption }
      : null,
  }
}

export function getIncomingMessageType(payload, messagePayload = {}) {
  const knownTypes = new Set(['audio', 'document', 'file', 'image', 'pdf', 'text', 'video'])
  const candidates = [messagePayload.type, payload.type]
    .map((value) => String(value || '').toLowerCase())
    .filter(Boolean)
  return candidates.find((candidate) => knownTypes.has(candidate)) || candidates[0] || ''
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
    channel: 'whatsapp', source: env.GUPSHUP_SOURCE, destination: toWhatsAppDestination(phone),
    message: JSON.stringify({ type: 'text', text, previewUrl: true }), 'src.name': env.GUPSHUP_APP_NAME,
  })
  return postGupshupForm(env, 'msg', form)
}

export async function sendTemplateToGupshup(env, phone, templateId, params, postbackTexts = []) {
  const form = new URLSearchParams({
    channel: 'whatsapp',
    source: env.GUPSHUP_SOURCE,
    destination: toWhatsAppDestination(phone),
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
  const appId = env.GUPSHUP_APP_ID?.trim()
    || (env.DATABASE_TENANT_ID ? '' : DEFAULT_GUPSHUP_APP_ID)
  if (!appId) throw new RequestError(503, 'Configure o GUPSHUP_APP_ID deste ambiente.')
  let response
  try {
    response = await fetch(`https://api.gupshup.io/wa/app/${encodeURIComponent(appId)}/template`, {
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
  const providerError = !response.ok || String(result?.status || '').toLowerCase() === 'error'
  if (providerError) {
    const detail = String(result?.message || result?.error || responseBody || '').trim().slice(0, 400)
    throw new RequestError(
      response.status >= 400 ? response.status : 502,
      `A Gupshup rejeitou a consulta${detail ? `: ${detail}` : '.'}`,
    )
  }
  if (!result) throw new RequestError(502, 'A Gupshup retornou uma resposta inválida ao consultar templates.')

  const rawTemplates = Array.isArray(result)
    ? result
    : result?.templates
      || result?.data?.templates
      || (Array.isArray(result?.data) ? result.data : null)
  if (!Array.isArray(rawTemplates)) throw new RequestError(502, 'A Gupshup retornou uma lista de templates inválida.')
  return rawTemplates.map(normalizeGupshupTemplate)
}
