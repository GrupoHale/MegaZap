import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getConversationOperatorName, getMessageOperatorName, getMessagesForPhone,
} from '../src/utils/messageHistory.js'

test('shows an operator name only for human messages in an assigned active chat', () => {
  const activeConversation = { status: 'Em atendimento', assignedOperator: 'Ana Carolina' }

  assert.equal(getConversationOperatorName(activeConversation), 'Ana Carolina')
  assert.equal(getConversationOperatorName({ status: 'Aguardando', assignedOperator: 'Ana Carolina' }), null)
  assert.equal(getConversationOperatorName({ status: 'Em atendimento', assignedOperator: null }), null)
  assert.equal(getMessageOperatorName({ from: 'agent', text: 'Olá' }, activeConversation), 'Ana Carolina')
  assert.equal(getMessageOperatorName({ from: 'agent', source: 'ai', text: 'Olá' }, activeConversation), null)
  assert.equal(getMessageOperatorName({ from: 'agent', source: 'gemini', text: 'Olá' }, activeConversation), null)
  assert.equal(getMessageOperatorName({ from: 'agent', text: 'Olá' }, {
    status: 'Aguardando',
    assignedOperator: 'Ana Carolina',
  }), null)
  assert.equal(getMessageOperatorName({ from: 'agent', text: 'Olá' }, {
    status: 'Em atendimento',
    assignedOperator: null,
  }), null)
  assert.equal(getMessageOperatorName({
    from: 'agent',
    text: 'Olá! Meu nome é Ana Carolina.\nEstou responsável pelo seu atendimento.',
  }, activeConversation), null)
})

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
