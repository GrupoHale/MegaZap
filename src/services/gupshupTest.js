async function requestJson(path, options) {
  let response
  try {
    response = await fetch(path, options)
  } catch {
    throw new Error('Servidor de teste indisponível. Inicie-o com npm run api.')
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('O servidor de teste retornou uma resposta inválida.')
  }

  if (!response.ok) {
    throw new Error(result.error || `A requisição falhou (HTTP ${response.status}).`)
  }

  return result
}

export function fetchTestInbox() {
  return requestJson('/api/inbox')
}

export function sendTestMessage({ destination, name, text }) {
  return requestJson('/api/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination, name, text }),
  })
}

export function sendTemplateMessage({ destination, name, templateId, params, previewText, postbackTexts }) {
  return requestJson('/api/template-messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination, name, templateId, params, previewText, postbackTexts }),
  })
}

export function updateConversationStatus({ destination, status, assignedOperator }) {
  return requestJson('/api/conversation/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination, status, assignedOperator }),
  })
}

export function fetchGupshupTemplates() {
  return requestJson('/api/templates')
}

export function setChatAiStatus({ destination, enabled }) {
  return requestJson('/api/ai/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination, enabled }),
  })
}
