import assert from 'node:assert/strict'
import test from 'node:test'
import { samePhone, toWhatsAppDestination } from '../src/utils/phone.js'
import { getOrCreateConversation, getState } from '../functions/_lib/inbox.js'
import { onRequestPost as sendTemplate } from '../functions/api/template-messages.js'

test('matches Brazilian national and country-code formats', () => {
  assert.equal(samePhone('8599431313', '+55 85 99431-313'), true)
  assert.equal(samePhone('558599431313', '8599431313'), true)
})

test('matches legacy and current Brazilian mobile number lengths', () => {
  assert.equal(samePhone('8599431313', '+55 85 99943-1313'), true)
  assert.equal(samePhone('8599431313', '+55 85 99943-1314'), false)
})

test('collapses existing duplicate conversations while preserving the active one', () => {
  const active = { id: 'active', phone: '+8599431313', status: 'Em atendimento', assignedOperator: 'Operator' }
  const waiting = { id: 'waiting', phone: '+5585999431313', status: 'Aguardando' }
  const state = {
    contacts: [
      { id: 'active', phone: active.phone, name: 'Contact' },
      { id: 'waiting', phone: waiting.phone, name: 'Contact' },
    ],
    conversations: [active, waiting],
    messagesByPhone: {},
  }

  const conversation = getOrCreateConversation(state, '558599431313', 'Contact', 'customer')

  assert.equal(conversation.id, 'active')
  assert.equal(conversation.status, 'Em atendimento')
  assert.equal(conversation.departmentId, '1')
  assert.equal(conversation.departmentName, 'Comercial')
  assert.equal(conversation.queue, 'Vendas')
  assert.deepEqual(state.conversations.map((item) => item.id), ['active'])
  assert.deepEqual(state.contacts.map((item) => item.id), ['active'])
})

test('repairs persisted duplicates on inbox state reads', async () => {
  let state = {
    contacts: [],
    conversations: [
      { id: 'active', phone: '+8599431313', status: 'Em atendimento', assignedOperator: 'Operator' },
      { id: 'waiting', phone: '+5585999431313', status: 'Aguardando' },
    ],
    messagesByPhone: {},
  }
  const stub = {
    async fetch(_url, options = {}) {
      if (options.method === 'PUT') {
        state = JSON.parse(options.body)
        return new Response(null, { status: 204 })
      }
      return Response.json(state)
    },
  }

  const result = await getState({
    MEGAZAP_STATE: { idFromName: () => 'megazap-inbox', get: () => stub },
  })

  assert.equal(result.conversations.length, 1)
  assert.equal(result.conversations[0].id, 'active')
  assert.equal(result.conversations[0].status, 'Em atendimento')
  assert.equal(state.conversations.length, 1)
})

test('adds Brazil country code once for national Gupshup destinations', () => {
  assert.equal(toWhatsAppDestination('(85) 99431-313'), '558599431313')
  assert.equal(toWhatsAppDestination('+55 (85) 99943-1313'), '5585999431313')
})

test('sends and records template conversations using the same E.164 number', async (t) => {
  const originalFetch = globalThis.fetch
  let state = null
  let providerForm
  const stub = {
    async fetch(input, options = {}) {
      const path = new URL(input).pathname
      const method = options.method || 'GET'
      if (path === '/state' && method === 'GET') return Response.json(state)
      if (path === '/state' && method === 'PUT') {
        state = JSON.parse(options.body)
        return new Response(null, { status: 204 })
      }
      if (path === '/notify') return new Response(null, { status: 204 })
      return new Response('Not found', { status: 404 })
    },
  }
  globalThis.fetch = async (_url, options) => {
    providerForm = new URLSearchParams(options.body)
    return Response.json({ status: 'submitted' })
  }
  t.after(() => { globalThis.fetch = originalFetch })

  const env = {
    GUPSHUP_MODE: 'production',
    GUPSHUP_API_KEY: 'test-key',
    GUPSHUP_SOURCE: 'test-source',
    GUPSHUP_APP_NAME: 'test-app',
    MEGAZAP_STATE: { idFromName: () => 'megazap-inbox', get: () => stub },
  }
  const response = await sendTemplate({
    request: new Request('https://example.test/api/template-messages', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destination: '8599431313',
        name: 'Test contact',
        templateId: 'approved-template',
        params: [],
        previewText: 'Hello',
      }),
    }),
    env,
  })

  assert.equal(response.status, 201)
  assert.equal(providerForm.get('destination'), '558599431313')
  assert.equal(state.conversations[0].phone, '+558599431313')
})
