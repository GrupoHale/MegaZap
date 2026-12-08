import assert from 'node:assert/strict'
import test from 'node:test'
import {
  generateGeminiLeadReply, isGeminiAutoReplyEnabled, isNewLead,
} from '../functions/_lib/gemini.js'
import { onRequestPost } from '../functions/webhooks/gupshup.js'

test('requests a grounded Gemini reply using the configured model and key', async () => {
  const originalFetch = globalThis.fetch
  let requestUrl
  let requestOptions
  globalThis.fetch = async (url, options) => {
    requestUrl = url
    requestOptions = options
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ answer: 'Atendemos de segunda a sexta.', handoff: false }) }],
        },
      }],
    }), { status: 200 })
  }

  try {
    const reply = await generateGeminiLeadReply({
      GEMINI_API_KEY: 'test-key',
      GEMINI_MODEL: 'gemini-3.8-flash',
      GEMINI_KNOWLEDGE_BASE: 'Atendimento: segunda a sexta.',
    }, [{ from: 'customer', text: 'Qual o horário?' }])

    assert.deepEqual(reply, { answer: 'Atendemos de segunda a sexta.', handoff: false })
    assert.equal(requestUrl, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.8-flash:generateContent')
    assert.equal(requestOptions.headers['x-goog-api-key'], 'test-key')
    assert.equal(requestOptions.signal.aborted, false)
    const body = JSON.parse(requestOptions.body)
    assert.match(body.systemInstruction.parts[0].text, /Atendimento: segunda a sexta\./)
    assert.equal(body.contents[0].role, 'user')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('requires the knowledge base before generating an automatic reply', async () => {
  await assert.rejects(
    generateGeminiLeadReply({ GEMINI_API_KEY: 'test-key' }, [{ from: 'customer', text: 'Olá' }]),
    /GEMINI_KNOWLEDGE_BASE/,
  )
})

test('allows open-ended answers without a knowledge base in production test mode', async () => {
  const originalFetch = globalThis.fetch
  let requestBody
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body)
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ answer: 'A água ferve a 100 graus Celsius ao nível do mar.', handoff: false }) }],
        },
      }],
    }), { status: 200 })
  }

  try {
    const reply = await generateGeminiLeadReply({
      GEMINI_API_KEY: 'test-key',
      GEMINI_OPEN_KNOWLEDGE_TEST_MODE: 'true',
      GUPSHUP_MODE: 'production',
    }, [{ from: 'customer', text: 'A que temperatura a água ferve?' }])

    assert.equal(reply.handoff, false)
    assert.match(requestBody.systemInstruction.parts[0].text, /conhecimento geral/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('enables automatic replies only for an explicit true value', () => {
  assert.equal(isGeminiAutoReplyEnabled({ GEMINI_AUTO_REPLY_ENABLED: 'true' }), true)
  assert.equal(isGeminiAutoReplyEnabled({ GEMINI_AUTO_REPLY_ENABLED: 'false' }), false)
  assert.equal(isGeminiAutoReplyEnabled({}), false)
})

test('only starts Gemini automation for a phone not already in the CRM contacts', () => {
  assert.equal(isNewLead([{ phone: '+55 (85) 99999-0000' }], '5585999990000'), false)
  assert.equal(isNewLead([{ phone: '+55 (85) 99999-0000' }], '5585999991111'), true)
})

test('auto-replies to new leads in simulation but not to existing contacts', async () => {
  const originalFetch = globalThis.fetch
  const knownPhone = '5585999990000'
  const newPhone = '5585999991111'
  let storedState = {
    contacts: [{ id: 'existing', phone: `+${knownPhone}` }],
    conversations: [],
    messagesByPhone: {},
    processedWebhookIds: [],
  }
  const env = {
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-3.8-flash',
    GEMINI_AUTO_REPLY_ENABLED: 'true',
    GEMINI_KNOWLEDGE_BASE: 'A empresa atende de segunda a sexta.',
    GUPSHUP_MODE: 'simulation',
    MEGAZAP_STORE: {
      get: async () => structuredClone(storedState),
      put: async (_key, value) => { storedState = JSON.parse(value) },
    },
  }
  let geminiRequests = 0
  globalThis.fetch = async () => {
    geminiRequests += 1
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ answer: 'Atendemos de segunda a sexta.', handoff: false }) }],
        },
      }],
    }), { status: 200 })
  }

  async function receiveMessage(phone, id) {
    const tasks = []
    const request = new Request('https://example.test/webhooks/gupshup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'message',
        id,
        payload: { source: phone, text: 'Qual o horário?' },
      }),
    })
    const response = await onRequestPost({ request, env, waitUntil: (task) => tasks.push(task) })
    await Promise.all(tasks)
    return response
  }

  try {
    const existingResponse = await receiveMessage(knownPhone, 'existing-message')
    assert.equal(existingResponse.status, 200)
    assert.equal(geminiRequests, 0)

    const newLeadResponse = await receiveMessage(newPhone, 'new-lead-message')
    assert.equal(newLeadResponse.status, 200)
    assert.equal(geminiRequests, 1)

    const messages = storedState.messagesByPhone[newPhone]
    assert.equal(messages.at(-1).source, 'gemini')
    assert.equal(messages.at(-1).text, 'Atendemos de segunda a sexta.')
    assert.equal(storedState.conversations.find((item) => item.phone === `+${newPhone}`).aiEnabled, true)
  } finally {
    globalThis.fetch = originalFetch
  }
})
