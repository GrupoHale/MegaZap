import { json, errorResponse, readPayload } from '../_lib/inbox.js'
import { getDB } from '../_lib/db.js'

// Simple session storage (in production, use KV or Durable Object)
const sessions = new Map()

function generateToken() {
  return crypto.randomUUID()
}

function createSession(user) {
  const token = generateToken()
  sessions.set(token, { user, createdAt: Date.now() })
  return token
}

function getSession(token) {
  return sessions.get(token)
}

function deleteSession(token) {
  sessions.delete(token)
}

export async function onRequestPostLogin({ env, request }) {
  try {
    const db = getDB(env)
    const payload = await readPayload(request)
    const { email, password } = payload

    if (!email || !password) {
      return json({ error: 'E-mail e senha são obrigatórios' }, 400)
    }

    // Buscar operador por email
    const operators = await db.getOperators(false)
    const operator = (operators.results || operators).find(op => op.email === email)

    if (!operator) {
      return json({ error: 'Credenciais inválidas' }, 401)
    }

    // Em produção, verificar hash da senha. Por enquanto, aceita qualquer senha se o operador existe
    if (!operator.is_active) {
      return json({ error: 'Usuário desativado' }, 403)
    }

    const token = createSession({
      id: operator.id,
      name: operator.name,
      email: operator.email,
      role: operator.role || 'Operador',
      department_id: operator.department_id,
      initials: operator.name.split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase(),
      color: 'blue'
    })

    return json({
      token,
      user: {
        id: operator.id,
        name: operator.name,
        email: operator.email,
        role: operator.role || 'Operador',
        department_id: operator.department_id,
        initials: operator.name.split(/\s+/).map(p => p[0]).slice(0, 2).join('').toUpperCase(),
        color: 'blue'
      }
    })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestPostLogout({ env, request }) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.slice(7)
      deleteSession(token)
    }
    return json({ success: true })
  } catch (error) {
    return errorResponse(error)
  }
}

export async function onRequestGetMe({ env, request }) {
  try {
    const authHeader = request.headers.get('Authorization')
    if (!authHeader?.startsWith('Bearer ')) {
      return json({ error: 'Não autenticado' }, 401)
    }
    const token = authHeader.slice(7)
    const session = getSession(token)
    if (!session) {
      return json({ error: 'Sessão expirada' }, 401)
    }
    return json({ user: session.user })
  } catch (error) {
    return errorResponse(error)
  }
}

// Middleware helper para verificar autenticação
export function requireAuth(request) {
  const authHeader = request.headers.get('Authorization')
  if (!authHeader?.startsWith('Bearer ')) {
    return null
  }
  const token = authHeader.slice(7)
  return getSession(token)
}