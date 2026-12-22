import bcrypt from 'bcryptjs'
import { getDB } from '../_lib/db.js'
import { decryptTenantSecret, encryptTenantSecret } from '../_lib/tenantSecrets.js'
import { errorResponse, json, readPayload, RequestError } from '../_lib/inbox.js'

const featureNames = ['Atendimento', 'CRM', 'Agenda', 'Rotina', 'Tickets']

function requirePlatformAdmin(user) {
  if (!user?.isPlatformAdmin) throw new RequestError(403, 'Apenas o suporte pode gerenciar ambientes.')
}

function getPlatformDB(env, user) {
  requirePlatformAdmin(user)
  return getDB(env, { isPlatformAdmin: true })
}

function createSecret() {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function normalizeFeatures(value) {
  return Object.fromEntries(featureNames.map((name) => [name, value?.[name] === true]))
}

function validateEnvironment(payload) {
  const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
  const ownerName = typeof payload.owner === 'string' ? payload.owner.trim().slice(0, 100) : ''
  const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
  const plan = typeof payload.plan === 'string' ? payload.plan.trim().slice(0, 40) : 'Essencial'
  const monthlyFee = Number(payload.monthly)
  if (!name || !ownerName) throw new RequestError(400, 'Informe o nome do ambiente e do responsável.')
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new RequestError(400, 'Informe um e-mail válido para o responsável.')
  }
  if (!Number.isFinite(monthlyFee) || monthlyFee < 0 || monthlyFee > 10000000) {
    throw new RequestError(400, 'Informe uma mensalidade válida.')
  }
  return { name, ownerName, email, plan, monthlyFee, features: normalizeFeatures(payload.features) }
}

function temporaryPassword() {
  return `Hale-${createSecret().slice(0, 20)}`
}

function getTenantSecretsKey(env, apiKey) {
  const key = typeof env.TENANT_SECRETS_KEY === 'string' ? env.TENANT_SECRETS_KEY : ''
  if (apiKey && key.length < 32) {
    throw new RequestError(503, 'Configure o secret TENANT_SECRETS_KEY no Worker de produção com pelo menos 32 caracteres e publique novamente antes de salvar a API key da Gupshup.')
  }
  return key
}

function environmentResult(row) {
  return {
    id: row.id,
    name: row.name,
    owner: row.owner_name,
    email: row.email,
    plan: row.plan,
    monthly: Number(row.monthly_fee),
    billing: row.billing_status,
    renewal: 'A definir',
    blocked: row.is_blocked,
    features: row.features,
    webhookToken: row.webhook_token,
    gupshupAppId: row.gupshup_app_id || '',
    gupshupSource: row.gupshup_source || '',
    gupshupAppName: row.gupshup_app_name || '',
    hasGupshupApiKey: row.has_gupshup_api_key === true,
    userCount: Number(row.user_count || 0),
  }
}

const environmentSelect = `
  SELECT e.id, e.name, e.owner_name, e.email, e.plan, e.monthly_fee,
    e.billing_status, e.is_blocked, e.features, e.webhook_token,
    e.gupshup_app_id, e.gupshup_source, e.gupshup_app_name,
    (e.gupshup_api_key_encrypted IS NOT NULL) AS has_gupshup_api_key,
    COUNT(u.id)::int AS user_count
  FROM environments e
  LEFT JOIN users u ON u.tenant_id = e.id
`

export async function onRequestGetEnvironments({ env, user }) {
  try {
    const db = getPlatformDB(env, user)
    const result = await db.prepare(`${environmentSelect} GROUP BY e.id ORDER BY e.created_at DESC`).all()
    return json({ environments: result.results.map(environmentResult) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostEnvironment({ env, request, user }) {
  try {
    const db = getPlatformDB(env, user)
    const payload = await readPayload(request)
    const values = validateEnvironment(payload)
    const password = temporaryPassword()
    const passwordHash = await bcrypt.hash(password, 12)
    const encryptionKey = getTenantSecretsKey(env, payload.gupshupApiKey)
    const encryptedApiKey = payload.gupshupApiKey
      ? await encryptTenantSecret(String(payload.gupshupApiKey), encryptionKey)
      : null
    const id = crypto.randomUUID()
    const webhookToken = createSecret()
    const now = Date.now()
    const result = await db.prepare(`
      WITH created_environment AS (
        INSERT INTO environments
          (id, name, owner_name, email, plan, monthly_fee, billing_status, is_blocked,
           features, webhook_token, gupshup_app_id, gupshup_source, gupshup_app_name,
           gupshup_api_key_encrypted, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 'Em dia', FALSE, ?::jsonb, ?, ?, ?, ?, ?, ?, ?)
        RETURNING *
      ), created_user AS (
        INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at, tenant_id)
        SELECT ?, owner_name, email, ?, 'admin', 1, ?, ?, id
        FROM created_environment
        RETURNING id
      )
      SELECT created_environment.*,
        (created_environment.gupshup_api_key_encrypted IS NOT NULL) AS has_gupshup_api_key,
        1 AS user_count
      FROM created_environment CROSS JOIN created_user
    `).bind(
      id, values.name, values.ownerName, values.email, values.plan, values.monthlyFee,
      JSON.stringify(values.features), webhookToken,
      String(payload.gupshupAppId || '').trim(),
      String(payload.gupshupSource || '').trim(),
      String(payload.gupshupAppName || '').trim(),
      encryptedApiKey, now, now,
      crypto.randomUUID(), passwordHash, now, now,
    ).first()
    return json({ environment: environmentResult(result), temporaryPassword: password }, 201)
  } catch (error) {
    if (error?.code === '23505') return json({ error: 'Já existe um usuário com esse e-mail.' }, 409)
    return errorResponse(error)
  }
}

export async function onRequestPutEnvironment({ env, request, user, params }) {
  try {
    const db = getPlatformDB(env, user)
    const payload = await readPayload(request)
    const values = validateEnvironment(payload)
    const key = getTenantSecretsKey(env, payload.gupshupApiKey)
    const encryptedKey = payload.gupshupApiKey
      ? await encryptTenantSecret(String(payload.gupshupApiKey), key)
      : null
    const result = await db.prepare(`
      UPDATE environments SET
        name = ?, owner_name = ?, email = ?, plan = ?, monthly_fee = ?,
        features = ?::jsonb, gupshup_app_id = ?, gupshup_source = ?,
        gupshup_app_name = ?,
        gupshup_api_key_encrypted = CASE
          WHEN ? THEN NULL
          ELSE COALESCE(?::TEXT, gupshup_api_key_encrypted)
        END,
        updated_at = ?
      WHERE id = ?
      RETURNING *, (gupshup_api_key_encrypted IS NOT NULL) AS has_gupshup_api_key
    `).bind(
      values.name, values.ownerName, values.email, values.plan, values.monthlyFee,
      JSON.stringify(values.features),
      String(payload.gupshupAppId || '').trim(),
      String(payload.gupshupSource || '').trim(),
      String(payload.gupshupAppName || '').trim(),
      payload.clearGupshupApiKey === true, encryptedKey, Date.now(), params.id,
    ).first()
    if (!result) throw new RequestError(404, 'Ambiente não encontrado.')
    return json({ environment: environmentResult(result) })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostEnvironmentBlock({ env, request, user, params }) {
  try {
    const db = getPlatformDB(env, user)
    const payload = await readPayload(request)
    const result = await db.prepare(`
      UPDATE environments SET is_blocked = ?, updated_at = ? WHERE id = ? RETURNING id, is_blocked
    `).bind(payload.blocked === true, Date.now(), params.id).first()
    if (!result) throw new RequestError(404, 'Ambiente não encontrado.')
    return json({ id: result.id, blocked: result.is_blocked })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestDeleteEnvironment({ env, user, params }) {
  try {
    const db = getPlatformDB(env, user)
    const environment = await db.prepare('SELECT id FROM environments WHERE id = ?').bind(params.id).first()
    if (!environment) throw new RequestError(404, 'Ambiente não encontrado.')

    // Remova as sessões e os dados do tenant antes do registro protegido por FKs.
    await db.prepare('UPDATE user_sessions SET impersonated_tenant_id = NULL WHERE impersonated_tenant_id = ?')
      .bind(params.id).run()
    await db.prepare('DELETE FROM user_sessions WHERE tenant_id = ?').bind(params.id).run()
    for (const table of [
      'messages', 'conversation_tags', 'conversations', 'tickets', 'deals', 'contacts',
      'companies', 'operators', 'departments', 'queues', 'quick_replies', 'templates',
      'tags', 'app_data', 'announcements',
    ]) {
      await db.prepare(`DELETE FROM ${table} WHERE tenant_id = ?`).bind(params.id).run()
    }
    await db.prepare('DELETE FROM users WHERE tenant_id = ?').bind(params.id).run()
    await db.prepare('DELETE FROM environments WHERE id = ?').bind(params.id).run()
    return json({ deleted: true })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestGetUsers({ env, user }) {
  try {
    const db = getPlatformDB(env, user)
    const result = await db.prepare(`
      SELECT u.id, u.name, u.email, u.role, u.tenant_id, e.name AS environment, e.is_blocked
      FROM users u JOIN environments e ON e.id = u.tenant_id
      ORDER BY e.name, u.name
    `).all()
    return json({
      users: result.results.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role === 'admin' ? 'Administradora' : 'Operador',
        environment: row.environment,
        environmentId: row.tenant_id,
        blocked: row.is_blocked,
      })),
    })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostUser({ env, request, user }) {
  try {
    const db = getPlatformDB(env, user)
    const payload = await readPayload(request)
    const name = typeof payload.name === 'string' ? payload.name.trim().slice(0, 100) : ''
    const email = typeof payload.email === 'string' ? payload.email.trim().toLowerCase() : ''
    const environmentId = typeof payload.environmentId === 'string' ? payload.environmentId : ''
    if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new RequestError(400, 'Informe nome e e-mail válidos.')
    }
    if (!['user', 'admin'].includes(payload.role)) throw new RequestError(400, 'Perfil inválido.')
    const password = temporaryPassword()
    const passwordHash = await bcrypt.hash(password, 12)
    const result = await db.prepare(`
      INSERT INTO users (id, name, email, password_hash, role, is_active, created_at, updated_at, tenant_id)
      SELECT ?, ?, ?, ?, ?, 1, ?, ?, id FROM environments WHERE id = ? RETURNING id, name, email, role, tenant_id
    `).bind(
      crypto.randomUUID(), name, email, passwordHash, payload.role, Date.now(), Date.now(), environmentId,
    ).first()
    if (!result) throw new RequestError(404, 'Ambiente não encontrado.')
    return json({
      user: { id: result.id, name: result.name, email: result.email, role: result.role, environmentId: result.tenant_id },
      temporaryPassword: password,
    }, 201)
  } catch (error) {
    if (error?.code === '23505') return json({ error: 'Já existe um usuário com esse e-mail.' }, 409)
    return errorResponse(error)
  }
}

export async function onRequestPostResetUser({ env, request, user, params }) {
  try {
    const db = getPlatformDB(env, user)
    const payload = await readPayload(request)
    const environmentId = new URL(request.url).searchParams.get('environmentId')
    if (!environmentId) throw new RequestError(400, 'Informe o ambiente do usuário.')
    const password = typeof payload.password === 'string' && payload.password
      ? payload.password
      : temporaryPassword()
    if (new TextEncoder().encode(password).length < 6 || new TextEncoder().encode(password).length > 72) {
      throw new RequestError(400, 'A senha deve ter entre 6 e 72 bytes.')
    }
    const hash = await bcrypt.hash(password, 12)
    const result = await db.prepare(`
      UPDATE users SET password_hash = ?, updated_at = ? WHERE id = ? AND tenant_id = ?
      RETURNING id
    `).bind(hash, Date.now(), params.id, environmentId).first()
    if (!result) throw new RequestError(404, 'Usuário não encontrado.')
    await db.prepare('DELETE FROM user_sessions WHERE user_id = ? AND tenant_id = ?')
      .bind(params.id, environmentId).run()
    return json({ updated: true, temporaryPassword: payload.password ? null : password })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestDeleteUser({ env, request, user, params }) {
  try {
    const db = getPlatformDB(env, user)
    const environmentId = new URL(request.url).searchParams.get('environmentId')
    if (!environmentId) throw new RequestError(400, 'Informe o ambiente do usuário.')
    const target = await db.prepare('SELECT role FROM users WHERE id = ? AND tenant_id = ?')
      .bind(params.id, environmentId).first()
    if (!target) throw new RequestError(404, 'Usuário não encontrado.')
    if (target.role === 'admin') {
      const admins = await db.prepare('SELECT COUNT(*) AS count FROM users WHERE tenant_id = ? AND role = ?')
        .bind(environmentId, 'admin').first()
      if (Number(admins.count) <= 1) throw new RequestError(409, 'O ambiente precisa manter ao menos uma administradora.')
    }
    await db.prepare('DELETE FROM users WHERE id = ? AND tenant_id = ?').bind(params.id, environmentId).run()
    return json({ deleted: true })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostImpersonate({ env, request, user }) {
  try {
    getPlatformDB(env, user)
    const payload = await readPayload(request)
    const db = getDB(env, { isPlatformAdmin: true })
    const token = request.headers.get('Cookie')?.split(';')
      .map((item) => item.trim()).find((item) => item.startsWith('megazap_session='))?.slice('megazap_session='.length)
    if (!token) throw new RequestError(401, 'Faça login para continuar.')
    const tokenHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
    const hash = Array.from(new Uint8Array(tokenHash), (byte) => byte.toString(16).padStart(2, '0')).join('')
    const result = await db.prepare(`
      UPDATE user_sessions SET impersonated_tenant_id = ?
      WHERE token_hash = ? AND user_id IN (SELECT id FROM users WHERE tenant_id IS NULL)
      RETURNING impersonated_tenant_id
    `).bind(payload.environmentId, hash).first()
    if (!result) throw new RequestError(404, 'Ambiente ou sessão de suporte não encontrados.')
    return json({ tenantId: result.impersonated_tenant_id })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestDeleteImpersonation({ env, request, user }) {
  try {
    getPlatformDB(env, user)
    const db = getDB(env, { isPlatformAdmin: true })
    const token = request.headers.get('Cookie')?.split(';')
      .map((item) => item.trim()).find((item) => item.startsWith('megazap_session='))?.slice('megazap_session='.length)
    if (!token) throw new RequestError(401, 'Faça login para continuar.')
    const tokenHash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))
    const hash = Array.from(new Uint8Array(tokenHash), (byte) => byte.toString(16).padStart(2, '0')).join('')
    await db.prepare('UPDATE user_sessions SET impersonated_tenant_id = NULL WHERE token_hash = ?')
      .bind(hash).run()
    return json({ impersonating: false })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestGetAdminAnnouncements({ env, user }) {
  try {
    const db = getPlatformDB(env, user)
    const result = await db.prepare(`
      SELECT a.id, a.title, a.body, a.created_at, e.name AS environment
      FROM announcements a JOIN environments e ON e.id = a.tenant_id
      ORDER BY a.created_at DESC LIMIT 100
    `).all()
    return json({
      announcements: result.results.map((row) => ({
        id: row.id,
        title: row.title,
        body: row.body,
        date: new Date(Number(row.created_at)).toLocaleDateString('pt-BR'),
        audience: row.environment,
        status: 'Publicado',
      })),
    })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostAdminAnnouncement({ env, request, user }) {
  try {
    const db = getPlatformDB(env, user)
    const payload = await readPayload(request)
    const title = typeof payload.title === 'string' ? payload.title.trim().slice(0, 100) : ''
    const body = typeof payload.body === 'string' ? payload.body.trim().slice(0, 5000) : ''
    if (!title || !body) throw new RequestError(400, 'Informe o título e a mensagem do aviso.')
    const targetId = typeof payload.environmentId === 'string' ? payload.environmentId : 'all'
    const targets = targetId === 'all'
      ? await db.prepare('SELECT id FROM environments ORDER BY name').all()
      : await db.prepare('SELECT id FROM environments WHERE id = ?').bind(targetId).all()
    if (!targets.results.length) throw new RequestError(404, 'Nenhum ambiente destinatário foi encontrado.')
    const createdAt = Date.now()
    for (const target of targets.results) {
      await getDB(env, { tenantId: target.id, isPlatformAdmin: true })
        .prepare('INSERT INTO announcements (id, title, body, created_at, created_by) VALUES (?, ?, ?, ?, ?)')
        .bind(crypto.randomUUID(), title, body, createdAt, user.email)
        .run()
    }
    return json({ published: true, recipients: targets.results.length }, 201)
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestGetTenantAnnouncements({ env }) {
  try {
    const db = getDB(env)
    const result = await db.prepare(`
      SELECT id, title, body, created_at FROM announcements ORDER BY created_at DESC LIMIT 20
    `).all()
    return json({ announcements: result.results })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function resolveWebhookTenant(env, webhookToken) {
  if (!webhookToken) return null
  const db = getDB(env, { webhookLookup: true })
  return db.prepare(`
    SELECT id, gupshup_app_id, gupshup_source, gupshup_app_name, gupshup_api_key_encrypted, is_blocked
    FROM environments WHERE webhook_token = ?
  `).bind(webhookToken).first()
}

export async function loadTenantRuntime(env, tenantId, { allowBlocked = false } = {}) {
  if (!tenantId) throw new RequestError(403, 'Selecione um ambiente para continuar.')
  const db = getDB(env, { tenantId })
  const environment = await db.prepare(`
    SELECT id, gupshup_app_id, gupshup_source, gupshup_app_name,
      gupshup_api_key_encrypted, is_blocked, features
    FROM environments WHERE id = ?
  `).bind(tenantId).first()
  if (!environment) throw new RequestError(403, 'O ambiente não está disponível.')
  if (environment.is_blocked && !allowBlocked) throw new RequestError(403, 'O acesso deste ambiente está bloqueado.')
  const apiKey = environment.gupshup_api_key_encrypted
    ? await decryptTenantSecret(environment.gupshup_api_key_encrypted, env.TENANT_SECRETS_KEY)
    : ''
  return {
    ...env,
    DATABASE_TENANT_ID: tenantId,
    GUPSHUP_APP_ID: environment.gupshup_app_id || '',
    GUPSHUP_SOURCE: environment.gupshup_source || '',
    GUPSHUP_APP_NAME: environment.gupshup_app_name || '',
    GUPSHUP_API_KEY: apiKey,
    TENANT_FEATURES: environment.features,
  }
}
