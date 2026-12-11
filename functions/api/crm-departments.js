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
    return json((await db.db.prepare('SELECT * FROM departments ORDER BY name').all()).results || [])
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
    
    const department = {
      id: payload.id || crypto.randomUUID(),
      name: payload.name,
      description: payload.description || '',
      color: payload.color || 'blue',
      queueName: payload.queueName || payload.name,
      operatorIds: payload.operatorIds || []
    }
    
    await db.db.prepare(`
      INSERT INTO departments (id, name, description, color, queueName, operatorIds)
      VALUES (?, ?, ?, ?, ?, ?)
    `).bind(
      department.id, department.name, department.description,
      department.color, department.queueName, JSON.stringify(department.operatorIds)
    ).run()
    
    return json(department, 201)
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
    const existing = await db.db.prepare('SELECT * FROM departments WHERE id = ?').bind(payload.id).first()
    if (!existing) return json({ error: 'Não encontrado' }, 404)
    
    const department = {
      ...existing,
      name: payload.name || existing.name,
      description: payload.description || existing.description,
      color: payload.color || existing.color,
      queueName: payload.queueName || existing.queueName,
      operatorIds: payload.operatorIds || JSON.parse(existing.operatorIds || '[]')
    }
    
    await db.db.prepare(`
      UPDATE departments SET name = ?, description = ?, color = ?, queueName = ?, operatorIds = ? WHERE id = ?
    `).bind(department.name, department.description, department.color, department.queueName, JSON.stringify(department.operatorIds), department.id).run()
    
    return json(department)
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
    
    await db.db.prepare('DELETE FROM departments WHERE id = ?').bind(id).run()
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}