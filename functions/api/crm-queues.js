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
    return json((await db.db.prepare('SELECT * FROM queues ORDER BY name').all()).results || [])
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
    
    const queue = {
      id: payload.id || crypto.randomUUID(),
      name: payload.name,
      description: payload.description || '',
      color: payload.color || 'blue',
      operators: payload.operators || 0,
      active: payload.active || 0
    }
    
    await db.db.prepare(`
      INSERT INTO queues (id, name, description, color, operators, active)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(queue.id, queue.name, queue.description, queue.color, queue.operators, queue.active).run()
    
    return json(queue, 201)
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
    const existing = await db.db.prepare('SELECT * FROM queues WHERE id = ?').bind(payload.id).first()
    if (!existing) return json({ error: 'Não encontrado' }, 404)
    
    const queue = { ...existing, ...payload }
    await db.db.prepare(`
      UPDATE queues SET name = ?, description = ?, color = ?, operators = ?, active = ? WHERE id = ?
    `).bind(queue.name, queue.description, queue.color, queue.operators, queue.active, queue.id).run()
    
    return json(queue)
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
    
    await db.db.prepare('DELETE FROM queues WHERE id = ?').bind(id).run()
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}