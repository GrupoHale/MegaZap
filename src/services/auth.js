async function request(path, options = {}) {
  let response
  try {
    response = await fetch(path, {
      ...options,
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...options.headers,
      },
    })
  } catch {
    throw new Error('Não foi possível conectar ao servidor de autenticação.')
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('O servidor de autenticação retornou uma resposta inválida.')
  }
  if (!response.ok) throw new Error(result.error || `A requisição falhou (HTTP ${response.status}).`)
  return result
}

export function getSession() {
  return request('/api/auth/session')
}

export function login(credentials) {
  return request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify(credentials),
  })
}

export function logout() {
  return request('/api/auth/logout', { method: 'POST' })
}

export function createUser(user) {
  return request('/api/auth/users', {
    method: 'POST',
    body: JSON.stringify(user),
  })
}

export function resetUserPassword(credentials) {
  return request('/api/auth/users/password', {
    method: 'POST',
    body: JSON.stringify(credentials),
  })
}

export function changeOwnPassword(credentials) {
  return request('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify(credentials),
  })
}
