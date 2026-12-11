import { json, errorResponse, readPayload, requireAuth } from '../_lib/inbox.js'
import { getDB } from '../_lib/db.js'

function checkAuth(request) {
  const session = requireAuth(request)
  if (!session) return { error: json({ error: 'Não autenticado' }, 401) }
  return { session }
}

export async function onRequestGet({ env, request }) {
  const auth = checkAuth(request)
  if (auth.error) return auth.error

  try {
    const db = getDB(env)
    const url = new URL(request.url)
    const phone = url.searchParams.get('phone')
    const id = url.searchParams.get('id')
    
    if (phone) return json(await db.getContactByPhone(phone) || null)
    if (id) return json(await db.getContactById(id) || null)
    
    return json((await db.getAllContacts()).results || [])
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPost({ env, request }) {
  const auth = checkAuth(request)
  if (auth.error) return auth.error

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
      color: payload.color || '#3B82F6',
      companyId: payload.companyId || null,
      origin: payload.origin || ''
    }
    
    await db.upsertContact(contact)
    return json(contact, 201)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPut({ env, request }) {
  const auth = checkAuth(request)
  if (auth.error) return auth.error

  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    if (!payload.id) return json({ error: 'ID obrigatório' }, 400)
    const existing = await db.getContactById(payload.id)
    if (!existing) return json({ error: 'Não encontrado' }, 404)
    
    const contact = { ...existing, ...payload, id: existing.id }
    await db.upsertContact(contact)
    return json(contact)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestDelete({ env, request }) {
  const auth = checkAuth(request)
  if (auth.error) return auth.error

  try {
    const db = getDB(env)
    const id = new URL(request.url).searchParams.get('id')
    if (!id) return json({ error: 'ID obrigatório' }, 400)
    
    await db.db.prepare('DELETE FROM contacts WHERE id = ?').bind(id).run()
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}