import assert from 'node:assert/strict'
import test from 'node:test'
import { onRequestGet, onRequestPut } from '../functions/api/store.js'
import { errorResponse, getState, saveState } from '../functions/_lib/inbox.js'
import { writePersistentData } from '../src/services/persistentStore.js'
import { createDefaultEnvironmentSettings } from '../src/utils/environmentSettings.js'

function createDatabase() {
  const rows = new Map()
  return {
    rows,
    prepare() {
      return {
        bind(...values) {
          return {
            async first() {
              const [key] = values
              return rows.has(key) ? { value: rows.get(key) } : null
            },
            async run() {
              const [key, value] = values
              rows.set(key, value)
              return { success: true }
            },
          }
        },
      }
    },
  }
}

test('stores and reads workspace data using D1', async () => {
  const DB = createDatabase()
  const value = { data: { contacts: [{ id: 'contact-1', name: 'Cliente' }] }, deals: [], activities: [] }
  const request = new Request('https://megazap.test/api/store?key=workspace', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  })

  const saved = await onRequestPut({ env: { DB }, request })
  const loaded = await onRequestGet({ env: { DB }, request: new Request('https://megazap.test/api/store?key=workspace') })

  assert.equal(saved.status, 200)
  assert.deepEqual(await loaded.json(), value)
})

test('serializes writes to the same persistent key', async () => {
  const originalFetch = globalThis.fetch
  const requests = []
  let releaseFirst
  globalThis.fetch = (_url, options) => {
    requests.push(JSON.parse(options.body).value)
    if (requests.length === 1) {
      return new Promise((resolve) => {
        releaseFirst = () => resolve(new Response('{}', { status: 200 }))
      })
    }
    return Promise.resolve(new Response('{}', { status: 200 }))
  }

  try {
    const first = writePersistentData('serial-test', { revision: 1 })
    const second = writePersistentData('serial-test', { revision: 2 })
    await Promise.resolve()
    assert.deepEqual(requests, [{ revision: 1 }])

    releaseFirst()
    await Promise.all([first, second])
    assert.deepEqual(requests, [{ revision: 1 }, { revision: 2 }])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('rejects unknown storage keys', async () => {
  const response = await onRequestGet({
    env: { DB: createDatabase() },
    request: new Request('https://megazap.test/api/store?key=tickets'),
  })

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Chave de armazenamento inválida.' })
})

test('persists shared environment settings and restricts writes to administrators', async () => {
  const DB = createDatabase()
  const value = createDefaultEnvironmentSettings()
  const request = new Request('https://megazap.test/api/store?key=environment-settings', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  })

  const denied = await onRequestPut({ env: { DB }, request, user: { role: 'user' } })
  assert.equal(denied.status, 403)

  const saved = await onRequestPut({ env: { DB }, request, user: { role: 'admin' } })
  const loaded = await onRequestGet({
    env: { DB },
    request: new Request('https://megazap.test/api/store?key=environment-settings'),
  })
  assert.equal(saved.status, 200)
  assert.deepEqual(await loaded.json(), value)
})

test('reports missing D1 migrations with a deploy action', async () => {
  const response = errorResponse(new Error('D1_ERROR: no such table: app_data'))

  assert.equal(response.status, 503)
  assert.deepEqual(await response.json(), {
    error: 'O banco D1 ainda não tem o esquema da aplicação. Execute npm run db:migrate:remote e publique novamente.',
  })
})

test('reports when the configured D1 database is unavailable', async () => {
  const response = errorResponse(new Error('D1_ERROR: database not found'))

  assert.equal(response.status, 503)
  assert.match((await response.json()).error, /mesma conta Cloudflare/)
})

test('reports when the D1 binding is missing', async () => {
  const response = errorResponse(new Error('D1 binding "DB" not configured.'))

  assert.equal(response.status, 503)
  assert.match((await response.json()).error, /binding DB não está configurado/)
})

test('shares atendimento contacts with the workspace contact list', async () => {
  const DB = createDatabase()
  DB.rows.set('inbox-state', JSON.stringify({
    contacts: [{ id: 'contact-1', phone: '+15551234567', name: 'Cliente do atendimento' }],
    conversations: [],
    messagesByPhone: {},
    processedWebhookIds: [],
  }))

  const workspaceResponse = await onRequestGet({
    env: { DB },
    request: new Request('https://megazap.test/api/store?key=workspace'),
  })
  const workspace = await workspaceResponse.json()
  assert.equal(workspace.data.contacts[0].name, 'Cliente do atendimento')

  await onRequestPut({
    env: { DB },
    request: new Request('https://megazap.test/api/store?key=workspace', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value: { data: { contacts: [] }, deals: [], activities: [] } }),
    }),
  })
  assert.deepEqual(JSON.parse(DB.rows.get('inbox-state')).contacts, [])
})

test('persists inbox conversations and messages in D1', async () => {
  const DB = createDatabase()
  const env = { DB }
  const state = {
    contacts: [{ id: 'contact-1', phone: '+15551234567' }],
    conversations: [{ id: 'conversation-1', phone: '+15551234567', status: 'Aguardando' }],
    messagesByPhone: { '15551234567': [{ id: 'message-1', text: 'Olá' }] },
    processedWebhookIds: [],
  }

  await saveState(env, state)
  assert.deepEqual(await getState(env), state)
})
