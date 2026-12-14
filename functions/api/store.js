import { errorResponse, json, readPayload, RequestError } from '../_lib/inbox.js'

const allowedKeys = new Set(['workspace', 'routine-cards', 'agenda-data'])

function mergeContacts(...lists) {
  const contacts = new Map()
  for (const list of lists) {
    for (const contact of Array.isArray(list) ? list : []) {
      const phone = String(contact.phone || '').replace(/\D/g, '')
      const key = phone || String(contact.id)
      contacts.set(key, { ...contacts.get(key), ...contact })
    }
  }
  return [...contacts.values()]
}

async function saveValue(db, key, value) {
  await db.prepare(`
    INSERT INTO app_data (key, value, updated_at) VALUES (?, ?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).bind(key, JSON.stringify(value), Date.now()).run()
}

function getKey(request) {
  const key = new URL(request.url).searchParams.get('key')
  if (!allowedKeys.has(key)) throw new RequestError(400, 'Chave de armazenamento inválida.')
  return key
}

export async function onRequestGet({ env, request }) {
  try {
    const key = getKey(request)
    if (!env.DB) throw new Error('D1 binding "DB" não configurado.')
    const record = await env.DB.prepare('SELECT value FROM app_data WHERE key = ?').bind(key).first()
    const value = record ? JSON.parse(record.value) : null
    if (key === 'workspace') {
      const inboxRecord = await env.DB.prepare('SELECT value FROM app_data WHERE key = ?').bind('inbox-state').first()
      if (!value && !inboxRecord) return json(null)
      const inboxContacts = inboxRecord ? JSON.parse(inboxRecord.value).contacts : []
      const workspace = value || { data: {}, deals: [], activities: [] }
      workspace.data = { ...(workspace.data || {}), contacts: mergeContacts(workspace.data?.contacts, inboxContacts) }
      return json(workspace)
    }
    return json(value)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPut({ env, request }) {
  try {
    const key = getKey(request)
    if (!env.DB) throw new Error('D1 binding "DB" não configurado.')
    const payload = await readPayload(request)
    await saveValue(env.DB, key, payload.value)
    if (key === 'workspace' && Array.isArray(payload.value?.data?.contacts)) {
      const inboxRecord = await env.DB.prepare('SELECT value FROM app_data WHERE key = ?').bind('inbox-state').first()
      if (inboxRecord) {
        const inboxState = JSON.parse(inboxRecord.value)
        inboxState.contacts = payload.value.data.contacts
        await saveValue(env.DB, 'inbox-state', inboxState)
      }
    }
    return json({ saved: true })
  } catch (error) {
    return errorResponse(error)
  }
}
