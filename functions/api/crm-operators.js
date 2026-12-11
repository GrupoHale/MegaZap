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
    return json((await db.getOperators(false)).results || [])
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
    
    const operator = {
      id: payload.id || crypto.randomUUID(),
      name: payload.name,
      email: payload.email || '',
      department_id: payload.department_id || '',
      departmentIds: payload.departmentIds || [],
      role: payload.role || 'Operador',
      is_active: payload.is_active !== false,
      initials: payload.name.split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase(),
      color: payload.color || '#3B82F6'
    }
    
    await db.upsertOperator(operator)
    return json(operator, 201)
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
    const existing = await db.getOperatorById(payload.id)
    if (!existing) return json({ error: 'Não encontrado' }, 404)
    
    const operator = { ...existing, ...payload, id: existing.id }
    await db.upsertOperator(operator)
    return json(operator)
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
    
    await db.deleteOperator(id)
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}