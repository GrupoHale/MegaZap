import assert from 'node:assert/strict'
import test from 'node:test'
import { createPostgresAdapter, translatePostgresQuery } from '../functions/_lib/postgres.js'

test('translates D1 placeholders and scopes app tables without rewriting literals or comments', () => {
  const statement = "SELECT '?' AS marker FROM users WHERE email = ? -- ?\nAND note = 'it''s ?'"
  assert.equal(
    translatePostgresQuery(statement),
    `SELECT '?' AS marker FROM "megazap".users WHERE email = $1 -- ?\nAND note = 'it''s ?'`,
  )
  assert.equal(
    translatePostgresQuery('SELECT id FROM conversations WHERE name LIKE ?'),
    'SELECT id FROM "megazap".conversations WHERE name ILIKE $1',
  )
})

test('provides D1-compatible first, all, and run results over PostgreSQL queries', async () => {
  const calls = []
  const db = createPostgresAdapter(async (statement, parameters) => {
    calls.push({ statement, parameters })
    return [{ id: 'user-1' }]
  })

  assert.deepEqual(await db.prepare('SELECT id FROM users WHERE id = ?').bind('user-1').first(), { id: 'user-1' })
  assert.deepEqual(await db.prepare('SELECT id FROM users WHERE id = ?').bind('user-1').all(), {
    results: [{ id: 'user-1' }],
    success: true,
  })
  assert.deepEqual(await db.prepare('DELETE FROM user_sessions WHERE user_id = ?').bind('user-1').run(), {
    results: [{ id: 'user-1' }],
    success: true,
    meta: { changes: 1 },
  })
  assert.deepEqual(calls.map(({ statement, parameters }) => ({ statement, parameters })), [
    { statement: 'SELECT id FROM "megazap".users WHERE id = $1', parameters: ['user-1'] },
    { statement: 'SELECT id FROM "megazap".users WHERE id = $1', parameters: ['user-1'] },
    { statement: 'DELETE FROM "megazap".user_sessions WHERE user_id = $1', parameters: ['user-1'] },
  ])
})
