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
    return json((await db.db.prepare('SELECT * FROM templates ORDER BY name').all()).results || [])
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
    
    const template = {
      id: payload.id || crypto.randomUUID(),
      name: payload.name,
      category: payload.category || 'UTILITY',
      language: payload.language || 'Português (BR)',
      status: payload.status || 'Rascunho',
      message: payload.message || '',
      gupshupId: payload.gupshupId || ''
    }
    
    await db.db.prepare(`
      INSERT INTO templates (id, name, category, language, status, message, gupshupId)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).bind(template.id, template.name, template.category, template.language, template.status, template.message, template.gupshupId).run()
    
    return json(template, 201)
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
    const existing = await db.db.prepare('SELECT * FROM templates WHERE id = ?').bind(payload.id).first()
    if (!existing) return json({ error: 'Não encontrado' }, 404)
    
    const template = { ...existing, ...payload }
    await db.db.prepare(`
      UPDATE templates SET name = ?, category = ?, language = ?, status = ?, message = ?, gupshupId = ? WHERE id = ?
    `).bind(template.name, template.category, template.language, template.status, template.message, template.gupshupId, template.id).run()
    
    return json(template)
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
    
    await db.db.prepare('DELETE FROM templates WHERE id = ?').bind(id).run()
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}