import assert from 'node:assert/strict'
import bcrypt from 'bcryptjs'
import test from 'node:test'
import {
  onRequestGetSession,
  onRequestPostLogin,
  onRequestPostLogout,
  onRequestPostChangePassword,
  onRequestPostResetUserPassword,
  onRequestPostUsers,
} from '../functions/api/auth.js'

function createDatabase(initialUsers = []) {
  const users = new Map(initialUsers.map((user) => [user.id, user]))
  const sessions = new Map()
  return {
    users,
    sessions,
    prepare(query) {
      const statement = query.replace(/\s+/g, ' ').trim().toLowerCase()
      function bind(values = []) {
        return {
          async first() {
            if (statement.includes('select count(*) as count from users')) return { count: users.size }
            if (statement.includes('from users where email =') || statement.includes('from users where lower(email) =')) {
              return [...users.values()].find((user) => user.email.toLowerCase() === String(values[0]).toLowerCase()) || null
            }
            if (statement.includes('from users where id =')) {
              const user = users.get(values[0])
              return user ? { password_hash: user.password_hash } : null
            }
            if (statement.includes('from user_sessions') && statement.includes('join users')) {
              const session = sessions.get(values[0])
              if (!session || session.expires_at <= values[1]) return null
              const user = users.get(session.user_id)
              return user?.is_active === 1 ? user : null
            }
            return null
          },
          async all() {
            return { results: [...users.values()] }
          },
          async run() {
            if (statement.startsWith('insert into user_sessions')) {
              sessions.set(values[0], {
                token_hash: values[0],
                user_id: values[1],
                expires_at: values[2],
                created_at: values[3],
              })
            } else if (statement.startsWith('insert into users')) {
              const [id, name, email, password_hash, role, , created_at, updated_at] = values
              users.set(id, { id, name, email, password_hash, role, is_active: 1, created_at, updated_at })
            } else if (statement.startsWith('delete from user_sessions')) {
              if (statement.includes('where user_id')) {
                for (const [tokenHash, session] of sessions) {
                  if (session.user_id === values[0]
                    && (!statement.includes('token_hash !=') || tokenHash !== values[1])) {
                    sessions.delete(tokenHash)
                  }
                }
              } else {
                sessions.delete(values[0])
              }
            } else if (statement.startsWith('update users set password_hash')) {
              const [password_hash, updated_at, id] = values
              users.set(id, { ...users.get(id), password_hash, updated_at })
            }
            return { success: true }
          },
        }
      }
      return {
        bind(...values) {
          return bind(values)
        },
        first() {
          return bind().first()
        },
        all() {
          return bind().all()
        },
      }
    },
  }
}

function jsonRequest(url, method, value, headers = {}) {
  return new Request(url, {
    method,
    headers: { 'Content-Type': 'application/json', ...headers },
    body: value === undefined ? undefined : JSON.stringify(value),
  })
}

async function loginAs(DB, email, password) {
  const response = await onRequestPostLogin({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/login', 'POST', { email, password }),
  })
  return {
    response,
    cookie: response.headers.get('Set-Cookie')?.split(';')[0],
  }
}

test('authenticates against the bcrypt hash and revokes sessions on logout', async () => {
  const password = 'safe-password-123'
  const DB = createDatabase([{
    id: 'admin-1',
    name: 'Admin',
    email: 'admin@example.com',
    password_hash: await bcrypt.hash(password, 4),
    role: 'admin',
    is_active: 1,
    created_at: 1,
  }])

  const { response, cookie } = await loginAs(DB, 'ADMIN@example.com', password)
  assert.equal(response.status, 200)
  assert.match(response.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax; Max-Age=/)
  assert.match(response.headers.get('Set-Cookie'), /; Secure/)
  assert.deepEqual((await response.json()).user, {
    id: 'admin-1',
    name: 'Admin',
    email: 'admin@example.com',
    role: 'admin',
    createdAt: 1,
  })

  const sessionRequest = new Request('https://megazap.test/api/auth/session', { headers: { Cookie: cookie } })
  assert.equal((await (await onRequestGetSession({ env: { DB }, request: sessionRequest })).json()).user.id, 'admin-1')

  await onRequestPostLogout({ env: { DB }, request: new Request('https://megazap.test/api/auth/logout', { method: 'POST', headers: { Cookie: cookie } }) })
  assert.equal((await (await onRequestGetSession({ env: { DB }, request: sessionRequest })).json()).user, null)
})

test('rejects invalid credentials with the same response', async () => {
  const DB = createDatabase()
  const response = await onRequestPostLogin({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/login', 'POST', {
      email: 'missing@example.com',
      password: 'some-password-123',
    }),
  })

  assert.equal(response.status, 401)
  assert.deepEqual(await response.json(), { error: 'E-mail ou senha inválidos.' })
})

test('creates a session cookie that expires when the browser closes if remember me is disabled', async () => {
  const password = 'safe-password-123'
  const DB = createDatabase([{
    id: 'user-1',
    name: 'User',
    email: 'user@example.com',
    password_hash: await bcrypt.hash(password, 4),
    role: 'user',
    is_active: 1,
    created_at: 1,
  }])
  const response = await onRequestPostLogin({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/login', 'POST', {
      email: 'user@example.com',
      password,
      rememberMe: false,
    }),
  })

  assert.equal(response.status, 200)
  assert.match(response.headers.get('Set-Cookie'), /HttpOnly; SameSite=Lax; Secure$/)
  assert.doesNotMatch(response.headers.get('Set-Cookie'), /Max-Age=/)
})

test('administrators can create users while other roles cannot', async () => {
  const adminPassword = 'admin-password-123'
  const DB = createDatabase([{
    id: 'admin-1',
    name: 'Admin',
    email: 'admin@example.com',
    password_hash: await bcrypt.hash(adminPassword, 4),
    role: 'admin',
    is_active: 1,
    created_at: 1,
  }])
  const { cookie } = await loginAs(DB, 'admin@example.com', adminPassword)
  const createdResponse = await onRequestPostUsers({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/users', 'POST', {
      name: 'Operador',
      email: 'operator@example.com',
      password: 'op1234',
      role: 'user',
    }, { Cookie: cookie }),
  })
  const created = await createdResponse.json()

  assert.equal(createdResponse.status, 201)
  assert.equal(created.role, 'user')
  assert.equal(await bcrypt.compare('op1234', DB.users.get(created.id).password_hash), true)
  assert.equal(Object.hasOwn(created, 'password_hash'), false)

  const shortPasswordResponse = await onRequestPostUsers({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/users', 'POST', {
      name: 'Outro',
      email: 'short-password@example.com',
      password: '12345',
    }, { Cookie: cookie }),
  })
  assert.equal(shortPasswordResponse.status, 400)

  const { cookie: operatorCookie } = await loginAs(DB, 'operator@example.com', 'op1234')
  const deniedResponse = await onRequestPostUsers({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/users', 'POST', {
      name: 'Outro',
      email: 'other@example.com',
      password: 'other-password-123',
    }, { Cookie: operatorCookie }),
  })
  assert.equal(deniedResponse.status, 403)

  const deniedResetResponse = await onRequestPostResetUserPassword({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/users/password', 'POST', {
      email: 'operator@example.com',
      password: 'new-operator-password-456',
    }, { Cookie: operatorCookie }),
  })
  assert.equal(deniedResetResponse.status, 403)
})

test('administrators can reset a user password and revoke existing sessions', async () => {
  const adminPassword = 'admin-password-123'
  const operatorPassword = 'op1234'
  const DB = createDatabase([
    {
      id: 'admin-1',
      name: 'Admin',
      email: 'admin@example.com',
      password_hash: await bcrypt.hash(adminPassword, 4),
      role: 'admin',
      is_active: 1,
      created_at: 1,
    },
    {
      id: 'operator-1',
      name: 'Operador',
      email: 'operator@example.com',
      password_hash: await bcrypt.hash(operatorPassword, 4),
      role: 'user',
      is_active: 1,
      created_at: 1,
    },
  ])
  const { cookie: adminCookie } = await loginAs(DB, 'admin@example.com', adminPassword)
  const { cookie: operatorCookie } = await loginAs(DB, 'operator@example.com', operatorPassword)
  const resetResponse = await onRequestPostResetUserPassword({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/users/password', 'POST', {
      email: 'OPERATOR@example.com',
      password: 'new123',
    }, { Cookie: adminCookie }),
  })

  assert.equal(resetResponse.status, 200)
  assert.equal(await bcrypt.compare('new123', DB.users.get('operator-1').password_hash), true)
  const shortResetResponse = await onRequestPostResetUserPassword({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/users/password', 'POST', {
      email: 'operator@example.com',
      password: '12345',
    }, { Cookie: adminCookie }),
  })
  assert.equal(shortResetResponse.status, 400)

  const revokedSessionResponse = await onRequestGetSession({
    env: { DB },
    request: new Request('https://megazap.test/api/auth/session', { headers: { Cookie: operatorCookie } }),
  })
  assert.equal((await revokedSessionResponse.json()).user, null)
  assert.equal((await loginAs(DB, 'operator@example.com', 'new123')).response.status, 200)
})

test('users can change their own password while keeping only the current session active', async () => {
  const currentPassword = 'operator-password'
  const DB = createDatabase([{
    id: 'operator-1',
    name: 'Operadora',
    email: 'operator@example.com',
    password_hash: await bcrypt.hash(currentPassword, 4),
    role: 'user',
    is_active: 1,
    created_at: 1,
  }])
  const { cookie: currentCookie } = await loginAs(DB, 'operator@example.com', currentPassword)
  const { cookie: otherCookie } = await loginAs(DB, 'operator@example.com', currentPassword)

  const invalidCurrentPassword = await onRequestPostChangePassword({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/change-password', 'POST', {
      currentPassword: 'wrong-password',
      newPassword: 'new-password',
    }, { Cookie: currentCookie }),
  })
  assert.equal(invalidCurrentPassword.status, 401)

  const response = await onRequestPostChangePassword({
    env: { DB },
    request: jsonRequest('https://megazap.test/api/auth/change-password', 'POST', {
      currentPassword,
      newPassword: 'new-password',
    }, { Cookie: currentCookie }),
  })
  assert.equal(response.status, 200)
  assert.equal(await bcrypt.compare('new-password', DB.users.get('operator-1').password_hash), true)
  assert.equal((await (await onRequestGetSession({
    env: { DB },
    request: new Request('https://megazap.test/api/auth/session', { headers: { Cookie: currentCookie } }),
  })).json()).user.id, 'operator-1')
  assert.equal((await (await onRequestGetSession({
    env: { DB },
    request: new Request('https://megazap.test/api/auth/session', { headers: { Cookie: otherCookie } }),
  })).json()).user, null)
  assert.equal((await loginAs(DB, 'operator@example.com', currentPassword)).response.status, 401)
  assert.equal((await loginAs(DB, 'operator@example.com', 'new-password')).response.status, 200)
})
