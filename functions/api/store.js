import { errorResponse, json, readPayload, RequestError } from '../_lib/inbox.js'
import { getDB } from '../_lib/db.js'
import { getEnvironmentSettingsValidationError, normalizeEnvironmentSettings } from '../../src/utils/environmentSettings.js'

const allowedKeys = new Set(['workspace', 'routine-cards', 'agenda-data', 'environment-settings'])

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
    ON CONFLICT(tenant_id, key) WHERE tenant_id IS NOT NULL
    DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at
  `).bind(key, JSON.stringify(value), Date.now()).run()
}

function getStoredValue(db, env, key) {
  if (env.DATABASE_URL) {
    if (!env.DATABASE_TENANT_ID) throw new RequestError(403, 'Selecione um ambiente para acessar os dados.')
    return db.prepare('SELECT value FROM app_data WHERE key = ? AND tenant_id = ?')
      .bind(key, env.DATABASE_TENANT_ID).first()
  }
  return db.prepare('SELECT value FROM app_data WHERE key = ?').bind(key).first()
}

function getKey(request) {
  const key = new URL(request.url).searchParams.get('key')
  if (!allowedKeys.has(key)) throw new RequestError(400, 'Chave de armazenamento inválida.')
  return key
}

export async function onRequestGet({ env, request }) {
  try {
    const key = getKey(request)
    const db = getDB(env)
    const record = await getStoredValue(db, env, key)
    const value = record ? JSON.parse(record.value) : null
    if (key === 'workspace') {
      const inboxRecord = await getStoredValue(db, env, 'inbox-state')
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

export async function onRequestPut({ env, request, user }) {
  try {
    const key = getKey(request)
    if (key === 'environment-settings' && user?.role !== 'admin') {
      throw new RequestError(403, 'Apenas administradores podem alterar as configurações do ambiente.')
    }
    const db = getDB(env)
    const payload = await readPayload(request)
    let value = payload.value
    if (key === 'environment-settings') {
      const validationError = getEnvironmentSettingsValidationError(value)
      if (validationError) throw new RequestError(400, validationError)
      value = normalizeEnvironmentSettings(value)
    }
    await saveValue(db, key, value)
    if (key === 'workspace' && Array.isArray(value?.data?.contacts)) {
      const inboxRecord = await getStoredValue(db, env, 'inbox-state')
      if (inboxRecord) {
        const inboxState = JSON.parse(inboxRecord.value)
        inboxState.contacts = value.data.contacts
        await saveValue(db, 'inbox-state', inboxState)
      }
    }
    return json({ saved: true })
  } catch (error) {
    return errorResponse(error)
  }
}
