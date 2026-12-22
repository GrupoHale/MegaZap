import bcrypt from 'bcryptjs'
import { errorResponse, json, readPayload, RequestError } from '../_lib/inbox.js'
import { getDB } from '../_lib/db.js'

const SESSION_COOKIE = 'megazap_session'
const SUPER_ADMIN_EMAIL = 'suporte@grupohale.com.br'
const SESSION_TTL_SECONDS = 60 * 60 * 12
const SESSION_TTL_MS = SESSION_TTL_SECONDS * 1000

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    createdAt: user.created_at,
    tenantId: user.tenantId ?? user.tenant_id ?? null,
    tenantName: user.tenant_name ?? null,
    expiresAt: user.session_expires_at ?? user.expires_at ?? null,
    isPlatformAdmin: Boolean(user.isPlatformAdmin),
    impersonating: Boolean(user.impersonating),
    features: user.features || null,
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
  if (!token) return null

  const db = getDB(env, { authLookup: true })
  const tokenHash = await hashToken(token)
  const now = Date.now()
  const session = await db.prepare(`
    SELECT users.id, users.name, users.email, users.role, users.created_at,
      users.tenant_id, user_sessions.impersonated_tenant_id, user_sessions.expires_at,
      user_sessions.created_at + ${SESSION_TTL_MS} AS session_expires_at, environments.is_blocked,
      environments.features, environments.name AS tenant_name
    FROM user_sessions
    JOIN users ON users.id = user_sessions.user_id
    LEFT JOIN environments ON environments.id = COALESCE(users.tenant_id, user_sessions.impersonated_tenant_id)
    WHERE user_sessions.token_hash = ? AND user_sessions.expires_at > ?
      AND user_sessions.created_at > ? AND users.is_active = 1
  `).bind(tokenHash, now, now - SESSION_TTL_MS).first()

  if (!session) return null
  const isPlatformAdmin = session.email?.trim().toLowerCase() === SUPER_ADMIN_EMAIL
    && session.role === 'admin'
    && session.tenant_id === null
  if (session.is_blocked && !isPlatformAdmin) {
    throw new RequestError(403, 'Acesso restrito, entre em contato com o suporte.')
  }
  if (!isPlatformAdmin && !session.tenant_id) return null
  return publicUser({
    ...session,
    tenantId: isPlatformAdmin
      ? session.impersonated_tenant_id
      : session.tenant_id,
    isPlatformAdmin,
    impersonating: isPlatformAdmin && Boolean(session.impersonated_tenant_id),
  })
}

export async function onRequestGetSession({ env, request }) {
  try {
    const db = getDB(env, { authLookup: true })
    const user = await getAuthenticatedUser(request, env)
    if (user) return json({ user, setupRequired: false })

    const result = await db.prepare('SELECT COUNT(*) AS count FROM users').first()
    return json({ user: null, setupRequired: Number(result?.count || 0) === 0 })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostLogin({ env, request }) {
  try {
    const db = getDB(env, { authLookup: true })
    const payload = await readPayload(request)
    const email = normalizeEmail(payload.email)
    const password = typeof payload.password === 'string' ? payload.password : ''
    if (!isValidEmail(email) || !password || new TextEncoder().encode(password).length > 72) {
      return json({ error: 'E-mail ou senha inválidos.' }, 401)
    }

    const user = await db.prepare(`
      SELECT users.id, users.name, users.email, users.password_hash, users.role,
        users.is_active, users.created_at, users.tenant_id, environments.is_blocked,
        environments.features, environments.name AS tenant_name
      FROM users
      LEFT JOIN environments ON environments.id = users.tenant_id
      WHERE LOWER(users.email) = LOWER(?)
    `).bind(email).first()
    const passwordMatches = await bcrypt.compare(password, user?.password_hash || '$2b$12$wxzZ/LGEWz1WbOKJ1wm1AOjd/c9sKpsJbARqj7r0resnG9Ivl3KOa')
    const isPlatformAdmin = email === SUPER_ADMIN_EMAIL && user?.role === 'admin' && user?.tenant_id === null
    if (!user || user.is_active !== 1 || !passwordMatches
      || (!isPlatformAdmin && !user.tenant_id)) {
      return json({ error: 'E-mail ou senha inválidos.' }, 401)
    }
    if (!isPlatformAdmin && user.is_blocked) {
      return json({ error: 'Acesso restrito, entre em contato com o suporte.' }, 403)
    }

    const token = createSessionToken()
    const now = Date.now()
    const sessionDB = getDB(env, {
      tenantId: user.tenant_id,
      isPlatformAdmin,
    })
    await sessionDB.prepare('DELETE FROM user_sessions WHERE expires_at <= ?').bind(now).run()
    const expiresAt = now + SESSION_TTL_MS
    await sessionDB.prepare(`
      INSERT INTO user_sessions (token_hash, user_id, expires_at, created_at, tenant_id)
      VALUES (?, ?, ?, ?, ?)
    `).bind(await hashToken(token), user.id, expiresAt, now, user.tenant_id).run()

    return responseWithCookie(
      { user: publicUser({
        ...user,
        tenantId: user.tenant_id,
        expires_at: expiresAt,
        isPlatformAdmin,
        features: user.features,
      }) },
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
    if (token && (env.DATABASE_URL || env.DB)) {
      await getDB(env, { authLookup: true }).prepare('DELETE FROM user_sessions WHERE token_hash = ?').bind(await hashToken(token)).run()
    }
    return responseWithCookie({ loggedOut: true }, request, '', 0)
  } catch (error) {
    return errorResponse(error)
  }
}

async function requireTenantAdministrator(request, env) {
  const user = await getAuthenticatedUser(request, env)
  if (!user) throw new RequestError(401, 'Faça login para continuar.')
  if (!user.tenantId) throw new RequestError(403, 'Selecione um ambiente antes de gerenciar usuários.')
  if (user.role !== 'admin') throw new RequestError(403, 'Apenas administradores podem gerenciar usuários.')
  return user
}

export async function onRequestPostUsers({ env, request }) {
  try {
    const user = await requireTenantAdministrator(request, env)
    const db = getDB(env, { tenantId: user.tenantId, isPlatformAdmin: user.isPlatformAdmin })
    const payload = await readPayload(request)
    const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
    const email = normalizeEmail(payload.email)
    const password = typeof payload.password === 'string' ? payload.password : ''
    const role = payload.role || 'user'

    if (!name) throw new RequestError(400, 'Informe o nome do usuário.')
    if (!isValidEmail(email)) throw new RequestError(400, 'Informe um e-mail válido.')
    if (!isValidPassword(password)) throw new RequestError(400, 'A senha deve ter pelo menos 6 caracteres e no máximo 72 bytes.')
    if (!['admin', 'user'].includes(role)) throw new RequestError(400, 'Perfil de usuário inválido.')

    const existing = await db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').bind(email).first()
    if (existing) throw new RequestError(409, 'Já existe um usuário com esse e-mail.')

    const id = crypto.randomUUID()
    const now = Date.now()
    const passwordHash = await bcrypt.hash(password, 12)
    await db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at, tenant_id)
      VALUES (?, ?, ?, ?, ?, 1, ?, ?, ?)
    `).bind(id, name, email, passwordHash, role, now, now, user.tenantId).run()

    return json({
      id,
      name,
      email,
      role,
      createdAt: now,
    }, 201)
  } catch (error) {
    if (error?.code === '23505' || /UNIQUE constraint failed:\s*users\.email/i.test(error?.message || '')) {
      return json({ error: 'Já existe um usuário com esse e-mail.' }, 409)
    }
    return errorResponse(error)
  }
}

export async function onRequestPostResetUserPassword({ env, request }) {
  try {
    const administrator = await requireTenantAdministrator(request, env)
    const db = getDB(env, { tenantId: administrator.tenantId, isPlatformAdmin: administrator.isPlatformAdmin })
    const payload = await readPayload(request)
    const email = normalizeEmail(payload.email)
    const password = typeof payload.password === 'string' ? payload.password : ''

    if (!isValidEmail(email)) throw new RequestError(400, 'Informe um e-mail válido.')
    if (!isValidPassword(password)) throw new RequestError(400, 'A senha deve ter pelo menos 6 caracteres e no máximo 72 bytes.')

    const user = await db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').bind(email).first()
    if (!user) throw new RequestError(404, 'Não existe uma conta de acesso para este operador.')

    const passwordHash = await bcrypt.hash(password, 12)
    const now = Date.now()
    await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(passwordHash, now, user.id)
      .run()
    await db.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind(user.id).run()

    return json({ updated: true })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostChangePassword({ env, request }) {
  try {
    const user = await getAuthenticatedUser(request, env)
    if (!user) throw new RequestError(401, 'Faça login para continuar.')
    const db = getDB(env, { tenantId: user.tenantId, isPlatformAdmin: user.isPlatformAdmin })

    const payload = await readPayload(request)
    const currentPassword = typeof payload.currentPassword === 'string' ? payload.currentPassword : ''
    const newPassword = typeof payload.newPassword === 'string' ? payload.newPassword : ''
    if (!isValidPassword(newPassword)) {
      throw new RequestError(400, 'A nova senha deve ter pelo menos 6 caracteres e no máximo 72 bytes.')
    }

    const currentPasswordBytes = new TextEncoder().encode(currentPassword).length
    const account = await db.prepare('SELECT password_hash FROM users WHERE id = ?').bind(user.id).first()
    const currentPasswordMatches = currentPasswordBytes <= 72
      && await bcrypt.compare(currentPassword, account?.password_hash || '$2b$12$wxzZ/LGEWz1WbOKJ1wm1AOjd/c9sKpsJbARqj7r0resnG9Ivl3KOa')
    if (!currentPasswordMatches) throw new RequestError(401, 'A senha atual está incorreta.')

    const passwordHash = await bcrypt.hash(newPassword, 12)
    const now = Date.now()
    await db.prepare('UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ?')
      .bind(passwordHash, now, user.id)
      .run()
    const currentTokenHash = await hashToken(getSessionToken(request))
    await db.prepare('DELETE FROM user_sessions WHERE user_id = ? AND token_hash != ?')
      .bind(user.id, currentTokenHash)
      .run()

    return json({ updated: true })
  } catch (error) {
    return errorResponse(error)
  }
}
