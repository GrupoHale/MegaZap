import assert from 'node:assert/strict'
import test from 'node:test'
import {
  getConversationOperatorName, getMessageDateInfo, getMessageOperatorName, getMessagesForPhone,
  isHumanAgentMessage,
} from '../src/utils/messageHistory.js'
import { addMessage } from '../functions/_lib/inbox.js'
import { canSendFreeformMessage, isCustomerWindowOpen } from '../src/utils/customerMessagingWindow.js'

test('stores the operator on outgoing messages and leaves automated messages unattributed', () => {
  const phone = '5511999999999'
  const state = {
    conversations: [{ phone, preview: '', unread: 0 }],
    messagesByPhone: {},
  }

  const outgoing = addMessage(state, phone, 'agent', 'Ana:\nOlá', 'message-1', null, 'Ana')
  const automated = addMessage(state, phone, 'agent', 'Fora de expediente', 'message-2', null, null, 'automation')

  assert.equal(outgoing.operatorName, 'Ana')
  assert.equal(outgoing.source, undefined)
  assert.equal(automated.operatorName, undefined)
  assert.equal(automated.source, 'automation')
  assert.deepEqual(state.messagesByPhone[phone], [outgoing, automated])
})

test('labels message dates like WhatsApp relative to the current day', () => {
  const now = new Date(2026, 10, 26, 12)

  assert.deepEqual(getMessageDateInfo({ timestamp: new Date(2026, 10, 26, 9).getTime() }, now), {
    key: '2026-11-26',
    label: 'Hoje',
  })
  assert.deepEqual(getMessageDateInfo({ timestamp: new Date(2026, 10, 25, 9).getTime() }, now), {
    key: '2026-11-25',
    label: 'Ontem',
  })
  assert.deepEqual(getMessageDateInfo({ timestamp: new Date(2026, 10, 24, 9).getTime() }, now), {
    key: '2026-11-24',
    label: '24 de novembro de 2026',
  })
  assert.equal(getMessageDateInfo({ id: 'without-date' }, now), null)
  assert.equal(getMessageDateInfo({ timestamp: 1e30 }, now), null)
})

test('shows an operator name only for human messages in an assigned active chat', () => {
  const activeConversation = { status: 'Em atendimento', assignedOperator: 'Ana Carolina' }

  assert.equal(isHumanAgentMessage({ from: 'agent', text: 'Olá' }), true)
  assert.equal(isHumanAgentMessage({ from: 'agent', source: 'ai', text: 'Resposta automática' }), false)
  assert.equal(isHumanAgentMessage({ from: 'agent', source: 'gemini', text: 'Resposta automática' }), false)
  assert.equal(isHumanAgentMessage({ from: 'agent', source: 'automation', text: 'Resposta automática' }), false)
  assert.equal(isHumanAgentMessage({ from: 'customer', text: 'Olá' }), false)
  assert.equal(getConversationOperatorName(activeConversation), 'Ana Carolina')
  assert.equal(getConversationOperatorName({ status: 'Aguardando', assignedOperator: 'Ana Carolina' }), null)
  assert.equal(getConversationOperatorName({ status: 'Em atendimento', assignedOperator: null }), null)
  assert.equal(getMessageOperatorName({ from: 'agent', text: 'Olá' }, activeConversation), 'Ana Carolina')
  assert.equal(getMessageOperatorName({
    from: 'agent',
    operatorName: 'Fernanda Lima',
    text: 'Fernanda Lima:\nOlá',
  }, activeConversation), 'Fernanda Lima')
  assert.equal(getMessageOperatorName({
    from: 'agent',
    text: 'Fernanda Lima:\nOlá',
  }, activeConversation), 'Fernanda Lima')
  assert.equal(getMessageOperatorName({ from: 'agent', source: 'ai', text: 'Olá' }, activeConversation), null)
  assert.equal(getMessageOperatorName({ from: 'agent', source: 'gemini', text: 'Olá' }, activeConversation), null)
  assert.equal(getMessageOperatorName({ from: 'agent', source: 'automation', text: 'Olá' }, activeConversation), null)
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

test('requires a customer message within 24 hours for freeform replies', () => {
  const now = 1_700_000_000_000
  const activeConversation = { status: 'Em atendimento' }

  assert.equal(isCustomerWindowOpen([{ from: 'customer', timestamp: now - 1 }], now), true)
  assert.equal(isCustomerWindowOpen([{ from: 'customer', timestamp: now - 86400000 }], now), false)
  assert.equal(isCustomerWindowOpen([{ from: 'agent', timestamp: now - 1 }], now), false)
  assert.equal(canSendFreeformMessage({
    conversation: activeConversation,
    previewOnly: false,
    awaitingTemplateReply: false,
    customerWindowOpen: false,
  }), false)
  assert.equal(canSendFreeformMessage({
    conversation: activeConversation,
    previewOnly: false,
    awaitingTemplateReply: false,
    customerWindowOpen: true,
  }), true)
  assert.equal(canSendFreeformMessage({
    conversation: activeConversation,
    previewOnly: false,
    awaitingTemplateReply: true,
    customerWindowOpen: true,
  }), true)
})
