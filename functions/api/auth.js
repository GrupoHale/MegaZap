import bcrypt from 'bcryptjs'
import { errorResponse, json, readPayload, RequestError } from '../_lib/inbox.js'

const SESSION_COOKIE = 'megazap_session'
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.created_at,
  }
}

function getSessionToken(request) {
  const cookie = request.headers.get('Cookie') || ''
  const pair = cookie.split(';').map((part) => part.trim()).find((part) => part.startsWith(`${SESSION_COOKIE}=`))
  return pair ? pair.slice(SESSION_COOKIE.length + 1) : ''
}

async function hashToken(token) {
  const bytes = new TextEncoder().encode(token)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function createSessionToken() {
  const bytes = new Uint8Array(32)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function responseWithCookie(data, request, token, maxAge = SESSION_TTL_SECONDS) {
  const response = json(data)
  const headers = new Headers(response.headers)
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  const persistence = maxAge === null ? '' : `; Max-Age=${maxAge}`
  headers.append('Set-Cookie', `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax${persistence}${secure}`)
  return new Response(response.body, { status: response.status, headers })
}

function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

function isValidEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
}

function isValidPassword(password) {
  return Array.from(password).length >= 6
    && new TextEncoder().encode(password).length <= 72
}

export async function getAuthenticatedUser(request, env) {
  const token = getSessionToken(request)
  if (!token || !env.DB) return null

  const tokenHash = await hashToken(token)
  const now = Date.now()
  const session = await env.DB.prepare(`
    SELECT users.id, users.name, users.email, users.role, users.created_at
    FROM user_sessions
    JOIN users ON users.id = user_sessions.user_id
    WHERE user_sessions.token_hash = ? AND user_sessions.expires_at > ? AND users.is_active = 1
  `).bind(tokenHash, now).first()

  return session ? publicUser(session) : null
}

export async function onRequestGetSession({ env, request }) {
  try {
    if (!env.DB) throw new Error('D1 binding "DB" não configurado.')
    const user = await getAuthenticatedUser(request, env)
    if (user) return json({ user, setupRequired: false })

    const result = await env.DB.prepare('SELECT COUNT(*) AS count FROM users').first()
    return json({ user: null, setupRequired: Number(result?.count || 0) === 0 })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostLogin({ env, request }) {
  try {
    if (!env.DB) throw new Error('D1 binding "DB" não configurado.')
    const payload = await readPayload(request)
    const email = normalizeEmail(payload.email)
    const password = typeof payload.password === 'string' ? payload.password : ''
    if (!isValidEmail(email) || !password || new TextEncoder().encode(password).length > 72) {
      return json({ error: 'E-mail ou senha inválidos.' }, 401)
    }

    const user = await env.DB.prepare(`
      SELECT id, name, email, password_hash, role, is_active, created_at
      FROM users WHERE email = ? COLLATE NOCASE
    `).bind(email).first()
    const passwordMatches = await bcrypt.compare(password, user?.password_hash || '$2b$12$wxzZ/LGEWz1WbOKJ1wm1AOjd/c9sKpsJbARqj7r0resnG9Ivl3KOa')
    if (!user || user.is_active !== 1 || !passwordMatches) {
      return json({ error: 'E-mail ou senha inválidos.' }, 401)
    }

    const token = createSessionToken()
    const now = Date.now()
    await env.DB.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').bind(now).run()
    await env.DB.prepare(`
      INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at)
      VALUES (?, ?, ?, ?)
    `).bind(await hashToken(token), user.id, now + SESSION_TTL_MS, now).run()

    return responseWithCookie(
      { user: publicUser(user) },
      request,
      token,
      payload.rememberMe === false ? null : SESSION_TTL_SECONDS,
    )
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostLogout({ env, request }) {
  try {
    const token = getSessionToken(request)
    if (token && env.DB) {
      await env.DB.prepare('DELETE FROM user_sessions WHERE token_hash = ?').bind(await hashToken(token)).run()
    }
    return responseWithCookie({ loggedOut: true }, request, '', 0)
  } catch (error) {
    return errorResponse(error)
  }
}

async function requireAdministrator(request, env) {
  const user = await getAuthenticatedUser(request, env)
  if (!user) throw new RequestError(401, 'Faça login para continuar.')
  if (user.role !== 'admin') throw new RequestError(403, 'Apenas administradores podem gerenciar usuários.')
  return user
}

export async function onRequestPostUsers({ env, request }) {
  try {
    if (!env.DB) throw new Error('D1 binding "DB" não configurado.')
    await requireAdministrator(request, env)
    const payload = await readPayload(request)
    const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
    const email = normalizeEmail(payload.email)
    const password = typeof payload.password === 'string' ? payload.password : ''
    const role = payload.role || 'user'

    if (!name) throw new RequestError(400, 'Informe o nome do usuário.')
    if (!isValidEmail(email)) throw new RequestError(400, 'Informe um e-mail válido.')
    if (!isValidPassword(password)) throw new RequestError(400, 'A senha deve ter pelo menos 6 caracteres e no máximo 72 bytes.')
    if (!['admin', 'user'].includes(role)) throw new RequestError(400, 'Perfil de usuário inválido.')

    const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').bind(email).first()
    if (existing) throw new RequestError(409, 'Já existe um usuário com esse e-mail.')

    const id = crypto.randomUUID()
    const now = Date.now()
    const passwordHash = await bcrypt.hash(password, 12)
    await env.DB.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?)
    `).bind(id, name, email, passwordHash, role, now, now).run()

    return json({
      id,
      name,
      email,
      role,
      createdAt: now,
    }, 201)
  } catch (error) {
    if (/UNIQUE constraint failed:\s*users\.email/i.test(error?.message || '')) {
      return json({ error: 'Já existe um usuário com esse e-mail.' }, 409)
    }
    return errorResponse(error)
  }
}

export async function onRequestPostResetUserPassword({ env, request }) {
  try {
    if (!env.DB) throw new Error('D1 binding "DB" não configurado.')
    await requireAdministrator(request, env)
    const payload = await readPayload(request)
    const email = normalizeEmail(payload.email)
    const password = typeof payload.password === 'string' ? payload.password : ''

    if (!isValidEmail(email)) throw new RequestError(400, 'Informe um e-mail válido.')
    if (!isValidPassword(password)) throw new RequestError(400, 'A senha deve ter pelo menos 6 caracteres e no máximo 72 bytes.')

    const user = await env.DB.prepare('SELECT id FROM users WHERE email = ? COLLATE NOCASE').bind(email).first()
    if (!user) throw new RequestError(404, 'Não existe uma conta de acesso para este operador.')

    const passwordHash = await bcrypt.hash(password, 12)
    const now = Date.now()
    await env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(passwordHash, now, user.id)
      .run()
    await env.DB.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind(user.id).run()

    return json({ updated: true })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostChangePassword({ env, request }) {
  try {
    if (!env.DB) throw new Error('D1 binding "DB" não configurado.')
    const user = await getAuthenticatedUser(request, env)
    if (!user) throw new RequestError(401, 'Faça login para continuar.')

    const payload = await readPayload(request)
    const currentPassword = typeof payload.currentPassword === 'string' ? payload.currentPassword : ''
    const newPassword = typeof payload.newPassword === 'string' ? payload.newPassword : ''
    if (!isValidPassword(newPassword)) {
      throw new RequestError(400, 'A nova senha deve ter pelo menos 6 caracteres e no máximo 72 bytes.')
    }

    const currentPasswordBytes = new TextEncoder().encode(currentPassword).length
    const account = await env.DB.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first()
    const currentPasswordMatches = currentPasswordBytes <= 72
      && await bcrypt.compare(currentPassword, account?.password_hash || '$2b$12$wxzZ/LGEWz1WbOKJ1wm1AOjd/c9sKpsJbARqj7r0resnG9Ivl3KOa')
    if (!currentPasswordMatches) throw new RequestError(401, 'A senha atual está incorreta.')

    const passwordHash = await bcrypt.hash(newPassword, 12)
    const now = Date.now()
    await env.DB.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(passwordHash, now, user.id)
      .run()
    const currentTokenHash = await hashToken(getSessionToken(request))
    await env.DB.prepare('DELETE FROM user_sessions WHERE user_id = ? AND token_hash != ?')
      .bind(user.id, currentTokenHash)
      .run()

    return json({ updated: true })
  } catch (error) {
    return errorResponse(error)
  }
}
