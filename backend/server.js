import { createServer } from 'node:http'
import { createHash, randomUUID } from 'node:crypto'
import { existsSync } from 'node:fs'
import { Buffer } from 'node:buffer'
import process from 'node:process'
import {
  appendConversationStatusEvent, ensureMediaFilename, getIncomingMessageType, validateMediaUpload,
} from '../functions/_lib/inbox.js'
import { generateGroqLeadReply, isAiAutoReplyEnabled } from '../functions/_lib/groq.js'
import { normalizePhone, samePhone, toWhatsAppDestination } from '../src/utils/phone.js'
import { DEFAULT_HUMAN_DEPARTMENT, getQueueNameForDepartment } from '../src/utils/conversationQueue.js'

if (existsSync('.env')) process.loadEnvFile('.env')

const port = Number(process.env.PORT || 3001)
const host = process.env.HOST || '127.0.0.1'
const maxBodySize = 1024 * 1024
const mediaTtlMs = 60 * 60 * 1000
const defaultGupshupAppId = 'bf00ce26-a6aa-4b5a-96d3-7c70be307dba'
const gupshupMode = process.env.GUPSHUP_MODE || 'simulation'
const contacts = new Map()
const conversations = new Map()
const messagesByPhone = new Map()
const processedWebhookIds = new Set()
const inboxSubscribers = new Set()
const mediaFiles = new Map()
let messageSequence = 0

const mediaCleanupInterval = setInterval(() => {
  const now = Date.now()
  for (const [mediaId, media] of mediaFiles) {
    if (media.expiresAt <= now) mediaFiles.delete(mediaId)
  }
}, 60_000)
mediaCleanupInterval.unref()

if (!['simulation', 'sandbox', 'production'].includes(gupshupMode)) {
  throw new Error('GUPSHUP_MODE must be "simulation", "sandbox" or "production".')
}

class RequestError extends Error {
  constructor(statusCode, message) {
    super(message)
    this.statusCode = statusCode
  }
}

function sendJson(response, statusCode, data) {
  response.writeHead(statusCode, { 'Content-Type': 'application/json; charset=utf-8' })
  response.end(JSON.stringify(data))
}

async function readJsonBody(request) {
  const chunks = []
  let size = 0

  for await (const chunk of request) {
    size += chunk.length
    if (size > maxBodySize) throw new RequestError(413, 'O corpo da requisição excede o limite permitido.')
    chunks.push(chunk)
  }

  let payload
  try {
    payload = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, 'O corpo da requisição contém JSON inválido.')
  }

  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new RequestError(400, 'O corpo da requisição deve ser um objeto JSON.')
  }

  return payload
}

function requireJsonContentType(request) {
  const contentType = request.headers['content-type']?.split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json') {
    throw new RequestError(415, 'O conteúdo deve usar application/json.')
  }
}

function initialsFor(name) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join('')
}

function getLocalDateTime() {
  const now = new Date()
  const date = [
    now.getFullYear(),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('-')

  return {
    date,
    time: now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }),
  }
}

function getOrCreateConversation(phone, name, direction) {
  const matchingEntries = Array.from(conversations.entries()).filter(([, item]) => samePhone(item.phone, phone))
  const preferredEntry = matchingEntries.find(([, item]) => item.status === 'Em atendimento')
    || matchingEntries.find(([, item]) => item.status === 'Aguardando')
    || matchingEntries[0]
  const conversationKey = preferredEntry?.[0] || phone
  const existing = preferredEntry?.[1]
  const contactName = String(name || '').trim().slice(0, 100) || `+${phone}`

  if (existing) {
    if (matchingEntries.length > 1) {
      const mergedMessages = [...(messagesByPhone.get(conversationKey) || [])]
      const messageIds = new Set(mergedMessages.map((message) => message.id))
      for (const [duplicateKey] of matchingEntries) {
        if (duplicateKey === conversationKey) continue
        const duplicateContact = contacts.get(duplicateKey)
        if (!contacts.has(conversationKey) && duplicateContact) contacts.set(conversationKey, duplicateContact)
        for (const message of messagesByPhone.get(duplicateKey) || []) {
          if (!messageIds.has(message.id)) {
            mergedMessages.push(message)
            messageIds.add(message.id)
          }
        }
        conversations.delete(duplicateKey)
        contacts.delete(duplicateKey)
        messagesByPhone.delete(duplicateKey)
      }
      messagesByPhone.set(conversationKey, mergedMessages)
    }

    if (contactName !== `+${phone}`) {
      existing.name = contactName
      existing.initials = initialsFor(contactName)
      const contact = contacts.get(conversationKey)
      if (contact) {
        contact.name = contactName
        contact.initials = existing.initials
      }
    }

    if (direction === 'customer' && existing.status === 'Resolvido') {
      existing.status = 'Aguardando'
      existing.assignedOperator = null
      existing.requiresOperatorStart = true
      existing.aiHandoff = false
    }

    if (direction === 'customer') {
      existing.queue = DEFAULT_HUMAN_DEPARTMENT.queueName
      existing.departmentId = DEFAULT_HUMAN_DEPARTMENT.id
      existing.departmentName = DEFAULT_HUMAN_DEPARTMENT.name
    }

    return existing
  }

  const contact = {
    id: `gupshup-${phone}`,
    name: contactName,
    phone: `+${phone}`,
    email: '',
    company: 'Pessoa física',
    initials: initialsFor(contactName) || 'WA',
    color: 'blue',
  }
  const conversation = {
    id: `gupshup-${phone}`,
    phone: `+${phone}`,
    name: contact.name,
    initials: contact.initials,
    color: contact.color,
    preview: '',
    time: '',
    unread: 0,
    queue: direction === 'customer' ? DEFAULT_HUMAN_DEPARTMENT.queueName : 'Vendas',
    departmentId: direction === 'customer' ? DEFAULT_HUMAN_DEPARTMENT.id : null,
    departmentName: direction === 'customer' ? DEFAULT_HUMAN_DEPARTMENT.name : '',
    status: direction === 'customer' ? 'Aguardando' : 'Em atendimento',
    online: true,
    assignedOperator: direction === 'customer' ? null : 'Ana Carolina',
    requiresOperatorStart: false,
  }

  contacts.set(phone, contact)
  conversations.set(phone, conversation)
  messagesByPhone.set(phone, [])
  return conversation
}

function addMessage(phone, direction, text, providerId = null, media = null, operatorName = null, source = null) {
  const { date, time } = getLocalDateTime()
  const savedOperatorName = typeof operatorName === 'string' ? operatorName.trim().slice(0, 100) : ''
  const message = {
    id: providerId || `local-${++messageSequence}`,
    from: direction,
    text,
    ...(media ? { media } : {}),
    ...(savedOperatorName ? { operatorName: savedOperatorName } : {}),
    ...(source === 'automation' ? { source } : {}),
    timestamp: Date.now(),
    date,
    time,
  }
  const conversationKey = Array.from(conversations.keys()).find((key) => samePhone(key, phone)) || phone
  const messages = messagesByPhone.get(conversationKey) || []

  messages.push(message)
  messagesByPhone.set(conversationKey, messages)

  const conversation = conversations.get(conversationKey)
  conversation.preview = text
  conversation.time = time
  conversation.online = true
  if (direction === 'customer') conversation.unread += 1

  return message
}

function extractIncomingMessage(event) {
  const eventType = String(event.type || event.event || '').toLowerCase()
  if (eventType && !['message', 'incoming-message', 'message-received'].includes(eventType)) {
    return null
  }

  const eventPayload = event.payload && typeof event.payload === 'object' ? event.payload : {}
  const eventData = event.data && typeof event.data === 'object' ? event.data : {}
  const payload = Object.keys(eventPayload).length
    ? eventPayload
    : eventData.payload && typeof eventData.payload === 'object'
      ? eventData.payload
      : eventData
  const messagePayload = payload.payload && typeof payload.payload === 'object' ? payload.payload : {}
  const sender = payload.sender && typeof payload.sender === 'object' ? payload.sender : {}
  const rawPhone = payload.source || sender.phone || payload.from || event.source || event.from
  const phone = normalizePhone(rawPhone)
  const rawText = messagePayload.text
    || messagePayload.caption
    || payload.text
    || payload.message?.text
  const messageType = getIncomingMessageType(payload, messagePayload)
  const mediaType = ['image', 'audio'].includes(messageType) ? messageType
    : ['document', 'file', 'pdf'].includes(messageType) ? 'file' : null
  const mediaUrl = messagePayload.url || messagePayload.fileUrl || payload.url
    || payload.fileurl?.url || payload.fileurl
  const media = mediaType && mediaUrl ? {
    type: mediaType,
    sourceUrl: String(mediaUrl),
    fileName: messagePayload.fileName || messagePayload.filename || payload.fileName || payload.filename,
    mimeType: messagePayload.mimeType || messagePayload.mime_type || payload.mimeType || payload.mime_type,
    caption: messagePayload.caption || payload.caption || '',
  } : null
  const text = typeof rawText === 'string' && rawText.trim()
    ? rawText.trim()
    : mediaType
      ? `[${mediaType === 'file' ? 'Documento' : mediaType === 'image' ? 'Imagem' : 'Áudio'} recebido]`
      : messageType && messageType !== 'text'
        ? `[Mensagem de ${messageType} recebida]`
      : ''

  if (!phone || !text) {
    throw new RequestError(400, 'O webhook de mensagem precisa conter o telefone de origem e o conteúdo da mensagem.')
  }

  return {
    phone,
    name: sender.name || payload.name || '',
    text,
    providerId: payload.id || payload.messageId || event.id || null,
    media,
  }
}

function getInboxSnapshot() {
  return {
    mode: gupshupMode,
    contacts: Array.from(contacts.values()),
    conversations: Array.from(conversations.values()),
    messagesByPhone: Object.fromEntries(messagesByPhone.entries()),
  }
}

function websocketTextFrame(text) {
  const payload = Buffer.from(text)
  if (payload.length < 126) return Buffer.concat([Buffer.from([0x81, payload.length]), payload])
  const header = Buffer.alloc(4)
  header[0] = 0x81
  header[1] = 126
  header.writeUInt16BE(payload.length, 2)
  return Buffer.concat([header, payload])
}

function publishInboxUpdate() {
  const frame = websocketTextFrame(JSON.stringify({ type: 'inbox:update' }))
  for (const socket of inboxSubscribers) {
    if (socket.destroyed || !socket.writable) {
      inboxSubscribers.delete(socket)
      continue
    }
    socket.write(frame)
  }
}

async function respondWithAi(phone, incomingMessageId) {
  if (!isAiAutoReplyEnabled(process.env)) return

  const conversationKey = Array.from(conversations.keys()).find((key) => samePhone(key, phone)) || phone
  const conversation = conversations.get(conversationKey)
  const history = messagesByPhone.get(conversationKey) || []
  const latestCustomerMessage = [...history].reverse().find((message) => message.from === 'customer')
  if (conversation?.status !== 'Aguardando' || conversation.aiHandoff) return
  if (latestCustomerMessage?.id !== incomingMessageId || history[history.length - 1]?.id !== incomingMessageId) return

  const reply = await generateGroqLeadReply(process.env, history)
  const currentHistory = messagesByPhone.get(conversationKey) || []
  const currentLatestCustomerMessage = [...currentHistory].reverse().find((message) => message.from === 'customer')
  if (conversation.status !== 'Aguardando' || conversation.aiHandoff) return
  if (currentLatestCustomerMessage?.id !== incomingMessageId
    || currentHistory[currentHistory.length - 1]?.id !== incomingMessageId) return

  const answer = reply.handoff
    ? 'Vou encaminhar sua dúvida para um atendente da equipe, tudo bem?'
    : reply.answer
  if (gupshupMode !== 'simulation') await sendToGupshup(phone, answer)

  const message = addMessage(phone, 'agent', answer)
  message.source = 'ai'
  conversation.aiHandoff = reply.handoff
  conversation.queue = reply.handoff
    ? getQueueNameForDepartment(conversation.departmentName)
    : 'Chatbot'
  publishInboxUpdate()
}

async function sendToGupshup(phone, text) {
  const requiredVariables = ['GUPSHUP_API_KEY', 'GUPSHUP_SOURCE', 'GUPSHUP_APP_NAME']
  const missing = requiredVariables.filter((name) => !process.env[name]?.trim())
  if (missing.length) {
    throw new RequestError(503, `Configure no .env: ${missing.join(', ')}.`)
  }

  const form = new URLSearchParams({
    channel: 'whatsapp',
    source: process.env.GUPSHUP_SOURCE,
    destination: toWhatsAppDestination(phone),
    message: JSON.stringify({ type: 'text', text, previewUrl: true }),
    'src.name': process.env.GUPSHUP_APP_NAME,
  })

  let response
  try {
    response = await fetch('https://api.gupshup.io/wa/api/v1/msg', {
      method: 'POST',
      headers: {
        'Cache-Control': 'no-cache',
        'Content-Type': 'application/x-www-form-urlencoded',
        apikey: process.env.GUPSHUP_API_KEY,
      },
      body: form,
    })
  } catch {
    throw new RequestError(502, 'Não foi possível conectar à API da Gupshup.')
  }

  const responseBody = await response.text()
  let result
  try {
    result = JSON.parse(responseBody)
  } catch {
    result = null
  }

  const providerError = !response.ok
    || String(result?.status || '').toLowerCase() === 'error'
    || (!result && /^\s*(error|invalid|unauthorized|authentication failed)\b/i.test(responseBody))
  if (providerError) {
    const detail = String(result?.message || result?.error || responseBody || '').trim().slice(0, 400)
    throw new RequestError(502, `A Gupshup rejeitou a mensagem (HTTP ${response.status})${detail ? `: ${detail}` : '.'}`)
  }
}

async function saveLocalMedia(id, data, mimeType, fileName) {
  mediaFiles.set(id, {
    data,
    mimeType,
    fileName,
    expiresAt: Date.now() + mediaTtlMs,
  })
}

function validateLocalMedia(file, options) {
  try {
    return validateMediaUpload(file, options)
  } catch (error) {
    if (error.status) throw new RequestError(error.status, error.message)
    throw error
  }
}

function getAllowedMediaHost(url) {
  const configuredHosts = String(process.env.GUPSHUP_MEDIA_HOSTS || '')
    .split(',')
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean)
  const allowedHosts = [...configuredHosts, 'gupshup.io', 'whatsapp.net', 'fbcdn.net']
  return allowedHosts.some((allowed) => url.hostname.toLowerCase() === allowed || url.hostname.toLowerCase().endsWith(`.${allowed}`))
}

async function downloadIncomingMedia(incoming) {
  if (!incoming.media?.sourceUrl) return null
  let url
  try {
    url = new URL(incoming.media.sourceUrl)
  } catch {
    throw new RequestError(400, 'A URL da mídia recebida é inválida.')
  }
  if (url.protocol !== 'https:' || !getAllowedMediaHost(url)) {
    throw new RequestError(400, 'A origem da mídia recebida não está autorizada. Configure GUPSHUP_MEDIA_HOSTS para esse domínio.')
  }

  let response
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(15000) })
  } catch {
    throw new RequestError(502, 'Não foi possível baixar a mídia recebida do WhatsApp.')
  }
  if (!response.ok) throw new RequestError(502, `O download da mídia recebida falhou (HTTP ${response.status}).`)
  const fallbackMimeType = incoming.media.type === 'image' ? 'image/jpeg'
    : incoming.media.type === 'audio' ? 'audio/ogg' : 'application/pdf'
  const responseMimeType = String(incoming.media.mimeType || response.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
  const mimeType = validateLocalMedia({
    type: ['image/jpeg', 'image/png', 'audio/aac', 'audio/amr', 'audio/mp4', 'audio/mpeg', 'audio/ogg', 'audio/wav', 'audio/x-wav', 'audio/3gpp', 'application/pdf'].includes(responseMimeType)
      ? responseMimeType
      : fallbackMimeType,
    size: Number(response.headers.get('content-length')) || 1,
  }).mimeType
  const data = Buffer.from(await response.arrayBuffer())
  const validated = validateLocalMedia({ type: mimeType, size: data.length })
  if (validated.type !== incoming.media.type) throw new RequestError(415, 'O tipo da mídia recebida não corresponde ao arquivo.')
  const id = randomUUID()
  const fileName = ensureMediaFilename(incoming.media.fileName, mimeType)
  await saveLocalMedia(id, data, mimeType, fileName)
  return { type: validated.type, url: `/api/media/${id}`, fileName, mimeType, caption: incoming.media.caption || '', size: data.length }
}

async function sendMediaToGupshup(phone, media, publicUrl) {
  const requiredVariables = ['GUPSHUP_API_KEY', 'GUPSHUP_SOURCE', 'GUPSHUP_APP_NAME']
  const missing = requiredVariables.filter((name) => !process.env[name]?.trim())
  if (missing.length) throw new RequestError(503, `Configure no .env: ${missing.join(', ')}.`)

  let providerMessage
  if (media.type === 'image') {
    providerMessage = { type: 'image', originalUrl: publicUrl, previewUrl: publicUrl }
    if (media.caption) providerMessage.caption = media.caption
  } else if (media.type === 'audio') {
    providerMessage = { type: 'audio', url: publicUrl }
  } else {
    providerMessage = { type: 'file', url: publicUrl, filename: media.fileName }
  }
  const form = new URLSearchParams({
    channel: 'whatsapp',
    source: process.env.GUPSHUP_SOURCE,
    destination: toWhatsAppDestination(phone),
    message: JSON.stringify(providerMessage),
    'src.name': process.env.GUPSHUP_APP_NAME,
  })

  let response
  try {
    response = await fetch('https://api.gupshup.io/wa/api/v1/msg', {
      method: 'POST',
      headers: {
        'Cache-Control': 'no-cache',
        'Content-Type': 'application/x-www-form-urlencoded',
        apikey: process.env.GUPSHUP_API_KEY,
      },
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
    throw new RequestError(502, `A Gupshup rejeitou a mídia (HTTP ${response.status})${detail ? `: ${detail}` : '.'}`)
  }
}

async function sendTemplateToGupshup(phone, templateId, params, postbackTexts = []) {
  const requiredVariables = ['GUPSHUP_API_KEY', 'GUPSHUP_SOURCE', 'GUPSHUP_APP_NAME']
  const missing = requiredVariables.filter((name) => !process.env[name]?.trim())
  if (missing.length) throw new RequestError(503, `Configure no .env: ${missing.join(', ')}.`)

  const form = new URLSearchParams({
    channel: 'whatsapp',
    source: process.env.GUPSHUP_SOURCE,
    destination: toWhatsAppDestination(phone),
    'src.name': process.env.GUPSHUP_APP_NAME,
    template: JSON.stringify({ id: templateId, params }),
  })
  if (postbackTexts.length) form.set('postbackTexts', JSON.stringify(postbackTexts))

  let response
  try {
    response = await fetch('https://api.gupshup.io/wa/api/v1/template/msg', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        apikey: process.env.GUPSHUP_API_KEY,
      },
      body: form,
    })
  } catch {
    throw new RequestError(502, 'NÃ£o foi possÃ­vel conectar Ã  API da Gupshup.')
  }

  const responseBody = await response.text()
  let result
  try { result = JSON.parse(responseBody) } catch { result = null }
  const providerError = !response.ok
    || String(result?.status || '').toLowerCase() === 'error'
    || (!result && /^\s*(error|invalid|unauthorized|authentication failed)\b/i.test(responseBody))
  if (providerError) {
    const detail = String(result?.message || result?.error || responseBody || '').trim().slice(0, 400)
    throw new RequestError(502, `A Gupshup rejeitou o template (HTTP ${response.status})${detail ? `: ${detail}` : '.'}`)
  }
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

async function fetchGupshupTemplates() {
  if (!process.env.GUPSHUP_API_KEY?.trim()) {
    throw new RequestError(503, 'Configure GUPSHUP_API_KEY para consultar os templates da Gupshup.')
  }
  const appId = process.env.GUPSHUP_APP_ID?.trim() || defaultGupshupAppId

  let response
  try {
    response = await fetch(`https://api.gupshup.io/wa/app/${encodeURIComponent(appId)}/template`, {
      method: 'GET',
      headers: {
        apikey: process.env.GUPSHUP_API_KEY,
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

async function handleWebhook(request, response) {
  requireJsonContentType(request)
  const event = await readJsonBody(request)
  const incoming = extractIncomingMessage(event)

  if (!incoming) {
    sendJson(response, 200, { received: true, ignored: true })
    return
  }

  const deduplicationKey = incoming.providerId ? `${incoming.phone}:${incoming.providerId}` : null
  if (deduplicationKey && processedWebhookIds.has(deduplicationKey)) {
    sendJson(response, 200, { received: true, duplicate: true })
    return
  }

  const conversation = getOrCreateConversation(incoming.phone, incoming.name, 'customer')
  const media = await downloadIncomingMedia(incoming)
  const incomingMessage = addMessage(incoming.phone, 'customer', incoming.text, incoming.providerId, media)
  const shouldRouteToAi = conversation.status === 'Aguardando'
    && !incoming.media && !conversation.aiHandoff && isAiAutoReplyEnabled(process.env)
  if (shouldRouteToAi) {
    conversation.queue = 'Chatbot'
    publishInboxUpdate()
  }
  try {
    if (shouldRouteToAi) {
      await respondWithAi(incoming.phone, incomingMessage.id)
    }
  } catch (error) {
    console.error('Falha no atendimento por IA:', error.message)
    const conversationKey = Array.from(conversations.keys()).find((key) => samePhone(key, incoming.phone)) || incoming.phone
    const history = messagesByPhone.get(conversationKey) || []
    if (conversation.status === 'Aguardando' && history.at(-1)?.id === incomingMessage.id) {
      conversation.aiHandoff = true
      conversation.queue = getQueueNameForDepartment(conversation.departmentName)
      publishInboxUpdate()
    }
  }
  if (deduplicationKey) processedWebhookIds.add(deduplicationKey)
  publishInboxUpdate()

  sendJson(response, 200, { received: true })
}

async function handleOutgoingMessage(request, response) {
  requireJsonContentType(request)
  const payload = await readJsonBody(request)
  const phone = normalizePhone(payload.destination ?? payload.phone)
  const text = typeof payload.text === 'string' ? payload.text.trim() : ''
  const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
  const operatorName = typeof payload.operatorName === 'string' ? payload.operatorName.trim().slice(0, 100) : ''
  const source = payload.source === 'automation' ? 'automation' : null

  if (!phone || !text || text.length > 4096) {
    throw new RequestError(400, 'Informe telefone válido e mensagem de até 4096 caracteres.')
  }

  if (gupshupMode === 'sandbox' || gupshupMode === 'production') await sendToGupshup(phone, text)

  getOrCreateConversation(phone, name, 'agent')
  const message = addMessage(phone, 'agent', text, null, null, operatorName, source)
  sendJson(response, 201, { ...getInboxSnapshot(), message, delivery: gupshupMode })
}

async function handleOutgoingMedia(request, response) {
  const contentLength = Number(request.headers['content-length']) || 0
  if (contentLength > 105 * 1024 * 1024) throw new RequestError(413, 'O arquivo excede o limite de 100 MB.')
  let form
  try {
    const formRequest = new Request(`http://${request.headers.host}${request.url}`, {
      method: 'POST',
      headers: request.headers,
      body: request,
      duplex: 'half',
    })
    form = await formRequest.formData()
  } catch {
    throw new RequestError(400, 'Não foi possível ler o arquivo enviado.')
  }

  const phone = normalizePhone(form.get('destination'))
  const name = typeof form.get('name') === 'string' ? form.get('name').trim().slice(0, 100) : ''
  const caption = typeof form.get('caption') === 'string' ? form.get('caption').trim().slice(0, 1024) : ''
  const operatorName = typeof form.get('operatorName') === 'string' ? form.get('operatorName').trim().slice(0, 100) : ''
  const file = form.get('file')
  if (!phone) throw new RequestError(400, 'Informe um telefone válido.')
  if (!file || typeof file.arrayBuffer !== 'function') throw new RequestError(400, 'Selecione um arquivo para enviar.')

  const { type, mimeType } = validateLocalMedia(file, { outgoing: true })
  const fileName = ensureMediaFilename(file.name, mimeType)
  const data = Buffer.from(await file.arrayBuffer())
  const validated = validateLocalMedia({ type: mimeType, size: data.length }, { outgoing: true })
  if (validated.type !== type) throw new RequestError(415, 'O tipo do arquivo enviado não corresponde ao conteúdo.')
  const id = randomUUID()
  await saveLocalMedia(id, data, mimeType, fileName)
  const localUrl = `/api/media/${id}`
  const mode = gupshupMode

  try {
    if (mode === 'sandbox' || mode === 'production') {
      const baseUrl = process.env.PUBLIC_BASE_URL?.trim().replace(/\/+$/, '')
      if (!baseUrl || !baseUrl.startsWith('https://')) {
        throw new RequestError(503, 'Configure PUBLIC_BASE_URL com a URL HTTPS pública do servidor para enviar mídias pela Gupshup.')
      }
      await sendMediaToGupshup(phone, { type, fileName, caption }, `${baseUrl}${localUrl}`)
    }
  } catch (error) {
    mediaFiles.delete(id)
    throw error
  }

  getOrCreateConversation(phone, name, 'agent')
  const media = { type, url: localUrl, fileName, mimeType, caption, size: data.length }
  const text = caption || (type === 'image' ? '[Imagem enviada]' : type === 'audio' ? '[Áudio enviado]' : fileName)
  const message = addMessage(phone, 'agent', text, null, media, operatorName)
  publishInboxUpdate()
  sendJson(response, 201, { ...getInboxSnapshot(), message, delivery: mode })
}

async function handleMediaDownload(request, response, mediaId) {
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(mediaId)) {
    throw new RequestError(404, 'Arquivo não encontrado.')
  }
  const metadata = mediaFiles.get(mediaId)
  if (!metadata) throw new RequestError(404, 'Arquivo não encontrado.')
  if (metadata.expiresAt <= Date.now()) {
    mediaFiles.delete(mediaId)
    throw new RequestError(404, 'Arquivo não encontrado.')
  }
  const data = metadata.data
  const url = new URL(request.url, 'http://localhost')
  const disposition = url.searchParams.has('download') ? 'attachment' : 'inline'
  response.writeHead(200, {
    'Content-Type': metadata.mimeType,
    'Content-Length': data.length,
    'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(metadata.fileName)}`,
    'Cache-Control': 'private, max-age=3600',
    'X-Content-Type-Options': 'nosniff',
  })
  response.end(data)
}

async function handleOutgoingTemplate(request, response) {
  requireJsonContentType(request)
  const payload = await readJsonBody(request)
  const phone = normalizePhone(payload.destination)
  const destination = toWhatsAppDestination(phone)
  const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
  const templateId = typeof payload.templateId === 'string' ? payload.templateId.trim() : ''
  const params = payload.params ?? []
  const postbackTexts = payload.postbackTexts ?? []
  const previewText = typeof payload.previewText === 'string' ? payload.previewText.trim() : ''

  if (!phone || !templateId || templateId.length > 200) {
    throw new RequestError(400, 'Informe um telefone vÃ¡lido e o ID do template aprovado na Gupshup.')
  }
  if (!previewText) throw new RequestError(400, 'O conteÃºdo do template nÃ£o foi carregado. Atualize os templates da Gupshup e tente novamente.')
  if (!Array.isArray(params) || params.length > 20 || params.some((value) => typeof value !== 'string' || value.length > 1024)) {
    throw new RequestError(400, 'Os parÃ¢metros do template devem ser uma lista de atÃ© 20 textos.')
  }
  if (!Array.isArray(postbackTexts) || postbackTexts.length > 10 || postbackTexts.some((item) => (
    !item || !Number.isInteger(item.index) || typeof item.text !== 'string' || item.text.length > 256
  ))) {
    throw new RequestError(400, 'Os postbacks do template sÃ£o invÃ¡lidos.')
  }

  if (gupshupMode === 'sandbox' || gupshupMode === 'production') {
    await sendTemplateToGupshup(destination, templateId, params, postbackTexts)
  }

  const previousConversation = Array.from(conversations.values()).find((item) => samePhone(item.phone, destination))
  const previousStatus = previousConversation?.status
  const conversation = getOrCreateConversation(destination, name, 'agent')
  conversation.status = 'Em atendimento'
  if (conversation.queue === 'Chatbot') conversation.queue = getQueueNameForDepartment(conversation.departmentName)
  conversation.aiHandoff = false
  const operatorName = typeof payload.operatorName === 'string' && payload.operatorName.trim()
    ? payload.operatorName.trim().slice(0, 100)
    : conversation.assignedOperator || null
  conversation.assignedOperator = conversation.assignedOperator || operatorName
  const conversationKey = Array.from(conversations.keys()).find((key) => samePhone(key, destination)) || destination
  const history = messagesByPhone.get(conversationKey) || []
  appendConversationStatusEvent(history, previousStatus, conversation.status, conversation.assignedOperator)
  messagesByPhone.set(conversationKey, history)
  const message = addMessage(destination, 'agent', previewText, null, null, operatorName)
  publishInboxUpdate()
  sendJson(response, 201, { ...getInboxSnapshot(), message, delivery: gupshupMode })
}

async function handleConversationStatus(request, response) {
  requireJsonContentType(request)
  const payload = await readJsonBody(request)
  const phone = normalizePhone(payload.destination ?? payload.phone)
  const status = typeof payload.status === 'string' ? payload.status.trim() : ''

  if (!phone) throw new RequestError(400, 'Informe um telefone válido.')
  if (!['Aguardando', 'Em atendimento', 'Resolvido'].includes(status)) {
    throw new RequestError(400, 'Status de conversa inválido.')
  }

  const previousConversation = Array.from(conversations.values()).find((item) => samePhone(item.phone, phone))
  const previousStatus = previousConversation?.status
  const previousOperator = previousConversation?.assignedOperator
  const conversation = getOrCreateConversation(phone, payload.name, 'agent')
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
  const conversationKey = Array.from(conversations.keys()).find((key) => samePhone(key, phone)) || phone
  const history = messagesByPhone.get(conversationKey) || []
  appendConversationStatusEvent(history, previousStatus, status, eventOperator)
  messagesByPhone.set(conversationKey, history)
  publishInboxUpdate()
  sendJson(response, 200, getInboxSnapshot())
}

async function handleRequest(request, response) {
  const path = new URL(request.url, 'http://localhost').pathname

  if (request.method === 'GET' && path === '/health') {
    sendJson(response, 200, { status: 'ok' })
    return
  }

  if (request.method === 'GET' && path === '/api/inbox') {
    sendJson(response, 200, getInboxSnapshot())
    return
  }

  const mediaPath = path.match(/^\/api\/media\/([^/]+)$/)
  if (request.method === 'GET' && mediaPath) {
    await handleMediaDownload(request, response, mediaPath[1])
    return
  }

  if (request.method === 'GET' && path === '/api/templates') {
    sendJson(response, 200, { templates: await fetchGupshupTemplates() })
    return
  }

  if (request.method === 'POST' && path === '/api/messages') {
    await handleOutgoingMessage(request, response)
    return
  }

  if (request.method === 'POST' && path === '/api/media-messages') {
    await handleOutgoingMedia(request, response)
    return
  }

  if (request.method === 'POST' && path === '/api/template-messages') {
    await handleOutgoingTemplate(request, response)
    return
  }

  if (request.method === 'POST' && path === '/api/conversation/status') {
    await handleConversationStatus(request, response)
    return
  }

  if (request.method === 'POST' && path === '/webhooks/gupshup') {
    await handleWebhook(request, response)
    return
  }

  sendJson(response, 404, { error: 'Rota não encontrada.' })
}

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT precisa ser uma porta TCP válida.')
}

const server = createServer((request, response) => {
  handleRequest(request, response).catch((error) => {
    if (error instanceof RequestError) {
      sendJson(response, error.statusCode, { error: error.message })
      return
    }

    console.error('Falha ao processar requisição:', error)
    sendJson(response, 500, { error: 'Erro interno no servidor de teste.' })
  })
})

server.on('upgrade', (request, socket) => {
  const pathname = new URL(request.url, 'http://localhost').pathname
  const websocketKey = request.headers['sec-websocket-key']
  if (pathname !== '/api/inbox/events' || !websocketKey) {
    socket.destroy()
    return
  }

  const acceptKey = createHash('sha1')
    .update(`${websocketKey}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64')
  socket.write([
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${acceptKey}`,
    '\r\n',
  ].join('\r\n'))
  inboxSubscribers.add(socket)
  socket.on('data', (frame) => {
    if ((frame[0] & 0x0f) === 0x08) {
      inboxSubscribers.delete(socket)
      socket.end(Buffer.from([0x88, 0x00]))
    }
  })
  socket.on('close', () => inboxSubscribers.delete(socket))
  socket.on('error', () => inboxSubscribers.delete(socket))
})

server.listen(port, host, () => {
  console.log(`MegaZap webhook server listening on http://${host}:${port}`)
})
