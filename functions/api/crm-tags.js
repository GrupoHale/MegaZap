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
    return json((await db.getTags()).results || [])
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

export async function onRequestPut({ env, request }) {
  const auth = checkAuth(request)
  if (auth.error) return auth.error

  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    
    if (!payload.id) return json({ error: 'ID obrigatório' }, 400)
    const tag = { id: payload.id, name: payload.name, color: payload.color || '#3B82F6' }
    await db.upsertTag(tag)
    return json(tag)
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
    
    await db.deleteTag(id)
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}