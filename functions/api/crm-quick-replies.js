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
    return json((await db.db.prepare('SELECT * FROM quick_replies ORDER BY shortcut').all()).results || [])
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
    
    const quickReply = {
      id: payload.id || crypto.randomUUID(),
      shortcut: payload.shortcut,
      title: payload.title,
      message: payload.message
    }
    
    await db.db.prepare(`
      INSERT INTO quick_replies (id, shortcut, title, message)
      VALUES (?, ?, ?, ?)
    `).bind(quickReply.id, quickReply.shortcut, quickReply.title, quickReply.message).run()
    
    return json(quickReply, 201)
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
    const existing = await db.db.prepare('SELECT * FROM quick_replies WHERE id = ?').bind(payload.id).first()
    if (!existing) return json({ error: 'Não encontrado' }, 404)
    
    const quickReply = { ...existing, ...payload }
    await db.db.prepare(`
      UPDATE quick_replies SET shortcut = ?, title = ?, message = ? WHERE id = ?
    `).bind(quickReply.shortcut, quickReply.title, quickReply.message, quickReply.id).run()
    
    return json(quickReply)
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
    
    await db.db.prepare('DELETE FROM quick_replies WHERE id = ?').bind(id).run()
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}