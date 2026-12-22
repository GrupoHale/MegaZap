import { neon } from '@neondatabase/serverless'

const APP_SCHEMA = 'megazap'
const APP_TABLES = [
  'app_data',
  'announcements',
  'companies',
  'contacts',
  'conversation_tags',
  'conversations',
  'deals',
  'departments',
  'messages',
  'operators',
  'queues',
  'quick_replies',
  'tags',
  'templates',
  'tickets',
  'user_sessions',
  'users',
]
const TENANT_TABLES = new Set([
  'app_data',
  'announcements',
  'companies',
  'contacts',
  'conversation_tags',
  'conversations',
  'deals',
  'departments',
  'messages',
  'operators',
  'queues',
  'quick_replies',
  'tags',
  'templates',
  'tickets',
])
const CENTRAL_TABLES = new Set(['environments', 'user_sessions', 'users'])
const relationPattern = new RegExp(
  `\\b(FROM|JOIN|UPDATE|INTO)\\s+(${[...APP_TABLES, ...CENTRAL_TABLES].join('|')})\\b`,
  'gi',
)

function injectTenantOnInsert(statement, parameters, tenantId) {
  const match = statement.match(
    /^\s*(INSERT\s+INTO\s+"megazap"\.(\w+)\s*)\(([^)]+)\)(\s*VALUES\s*)\(([^)]+)\)/i,
  )
  if (!match || !TENANT_TABLES.has(match[2].toLowerCase())) return { statement, parameters }
  if (/(?:^|,)\s*tenant_id\s*(?:,|$)/i.test(match[3])) return { statement, parameters }

  const tenantParameter = `$${parameters.length + 1}`
  const injected = `${match[1]}(${match[3]}, tenant_id)${match[4]}(${match[5]}, ${tenantParameter})`
  return {
    statement: statement.replace(match[0], injected),
    parameters: [...parameters, tenantId],
  }
}

export function translatePostgresQuery(statement) {
  const scopedStatement = statement.replace(relationPattern, (_, keyword, table) => {
    const tableName = table.toLowerCase()
    return `${keyword} "${APP_SCHEMA}".${tableName}`
  })
  let output = ''
  let parameterIndex = 0
  let state = 'normal'

  for (let index = 0; index < scopedStatement.length; index += 1) {
    const character = scopedStatement[index]
    const next = scopedStatement[index + 1]

    if (state === 'single-quoted') {
      output += character
      if (character === "'" && next === "'") {
        output += next
        index += 1
      } else if (character === "'") {
        state = 'normal'
      }
      continue
    }

    if (state === 'double-quoted') {
      output += character
      if (character === '"' && next === '"') {
        output += next
        index += 1
      } else if (character === '"') {
        state = 'normal'
      }
      continue
    }

    if (state === 'line-comment') {
      output += character
      if (character === '\n') state = 'normal'
      continue
    }

    if (state === 'block-comment') {
      output += character
      if (character === '*' && next === '/') {
        output += next
        index += 1
        state = 'normal'
      }
      continue
    }

    if (character === "'") {
      state = 'single-quoted'
      output += character
    } else if (character === '"') {
      state = 'double-quoted'
      output += character
    } else if (character === '-' && next === '-') {
      state = 'line-comment'
      output += character + next
      index += 1
    } else if (character === '/' && next === '*') {
      state = 'block-comment'
      output += character + next
      index += 1
    } else if (character === '?') {
      parameterIndex += 1
      output += `$${parameterIndex}`
    } else if (scopedStatement.slice(index, index + 4).toUpperCase() === 'LIKE'
      && !/[a-z0-9_$]/i.test(scopedStatement[index - 1] || '')
      && !/[a-z0-9_$]/i.test(scopedStatement[index + 4] || '')) {
      output += 'ILIKE'
      index += 3
    } else {
      output += character
    }
  }

  return output
}

export function createPostgresAdapter(sql, { tenantId = null, isPlatformAdmin = false, authLookup = false, webhookLookup = false } = {}) {
  async function execute(statement, parameters = []) {
    const translated = injectTenantOnInsert(translatePostgresQuery(statement), parameters, tenantId)
    const contextQuery = sql.query(
      `SELECT
        set_config('app.tenant_id', $1, true),
        set_config('app.is_platform_admin', $2, true),
        set_config('app.auth_lookup', $3, true),
        set_config('app.webhook_lookup', $4, true)`,
      [tenantId || '', String(isPlatformAdmin), String(authLookup), String(webhookLookup)],
    )
    const statementQuery = sql.query(
      translated.statement,
      translated.parameters,
    )
    const [, result] = await sql.transaction([contextQuery, statementQuery])
    return result
  }

  return {
    prepare(statement) {
      let parameters = []
      const boundStatement = {
        bind(...values) {
          parameters = values
          return boundStatement
        },
        async all() {
          const results = await execute(statement, parameters)
          return { results, success: true }
        },
        async first(columnName) {
          const [row] = await execute(statement, parameters)
          return columnName ? row?.[columnName] ?? null : row ?? null
        },
        async run() {
          const results = await execute(statement, parameters)
          return { results, success: true, meta: { changes: results.length } }
        },
      }
      return boundStatement
    },
  }
}

let cachedConnectionString
const cachedDatabases = new Map()

export function getPostgresDB(env, {
  tenantId = env.DATABASE_TENANT_ID || null,
  isPlatformAdmin = env.IS_PLATFORM_ADMIN === true,
  authLookup = false,
  webhookLookup = false,
} = {}) {
  if (typeof env.DATABASE_URL !== 'string' || !env.DATABASE_URL.trim()) {
    throw new Error('DATABASE_URL is not configured for this Worker.')
  }
  if (env.DATABASE_URL !== cachedConnectionString) {
    cachedDatabases.clear()
    cachedConnectionString = env.DATABASE_URL
  }
  const cacheKey = JSON.stringify({ tenantId, isPlatformAdmin, authLookup, webhookLookup })
  if (!cachedDatabases.has(cacheKey)) {
    cachedDatabases.set(cacheKey, createPostgresAdapter(neon(env.DATABASE_URL), {
      tenantId,
      isPlatformAdmin,
      authLookup,
      webhookLookup,
    }))
  }
  return cachedDatabases.get(cacheKey)
}
