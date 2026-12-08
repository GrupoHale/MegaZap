import assert from 'node:assert/strict'
import test from 'node:test'
import {
  generateGeminiLeadReply, isGeminiAutoReplyEnabled,
} from '../functions/_lib/gemini.js'
import { onRequestPost } from '../functions/webhooks/gupshup.js'
import { onRequestPost as updateConversationStatus } from '../functions/api/conversation-status.js'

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

test('retries Gemini 503 responses and returns a later successful answer', async () => {
  const originalFetch = globalThis.fetch
  let requests = 0
  globalThis.fetch = async () => {
    requests += 1
    if (requests === 1) {
      return new Response('temporarily unavailable', {
        status: 503,
        headers: { 'Retry-After': '0' },
      })
    }
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ answer: 'Olá! Como posso ajudar?', handoff: false }) }],
        },
      }],
    }), { status: 200 })
  }

  try {
    const reply = await generateGeminiLeadReply({
      GEMINI_API_KEY: 'test-key',
      GEMINI_KNOWLEDGE_BASE: 'Atendimento comercial.',
    }, [{ from: 'customer', text: 'Olá' }])

    assert.deepEqual(reply, { answer: 'Olá! Como posso ajudar?', handoff: false })
    assert.equal(requests, 2)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('enables automatic replies only for an explicit true value', () => {
  assert.equal(isGeminiAutoReplyEnabled({ GEMINI_AUTO_REPLY_ENABLED: 'true' }), true)
  assert.equal(isGeminiAutoReplyEnabled({ GEMINI_AUTO_REPLY_ENABLED: 'false' }), false)
  assert.equal(isGeminiAutoReplyEnabled({}), false)
})

test('auto-replies while a conversation is waiting, including existing contacts', async () => {
  const originalFetch = globalThis.fetch
  const waitingPhone = '5585999990000'
  const activePhone = '5585999991111'
  let storedState = {
    contacts: [
      { id: 'waiting-contact', phone: `+${waitingPhone}` },
      { id: 'active-contact', phone: `+${activePhone}` },
    ],
    conversations: [
      { id: 'waiting-conversation', phone: `+${waitingPhone}`, status: 'Aguardando', aiHandoff: false },
      { id: 'active-conversation', phone: `+${activePhone}`, status: 'Em atendimento', aiHandoff: false },
    ],
    messagesByPhone: {
      [waitingPhone]: [{ id: 'old-human-reply', from: 'agent', text: 'Atendimento anterior.' }],
      [activePhone]: [],
    },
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
    const waitingResponse = await receiveMessage(waitingPhone, 'waiting-message')
    assert.equal(waitingResponse.status, 200)
    assert.equal(geminiRequests, 1)

    const messages = storedState.messagesByPhone[waitingPhone]
    assert.equal(messages.at(-1).source, 'gemini')
    assert.equal(messages.at(-1).text, 'Atendemos de segunda a sexta.')

    const activeResponse = await receiveMessage(activePhone, 'active-message')
    assert.equal(activeResponse.status, 200)
    assert.equal(geminiRequests, 1)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('does not send an AI reply if an operator starts while Gemini is generating', async () => {
  const originalFetch = globalThis.fetch
  const phone = '5585999992222'
  let storedState = {
    contacts: [{ id: 'contact', phone: `+${phone}` }],
    conversations: [{ id: 'conversation', phone: `+${phone}`, status: 'Aguardando', aiHandoff: false }],
    messagesByPhone: { [phone]: [] },
    processedWebhookIds: [],
  }
  const env = {
    GEMINI_API_KEY: 'test-key',
    GEMINI_MODEL: 'gemini-3.8-flash',
    GEMINI_AUTO_REPLY_ENABLED: 'true',
    GEMINI_KNOWLEDGE_BASE: 'Atendimento comercial.',
    GUPSHUP_MODE: 'simulation',
    MEGAZAP_STORE: {
      get: async () => structuredClone(storedState),
      put: async (_key, value) => { storedState = JSON.parse(value) },
    },
  }
  let signalRequestStarted
  const requestStarted = new Promise((resolve) => { signalRequestStarted = resolve })
  let resolveGeminiResponse
  globalThis.fetch = async () => {
    signalRequestStarted()
    return new Promise((resolve) => { resolveGeminiResponse = resolve })
  }

  try {
    const tasks = []
    const request = new Request('https://example.test/webhooks/gupshup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'message',
        id: 'incoming-during-handoff',
        payload: { source: phone, text: 'Olá' },
      }),
    })
    const response = await onRequestPost({ request, env, waitUntil: (task) => tasks.push(task) })
    assert.equal(response.status, 200)
    await requestStarted

    const statusRequest = new Request('https://example.test/api/conversation/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination: phone, status: 'Em atendimento', assignedOperator: 'Teste' }),
    })
    const statusResponse = await updateConversationStatus({ request: statusRequest, env })
    assert.equal(statusResponse.status, 200)

    resolveGeminiResponse(new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{ text: JSON.stringify({ answer: 'Resposta da IA.', handoff: false }) }],
        },
      }],
    }), { status: 200 }))
    await Promise.all(tasks)

    assert.equal(storedState.conversations[0].status, 'Em atendimento')
    assert.equal(storedState.messagesByPhone[phone].some((message) => message.source === 'gemini'), false)
  } finally {
    globalThis.fetch = originalFetch
  }
})
