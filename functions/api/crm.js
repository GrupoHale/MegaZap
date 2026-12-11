import { json, errorResponse, readPayload } from '../_lib/inbox.js'
import { getDB } from '../_lib/db.js'

// ===== CONTACTS =====
export async function onRequestGetContacts({ env, request }) {
  try {
    const db = getDB(env)
    const url = new URL(request.url)
    const phone = url.searchParams.get('phone')
    const id = url.searchParams.get('id')
    
    if (phone) {
      const contact = await db.getContactByPhone(phone)
      return json(contact || null)
    }
    if (id) {
      const contact = await db.getContactById(id)
      return json(contact || null)
    }
    
    const contacts = await db.getAllContacts()
    return json(contacts.results || contacts)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostContacts({ env, request }) {
  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    const contact = {
      id: payload.id || crypto.randomUUID(),
      phone: payload.phone,
      name: payload.name,
      email: payload.email || '',
      company: payload.company || 'Pessoa física',
      initials: payload.initials || payload.name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join(''),
      color: payload.color || '#3B82F6'
    }
    
    await db.upsertContact(contact)
    return json(contact, 201)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPutContacts({ env, request }) {
  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    if (!payload.id) {
      return json({ error: 'ID do contato é obrigatório para atualização' }, 400)
    }
    
    const existing = await db.getContactById(payload.id)
    if (!existing) {
      return json({ error: 'Contato não encontrado' }, 404)
    }
    
    const contact = {
      ...existing,
      ...payload,
      id: existing.id
    }
    
    await db.upsertContact(contact)
    return json(contact)
  } catch (error) {
    return errorResponse(error)
  }
}
// ===== CONVERSATIONS =====
export async function onRequestGetConversations({ env, request }) {
  try {
    const db = getDB(env)
    const url = new URL(request.url)
    const phone = url.searchParams.get('phone')
    const id = url.searchParams.get('id')
    const status = url.searchParams.get('status')
    const assigned_operator = url.searchParams.get('assigned_operator')
    const queue = url.searchParams.get('queue')
    const search = url.searchParams.get('search')
    const limit = parseInt(url.searchParams.get('limit') || '50')
    const offset = parseInt(url.searchParams.get('offset') || '0')
    
    if (phone) {
      const conversation = await db.getConversationByPhone(phone, status)
      return json(conversation || null)
    }
    if (id) {
      const conversation = await db.getConversationById(id)
      if (conversation) {
        const tags = await db.getConversationTags(id)
        conversation.tags = tags.results || tags
      }
      return json(conversation || null)
    }
    
    const conversations = await db.getAllConversations({
      status,
      assigned_operator,
      queue,
      search,
      limit,
      offset
    })
    
    const results = conversations.results || conversations
    for (const conv of results) {
      const tags = await db.getConversationTags(conv.id)
      conv.tags = tags.results || tags
    }
    
    return json(results)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPutConversations({ env, request }) {
  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    if (!payload.id) {
      return json({ error: 'ID da conversa é obrigatório' }, 400)
    }
    
    const existing = await db.getConversationById(payload.id)
    if (!existing) {
      return json({ error: 'Conversa não encontrada' }, 404)
    }
    
    await db.updateConversation(payload.id, payload)
    
    if (Array.isArray(payload.tags)) {
      const tagIds = payload.tags.map(t => t.id || t).filter(Boolean)
      await db.setConversationTags(payload.id, tagIds)
    }
    
    const updated = await db.getConversationById(payload.id)
    const tags = await db.getConversationTags(payload.id)
    updated.tags = tags.results || tags
    
    return json(updated)
  } catch (error) {
    return errorResponse(error)
  }
}

// ===== MESSAGES =====
export async function onRequestGetMessages({ env, request }) {
  try {
    const db = getDB(env)
    const url = new URL(request.url)
    const conversationId = url.searchParams.get('conversation_id')
    const phone = url.searchParams.get('phone')
    const id = url.searchParams.get('id')
    const providerId = url.searchParams.get('provider_id')
    const limit = parseInt(url.searchParams.get('limit') || '100')
    const offset = parseInt(url.searchParams.get('offset') || '0')
    
    if (id) {
      const message = await db.getMessageById(id)
      return json(message || null)
    }
    if (providerId) {
      const message = await db.getMessageByProviderId(providerId)
      return json(message || null)
    }
    if (conversationId) {
      const result = await db.getMessagesByConversation(conversationId, limit, offset)
      return json(result.results || result)
    }
    if (phone) {
      const result = await db.getMessagesByPhone(phone, limit, offset)
      return json(result.results || result)
    }
    
    return json({ error: 'Forneça conversation_id, phone, id ou provider_id' }, 400)
  } catch (error) {
    return errorResponse(error)
  }
}
// ===== OPERATORS =====
export async function onRequestGetOperators({ env }) {
  try {
    const db = getDB(env)
    const operators = await db.getOperators()
    return json(operators.results || operators)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostOperators({ env, request }) {
  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    const operator = {
      id: payload.id || crypto.randomUUID(),
      name: payload.name,
      email: payload.email || '',
      department_id: payload.department_id || '',
      is_active: payload.is_active !== false
    }
    
    await db.upsertOperator(operator)
    return json(operator, 201)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPutOperators({ env, request }) {
  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    if (!payload.id) {
      return json({ error: 'ID do operador é obrigatório' }, 400)
    }
    
    const existing = await db.getOperatorById(payload.id)
    if (!existing) {
      return json({ error: 'Operador não encontrado' }, 404)
    }
    
    const operator = {
      ...existing,
      ...payload,
      id: existing.id
    }
    
    await db.upsertOperator(operator)
    return json(operator)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestDeleteOperators({ env, request }) {
  try {
    const db = getDB(env)
    const url = new URL(request.url)
    const id = url.searchParams.get('id')
    
    if (!id) {
      return json({ error: 'ID do operador é obrigatório' }, 400)
    }
    
    await db.deleteOperator(id)
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}

// ===== TAGS =====
export async function onRequestGetTags({ env }) {
  try {
    const db = getDB(env)
    const tags = await db.getTags()
    return json(tags.results || tags)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostTags({ env, request }) {
  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    const tag = {
      id: payload.id || crypto.randomUUID(),
      name: payload.name,
      color: payload.color || '#3B82F6'
    }
    
    await db.upsertTag(tag)
    return json(tag, 201)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPutTags({ env, request }) {
  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    if (!payload.id) {
      return json({ error: 'ID da tag é obrigatório' }, 400)
    }
    
    const tag = {
      id: payload.id,
      name: payload.name,
      color: payload.color || '#3B82F6'
    }
    
    await db.upsertTag(tag)
    return json(tag)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestDeleteTags({ env, request }) {
  try {
    const db = getDB(env)
    const url = new URL(request.url)
    const id = url.searchParams.get('id')
    
    if (!id) {
      return json({ error: 'ID da tag é obrigatório' }, 400)
    }
    
    await db.deleteTag(id)
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}