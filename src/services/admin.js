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
    throw new Error('Não foi possível conectar ao painel administrativo.')
  }

  let result
  try {
    result = await response.json()
  } catch {
    throw new Error('O servidor administrativo retornou uma resposta inválida.')
  }
  if (!response.ok) throw new Error(result.error || `A requisição falhou (HTTP ${response.status}).`)
  return result
}

export async function fetchAdminData() {
  const [environments, users, announcements] = await Promise.all([
    request('/api/admin/environments'),
    request('/api/admin/users'),
    request('/api/admin/announcements'),
  ])
  return {
    environments: environments.environments,
    users: users.users,
    announcements: announcements.announcements,
  }
}

export function saveEnvironment(environment, id = null) {
  return request(id ? `/api/admin/environments/${encodeURIComponent(id)}` : '/api/admin/environments', {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(environment),
  })
}

export function setEnvironmentBlocked(id, blocked) {
  return request(`/api/admin/environments/${encodeURIComponent(id)}/block`, {
    method: 'POST',
    body: JSON.stringify({ blocked }),
  })
}

export function deleteEnvironment(id) {
  return request(`/api/admin/environments/${encodeURIComponent(id)}`, { method: 'DELETE' })
}

export function rotateEnvironmentWebhook(id) {
  return request(`/api/admin/environments/${encodeURIComponent(id)}/webhook`, { method: 'POST' })
}

export function createEnvironmentUser(user) {
  return request('/api/admin/users', { method: 'POST', body: JSON.stringify(user) })
}

export function resetEnvironmentUserPassword(user, password) {
  const query = new URLSearchParams({ environmentId: user.environmentId })
  return request(`/api/admin/users/${encodeURIComponent(user.id)}/password?${query}`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  })
}

export function deleteEnvironmentUser(user) {
  const query = new URLSearchParams({ environmentId: user.environmentId })
  return request(`/api/admin/users/${encodeURIComponent(user.id)}?${query}`, { method: 'DELETE' })
}

export function impersonateEnvironment(environmentId) {
  return request('/api/admin/impersonate', {
    method: 'POST',
    body: JSON.stringify({ environmentId }),
  })
}

export function stopImpersonatingEnvironment() {
  return request('/api/admin/impersonate', { method: 'DELETE' })
}

export function publishAdminAnnouncement(announcement, id = null) {
  return request(id ? `/api/admin/announcements/${encodeURIComponent(id)}` : '/api/admin/announcements', {
    method: id ? 'PUT' : 'POST',
    body: JSON.stringify(announcement),
  })
}

export function setAdminAnnouncementActive(id, active) {
  return request(`/api/admin/announcements/${encodeURIComponent(id)}/active`, {
    method: 'POST',
    body: JSON.stringify({ active }),
  })
}

export function deleteAdminAnnouncement(id) {
  return request(`/api/admin/announcements/${encodeURIComponent(id)}`, { method: 'DELETE' })
}
