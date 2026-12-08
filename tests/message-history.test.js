import assert from 'node:assert/strict'
import test from 'node:test'
import { getMessagesForPhone } from '../src/utils/messageHistory.js'

test('merges equivalent phone histories in chronological order', () => {
  const messages = getMessagesForPhone({
    '+55 (85) 99999-0000': [
      { id: 'later', timestamp: 1700000002 },
      { id: 'no-timestamp' },
    ],
    '5585999990000': [
      { id: 'earlier', timestamp: 1700000001 },
    ],
  }, '5585999990000')

  assert.deepEqual(messages.map(({ id }) => id), ['earlier', 'later', 'no-timestamp'])
})
