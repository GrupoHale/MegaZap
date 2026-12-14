import assert from 'node:assert/strict'
import test from 'node:test'
import { onRequestGet, onRequestPut } from '../functions/api/store.js'
import { getState, saveState } from '../functions/_lib/inbox.js'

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

test('rejects unknown storage keys', async () => {
  const response = await onRequestGet({
    env: { DB: createDatabase() },
    request: new Request('https://megazap.test/api/store?key=tickets'),
  })

  assert.equal(response.status, 400)
  assert.deepEqual(await response.json(), { error: 'Chave de armazenamento inválida.' })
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
