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

export function sendTestMessage({ destination, name, text, operatorName, source }) {
  return requestJson('/api/messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination, name, text, operatorName, source }),
  })
}

export function sendMediaMessage({ destination, name, caption, file, operatorName }) {
  const form = new FormData()
  form.set('destination', destination)
  form.set('name', name)
  form.set('caption', caption)
  if (operatorName) form.set('operatorName', operatorName)
  form.set('file', file)
  return requestJson('/api/media-messages', { method: 'POST', body: form })
}

export function sendTemplateMessage({ destination, name, templateId, params, previewText, postbackTexts, operatorName }) {
  return requestJson('/api/template-messages', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ destination, name, templateId, params, previewText, postbackTexts, operatorName }),
  })
}

export function updateConversationStatus({
  destination,
  status,
  assignedOperator,
  operatorName,
  queue,
  departmentId,
  departmentName,
  name,
}) {
  return requestJson('/api/conversation/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      destination,
      status,
      assignedOperator,
      operatorName,
      queue,
      departmentId,
      departmentName,
      name,
    }),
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
