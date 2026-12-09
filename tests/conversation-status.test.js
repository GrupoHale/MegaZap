import assert from 'node:assert/strict'
import test from 'node:test'
import { onRequestPost } from '../functions/api/conversation-status.js'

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
