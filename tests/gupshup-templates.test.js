import assert from 'node:assert/strict'
import test from 'node:test'
import { fetchGupshupTemplates } from '../functions/_lib/inbox.js'

test('fetches and normalizes approved templates using the configured Gupshup app ID', async () => {
  const originalFetch = globalThis.fetch
  let requestUrl
  let requestOptions
  globalThis.fetch = async (url, options) => {
    requestUrl = url
    requestOptions = options
    return new Response(JSON.stringify({
      status: 'success',
      templates: [{
        id: 'template-id',
        elementName: 'welcome_message',
        status: 'APPROVED',
        category: 'MARKETING',
        languageCode: 'pt_BR',
        data: 'Olá, {{1}}!',
      }],
    }), { status: 200 })
  }

  try {
    const templates = await fetchGupshupTemplates({
      GUPSHUP_API_KEY: 'test-key',
      GUPSHUP_APP_ID: 'configured-app-id',
    })

    assert.equal(requestUrl, 'https://api.gupshup.io/wa/app/configured-app-id/template')
    assert.equal(requestOptions.method, 'GET')
    assert.equal(requestOptions.headers.apikey, 'test-key')
    assert.deepEqual(templates, [{
      id: 'template-id',
      name: 'welcome_message',
      gupshupId: 'template-id',
      category: 'MARKETING',
      language: 'Português (BR)',
      status: 'Aprovado',
      message: 'Olá, {{1}}!',
    }])
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('reports Gupshup API errors instead of treating them as an empty template list', async () => {
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => new Response(JSON.stringify({
    status: 'error',
    message: 'Authentication Failed',
  }), { status: 200 })

  try {
    await assert.rejects(
      fetchGupshupTemplates({ GUPSHUP_API_KEY: 'test-key' }),
      (error) => error.status === 502 && /Authentication Failed/.test(error.message),
    )
  } finally {
    globalThis.fetch = originalFetch
  }
})
