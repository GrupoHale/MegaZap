import assert from 'node:assert/strict'
import test from 'node:test'
import { onRequestPost } from '../functions/api/conversation-status.js'
import { filterConversationsForOperator } from '../src/utils/conversationQueue.js'

test('records operator start and end events once per status transition', async () => {
  const phone = '5585999990000'
  let state = {
    contacts: [],
    conversations: [{
      id: 'conversation-1',
      phone: `+${phone}`,
      name: 'Cliente',
      status: 'Aguardando',
      assignedOperator: null,
    }],
    messagesByPhone: { [phone]: [] },
    processedWebhookIds: [],
  }
  const env = {
    MEGAZAP_STORE: {
      async get() {
        return JSON.parse(JSON.stringify(state))
      },
      async put(_key, value) {
        state = JSON.parse(value)
      },
    },
  }

  async function updateStatus(status, extra = {}) {
    return onRequestPost({
      request: new Request('https://megazap.test/api/conversation/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ destination: phone, status, ...extra }),
      }),
      env,
    })
  }

  await updateStatus('Em atendimento', { assignedOperator: 'Ana Carolina' })
  await updateStatus('Em atendimento', { assignedOperator: 'Ana Carolina' })
  await updateStatus('Resolvido', { operatorName: 'Ana Carolina' })

  const events = state.messagesByPhone[phone]
  assert.deepEqual(events.map(({ action, operator, text }) => ({ action, operator, text })), [
    { action: 'started', operator: 'Ana Carolina', text: 'Ana Carolina iniciou o atendimento' },
    { action: 'ended', operator: 'Ana Carolina', text: 'Ana Carolina encerrou o atendimento' },
  ])
})

test('persists a resolved conversation status in D1', async () => {
  const phone = '5585999990000'
  let storedState = JSON.stringify({
    contacts: [],
    conversations: [{
      id: 'conversation-1',
      phone: `+${phone}`,
      name: 'Cliente',
      status: 'Em atendimento',
      assignedOperator: 'Ana Carolina',
    }],
    messagesByPhone: { [phone]: [] },
    processedWebhookIds: [],
  })
  const env = {
    DB: {
      prepare() {
        return {
          bind(...values) {
            return {
              async first() {
                return { value: storedState }
              },
              async run() {
                storedState = values[1]
                return { success: true }
              },
            }
          },
        }
      },
    },
  }
  const response = await onRequestPost({
    request: new Request('https://megazap.test/api/conversation/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination: phone, status: 'Resolvido', operatorName: 'Ana Carolina' }),
    }),
    env,
  })

  assert.equal(response.status, 200)
  assert.equal(JSON.parse(storedState).conversations[0].status, 'Resolvido')
})

test('persists transfer target, department and queue', async () => {
  const phone = '5585999990000'
  let state = {
    contacts: [],
    conversations: [{
      id: 'conversation-1',
      phone: `+${phone}`,
      name: 'Cliente',
      queue: 'Vendas',
      departmentId: '1',
      departmentName: 'Comercial',
      status: 'Em atendimento',
      assignedOperator: 'Ana Carolina',
    }],
    messagesByPhone: { [phone]: [] },
    processedWebhookIds: [],
  }
  const env = {
    MEGAZAP_STORE: {
      async get() {
        return JSON.parse(JSON.stringify(state))
      },
      async put(_key, value) {
        state = JSON.parse(value)
      },
    },
  }
  const response = await onRequestPost({
    request: new Request('https://megazap.test/api/conversation/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        destination: phone,
        name: 'Cliente',
        status: 'Em atendimento',
        assignedOperator: 'Bruna Costa',
        queue: 'Suporte',
        departmentId: '2',
        departmentName: 'Suporte',
      }),
    }),
    env,
  })

  assert.equal(response.status, 200)
  const transferredConversation = (await response.json()).conversations[0]
  assert.equal(transferredConversation.assignedOperator, 'Bruna Costa')
  assert.equal(transferredConversation.queue, 'Suporte')
  assert.equal(transferredConversation.departmentId, '2')
  assert.equal(transferredConversation.departmentName, 'Suporte')
  assert.deepEqual(
    filterConversationsForOperator([transferredConversation], {
      id: '1',
      name: 'Ana Carolina',
      role: 'Operador',
    }),
    [],
  )
  assert.deepEqual(
    filterConversationsForOperator([transferredConversation], {
      id: '2',
      name: 'Bruna Costa',
      role: 'Operador',
    }),
    [transferredConversation],
  )
})
