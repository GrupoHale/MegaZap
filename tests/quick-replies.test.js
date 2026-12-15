import assert from 'node:assert/strict'
import test from 'node:test'
import { getQuickReplyCommand, normalizeQuickReplyShortcut } from '../src/utils/quickReplies.js'

test('normalizes quick-reply shortcuts to one leading slash', () => {
  assert.equal(normalizeQuickReplyShortcut('boasvindas'), '/boasvindas')
  assert.equal(normalizeQuickReplyShortcut('///boasvindas'), '/boasvindas')
  assert.equal(normalizeQuickReplyShortcut(' /horario '), '/horario')
  assert.equal(normalizeQuickReplyShortcut(''), '')
})

test('detects a trailing quick-reply command and its replacement range', () => {
  assert.deepEqual(getQuickReplyCommand('Olá /boa'), {
    query: '/boa',
    start: 4,
    end: 8,
  })
  assert.deepEqual(getQuickReplyCommand('/'), { query: '/', start: 0, end: 1 })
  assert.equal(getQuickReplyCommand('https://example.test'), null)
})
