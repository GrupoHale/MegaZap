import assert from 'node:assert/strict'
import test from 'node:test'
import {
  generateGroqLeadReply, isAiAutoReplyEnabled,
} from '../functions/_lib/groq.js'
import { onRequestPost } from '../functions/webhooks/gupshup.js'
import { onRequestPost as updateConversationStatus } from '../functions/api/conversation-status.js'

test('requests a grounded Groq reply using the configured model and key', async () => {
  const originalFetch = globalThis.fetch
  let requestUrl
  let requestOptions
  globalThis.fetch = async (url, options) => {
    requestUrl = url
    requestOptions = options
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: 'Atendemos de segunda a sexta.', handoff: false }) } }],
    }), { status: 200 })
  }

  try {
    const reply = await generateGroqLeadReply({
      GROQ_API_KEY: 'test-key',
      GROQ_MODEL: 'openai/gpt-oss-120b',
      AI_KNOWLEDGE_BASE: 'Atendimento: segunda a sexta.',
    }, [{ from: 'customer', text: 'Qual o horário?' }])

    assert.deepEqual(reply, { answer: 'Atendemos de segunda a sexta.', handoff: false })
    assert.equal(requestUrl, 'https://api.groq.com/openai/v1/chat/completions')
    assert.equal(requestOptions.headers.Authorization, 'Bearer test-key')
    assert.equal(requestOptions.signal.aborted, false)
    const body = JSON.parse(requestOptions.body)
    assert.equal(body.model, 'openai/gpt-oss-120b')
    assert.match(body.messages[0].content, /Atendimento: segunda a sexta\./)
    assert.match(body.messages[0].content, /não se apresente pelo nome do operador/)
    assert.equal(body.messages[1].role, 'user')
    assert.equal(body.response_format.type, 'json_schema')
    assert.equal(body.response_format.json_schema.strict, true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('requires the knowledge base before generating an automatic reply', async () => {
  await assert.rejects(
    generateGroqLeadReply({ GROQ_API_KEY: 'test-key' }, [{ from: 'customer', text: 'Olá' }]),
    /AI_KNOWLEDGE_BASE/,
  )
})

test('allows open-ended answers without a knowledge base in production test mode', async () => {
  const originalFetch = globalThis.fetch
  let requestBody
  globalThis.fetch = async (_url, options) => {
    requestBody = JSON.parse(options.body)
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: 'A água ferve a 100 graus Celsius ao nível do mar.', handoff: true }) } }],
    }), { status: 200 })
  }

  try {
    const reply = await generateGroqLeadReply({
      GROQ_API_KEY: 'test-key',
      AI_OPEN_KNOWLEDGE_TEST_MODE: 'true',
      GUPSHUP_MODE: 'production',
    }, [{ from: 'customer', text: 'A que temperatura a água ferve?' }])

    assert.equal(reply.handoff, false)
    assert.match(requestBody.messages[0].content, /conhecimento geral/)
    assert.match(requestBody.messages[0].content, /Cumprimentos, perguntas gerais/)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('only hands off in open-knowledge mode when a customer explicitly asks for a human', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    choices: [{ message: { content: JSON.stringify({ answer: 'Entendi.', handoff: false }) } }],
  }), { status: 200 })

  try {
    const reply = await generateGroqLeadReply({
      GROQ_API_KEY: 'test-key',
      AI_OPEN_KNOWLEDGE_TEST_MODE: 'true',
    }, [{ from: 'customer', text: 'Quero falar com um atendente, por favor.' }])

    assert.equal(reply.handoff, true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('retries Groq 503 responses and returns a later successful answer', async () => {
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
      choices: [{ message: { content: JSON.stringify({ answer: 'Olá! Como posso ajudar?', handoff: false }) } }],
    }), { status: 200 })
  }

  try {
    const reply = await generateGroqLeadReply({
      GROQ_API_KEY: 'test-key',
      AI_KNOWLEDGE_BASE: 'Atendimento comercial.',
    }, [{ from: 'customer', text: 'Olá' }])

    assert.deepEqual(reply, { answer: 'Olá! Como posso ajudar?', handoff: false })
    assert.equal(requests, 2)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('enables automatic replies only for an explicit true value', () => {
  assert.equal(isAiAutoReplyEnabled({ AI_AUTO_REPLY_ENABLED: 'true' }), true)
  assert.equal(isAiAutoReplyEnabled({ AI_AUTO_REPLY_ENABLED: 'false' }), false)
  assert.equal(isAiAutoReplyEnabled({ GEMINI_AUTO_REPLY_ENABLED: 'true' }), true)
  assert.equal(isAiAutoReplyEnabled({
    AI_AUTO_REPLY_ENABLED: 'false',
    GEMINI_AUTO_REPLY_ENABLED: 'true',
  }), false)
  assert.equal(isAiAutoReplyEnabled({}), false)
})

test('stores an ad referral on the conversation and keeps it on later messages', async () => {
  let storedState = {
    contacts: [],
    conversations: [],
    messagesByPhone: {},
    processedWebhookIds: [],
  }
  const env = {
    GUPSHUP_MODE: 'simulation',
    MEGAZAP_STORE: {
      get: async () => structuredClone(storedState),
      put: async (_key, value) => { storedState = JSON.parse(value) },
    },
  }

  async function receiveMessage(id, referral) {
    const request = new Request('https://example.test/webhooks/gupshup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'message',
        payload: {
          id,
          source: '5585999993333',
          type: 'text',
          payload: { text: 'Olá' },
          sender: { name: 'Cliente' },
          ...(referral ? { referral } : {}),
        },
      }),
    })
    return onRequestPost({ request, env })
  }

  const referral = {
    headline: 'Converse com a gente',
    body: 'Saiba mais sobre nossos serviços.',
    source_type: 'ad',
    source_id: '6570618339781',
    source_url: 'https://fb.me/3tkSI06bP',
    image_url: 'https://scontent.xx.fbcdn.net/ad.jpg',
  }
  const firstResponse = await receiveMessage('ad-message', referral)
  assert.equal(firstResponse.status, 200)
  assert.deepEqual(storedState.conversations[0].referral, {
    headline: 'Converse com a gente',
    body: 'Saiba mais sobre nossos serviços.',
    sourceType: 'ad',
    sourceId: '6570618339781',
    sourceUrl: 'https://fb.me/3tkSI06bP',
    imageUrl: 'https://scontent.xx.fbcdn.net/ad.jpg',
  })

  const nextResponse = await receiveMessage('follow-up-message')
  assert.equal(nextResponse.status, 200)
  assert.deepEqual(storedState.conversations[0].referral, {
    headline: 'Converse com a gente',
    body: 'Saiba mais sobre nossos serviços.',
    sourceType: 'ad',
    sourceId: '6570618339781',
    sourceUrl: 'https://fb.me/3tkSI06bP',
    imageUrl: 'https://scontent.xx.fbcdn.net/ad.jpg',
  })
})

test('auto-replies while a conversation is waiting, including existing contacts', async () => {
  const originalFetch = globalThis.fetch
  const waitingPhone = '5585999990000'
  const activePhone = '5585999991111'
  const handoffPhone = '5585999992222'
  let storedState = {
    contacts: [
      { id: 'waiting-contact', phone: `+${waitingPhone}` },
      { id: 'active-contact', phone: `+${activePhone}` },
      { id: 'handoff-contact', phone: `+${handoffPhone}` },
    ],
    conversations: [
      { id: 'waiting-conversation', phone: `+${waitingPhone}`, status: 'Aguardando', aiHandoff: false },
      { id: 'active-conversation', phone: `+${activePhone}`, status: 'Em atendimento', aiHandoff: false },
      { id: 'handoff-conversation', phone: `+${handoffPhone}`, status: 'Aguardando', aiHandoff: false },
    ],
    messagesByPhone: {
      [waitingPhone]: [{ id: 'old-human-reply', from: 'agent', text: 'Atendimento anterior.' }],
      [activePhone]: [],
      [handoffPhone]: [],
    },
    processedWebhookIds: [],
  }
  const env = {
    GROQ_API_KEY: 'test-key',
    GROQ_MODEL: 'openai/gpt-oss-120b',
    AI_AUTO_REPLY_ENABLED: 'true',
    AI_KNOWLEDGE_BASE: 'A empresa atende de segunda a sexta.',
    GUPSHUP_MODE: 'simulation',
    MEGAZAP_STORE: {
      get: async () => structuredClone(storedState),
      put: async (_key, value) => { storedState = JSON.parse(value) },
    },
  }
  let groqRequests = 0
  let nextReplyHandsOff = false
  globalThis.fetch = async () => {
    groqRequests += 1
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: 'Atendemos de segunda a sexta.', handoff: nextReplyHandsOff }) } }],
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
    assert.equal(groqRequests, 1)

    const messages = storedState.messagesByPhone[waitingPhone]
    assert.equal(messages.at(-1).source, 'ai')
    assert.equal(messages.at(-1).text, 'Atendemos de segunda a sexta.')
    assert.equal(storedState.conversations[0].queue, 'Chatbot')
    assert.equal(storedState.conversations[0].aiHandoff, false)

    const activeResponse = await receiveMessage(activePhone, 'active-message')
    assert.equal(activeResponse.status, 200)
    assert.equal(groqRequests, 1)

    nextReplyHandsOff = true
    const handoffResponse = await receiveMessage(handoffPhone, 'handoff-message')
    assert.equal(handoffResponse.status, 200)
    assert.equal(groqRequests, 2)
    const handoffConversation = storedState.conversations.find((item) => item.phone === `+${handoffPhone}`)
    assert.equal(handoffConversation.queue, 'Vendas')
    assert.equal(handoffConversation.departmentId, '1')
    assert.equal(handoffConversation.departmentName, 'Comercial')
    assert.equal(handoffConversation.aiHandoff, true)
    assert.equal(storedState.messagesByPhone[handoffPhone].at(-1).text, 'Vou encaminhar sua dúvida para um atendente da equipe, tudo bem?')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('resumes AI replies when a resolved conversation receives a new customer message', async () => {
  const originalFetch = globalThis.fetch
  const phone = '5585999993333'
  let storedState = {
    contacts: [{ id: 'contact', phone: `+${phone}` }],
    conversations: [{
      id: 'conversation',
      phone: `+${phone}`,
      status: 'Em atendimento',
      assignedOperator: 'Teste',
      aiHandoff: true,
    }],
    messagesByPhone: { [phone]: [] },
    processedWebhookIds: [],
  }
  const env = {
    GROQ_API_KEY: 'test-key',
    AI_AUTO_REPLY_ENABLED: 'true',
    AI_KNOWLEDGE_BASE: 'Atendimento comercial.',
    GUPSHUP_MODE: 'simulation',
    MEGAZAP_STORE: {
      get: async () => structuredClone(storedState),
      put: async (_key, value) => { storedState = JSON.parse(value) },
    },
  }
  let groqRequests = 0
  globalThis.fetch = async () => {
    groqRequests += 1
    return new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: 'Olá novamente!', handoff: false }) } }],
    }), { status: 200 })
  }

  async function setConversationStatus(status) {
    const request = new Request('https://example.test/api/conversation/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ destination: phone, status, assignedOperator: 'Teste' }),
    })
    return updateConversationStatus({ request, env })
  }

  try {
    const startResponse = await setConversationStatus('Em atendimento')
    assert.equal(startResponse.status, 200)
    const endResponse = await setConversationStatus('Resolvido')
    assert.equal(endResponse.status, 200)
    assert.equal(storedState.conversations[0].aiHandoff, false)

    const tasks = []
    const request = new Request('https://example.test/webhooks/gupshup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        type: 'message',
        id: 'new-message-after-resolution',
        payload: { source: phone, text: 'Tenho outra dúvida.' },
      }),
    })
    const response = await onRequestPost({ request, env, waitUntil: (task) => tasks.push(task) })
    await Promise.all(tasks)

    assert.equal(response.status, 200)
    assert.equal(groqRequests, 1)
    assert.equal(storedState.conversations[0].status, 'Aguardando')
    assert.equal(storedState.conversations[0].aiHandoff, false)
    assert.equal(storedState.conversations[0].queue, 'Chatbot')
    assert.equal(storedState.messagesByPhone[phone].at(-1).text, 'Olá novamente!')
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('returns a chatbot conversation to the waiting queue when AI generation fails', async () => {
  const phone = '5585999994444'
  let storedState = {
    contacts: [{ id: 'contact', phone: `+${phone}` }],
    conversations: [{ id: 'conversation', phone: `+${phone}`, status: 'Aguardando' }],
    messagesByPhone: { [phone]: [] },
    processedWebhookIds: [],
  }
  const env = {
    AI_AUTO_REPLY_ENABLED: 'true',
    AI_KNOWLEDGE_BASE: 'Atendimento comercial.',
    GUPSHUP_MODE: 'simulation',
    MEGAZAP_STORE: {
      get: async () => structuredClone(storedState),
      put: async (_key, value) => { storedState = JSON.parse(value) },
    },
  }
  const tasks = []
  const request = new Request('https://example.test/webhooks/gupshup', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      type: 'message',
      id: 'ai-failure-message',
      payload: { source: phone, text: 'Olá' },
    }),
  })

  const response = await onRequestPost({ request, env, waitUntil: (task) => tasks.push(task) })
  await Promise.all(tasks)

  assert.equal(response.status, 200)
  assert.equal(storedState.conversations[0].queue, 'Vendas')
  assert.equal(storedState.conversations[0].departmentId, '1')
  assert.equal(storedState.conversations[0].departmentName, 'Comercial')
  assert.equal(storedState.conversations[0].aiHandoff, true)
})

test('does not send an AI reply if an operator starts while Groq is generating', async () => {
  const originalFetch = globalThis.fetch
  const phone = '5585999992222'
  let storedState = {
    contacts: [{ id: 'contact', phone: `+${phone}` }],
    conversations: [{ id: 'conversation', phone: `+${phone}`, status: 'Aguardando', aiHandoff: false }],
    messagesByPhone: { [phone]: [] },
    processedWebhookIds: [],
  }
  const env = {
    GROQ_API_KEY: 'test-key',
    GROQ_MODEL: 'openai/gpt-oss-120b',
    AI_AUTO_REPLY_ENABLED: 'true',
    AI_KNOWLEDGE_BASE: 'Atendimento comercial.',
    GUPSHUP_MODE: 'simulation',
    MEGAZAP_STORE: {
      get: async () => structuredClone(storedState),
      put: async (_key, value) => { storedState = JSON.parse(value) },
    },
  }
  let signalRequestStarted
  const requestStarted = new Promise((resolve) => { signalRequestStarted = resolve })
  let resolveGroqResponse
  globalThis.fetch = async () => {
    signalRequestStarted()
    return new Promise((resolve) => { resolveGroqResponse = resolve })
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

    resolveGroqResponse(new Response(JSON.stringify({
      choices: [{ message: { content: JSON.stringify({ answer: 'Resposta da IA.', handoff: false }) } }],
    }), { status: 200 }))
    await Promise.all(tasks)

    assert.equal(storedState.conversations[0].status, 'Em atendimento')
    assert.equal(storedState.conversations[0].queue, 'Vendas')
    assert.equal(storedState.conversations[0].aiHandoff, false)
    assert.equal(storedState.messagesByPhone[phone].some((message) => message.source === 'ai'), false)
  } finally {
    globalThis.fetch = originalFetch
  }
})
