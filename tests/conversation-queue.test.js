import assert from 'node:assert/strict'
import test from 'node:test'
import {
  filterConversationsForOperator, getTransferNotificationMessages, isChatbotConversation, isWaitingConversation,
} from '../src/utils/conversationQueue.js'

test('builds automatic transfer messages for queues and specific operators', () => {
  assert.deepEqual(getTransferNotificationMessages({
    departmentName: 'Suporte',
    waitingMessage: 'Aguarde, em breve você será atendido.',
  }), [
    '🤖: Você foi transferido(a) para o setor Suporte.',
    'Aguarde, em breve você será atendido.',
  ])
  assert.deepEqual(getTransferNotificationMessages({
    departmentName: 'Suporte',
    operatorName: 'Bruna Costa',
    waitingMessage: 'Aguarde, em breve você será atendido.',
  }), [
    '🤖: Você foi transferido(a) para o setor Suporte, atendente: Bruna Costa.',
  ])
})

test('separates active chatbot conversations from the human waiting queue', () => {
  const chatbotConversation = { status: 'Aguardando', queue: 'Chatbot', aiHandoff: false }
  const waitingConversation = { status: 'Aguardando', queue: 'Suporte', aiHandoff: false }
  const handedOffConversation = { status: 'Aguardando', queue: 'Chatbot', aiHandoff: true }

  assert.equal(isChatbotConversation(chatbotConversation), true)
  assert.equal(isWaitingConversation(chatbotConversation), false)
  assert.equal(isChatbotConversation(waitingConversation), false)
  assert.equal(isWaitingConversation(waitingConversation), true)
  assert.equal(isChatbotConversation(handedOffConversation), false)
  assert.equal(isWaitingConversation(handedOffConversation), true)
  assert.equal(isWaitingConversation({ status: 'Em atendimento', queue: 'Suporte' }), false)
})

test('keeps conversations visible when the configured current operator is missing', () => {
  const conversations = [
    { id: 'waiting', status: 'Aguardando', departmentId: '2' },
    { id: 'active', status: 'Em atendimento', departmentId: '1' },
  ]

  assert.deepEqual(filterConversationsForOperator(conversations, null, []), conversations)
})

test('limits active chats to their owner while sharing departmental queues and chatbot chats', () => {
  const conversations = [
    { id: 'active-own', status: 'Em atendimento', departmentId: '2', assignedOperator: 'Ana' },
    { id: 'active-other', status: 'Em atendimento', departmentId: '2', assignedOperator: 'João' },
    { id: 'active-unassigned', status: 'Em atendimento', departmentId: '2' },
    { id: 'waiting-own-department', status: 'Aguardando', departmentId: '2' },
    { id: 'waiting-other-department', status: 'Aguardando', departmentId: '1' },
    { id: 'chatbot', status: 'Aguardando', queue: 'Chatbot', departmentId: '1' },
    { id: 'handoff', status: 'Aguardando', queue: 'Chatbot', aiHandoff: true, departmentId: '2' },
  ]
  const departments = [
    { id: '1', operatorIds: ['3'] },
    { id: '2', operatorIds: ['5'] },
  ]
  const operator = { id: '5', name: 'Ana', role: 'Operadora', departmentIds: [] }

  assert.deepEqual(
    filterConversationsForOperator(conversations, operator, departments).map(({ id }) => id),
    ['active-own', 'waiting-own-department', 'chatbot', 'handoff'],
  )
})

test('restricts supervisors and keeps administrators unrestricted', () => {
  const conversations = [
    { id: 'active', status: 'Em atendimento', departmentId: '2', assignedOperator: 'João' },
    { id: 'waiting', status: 'Aguardando', departmentId: '2' },
    { id: 'chatbot', status: 'Aguardando', queue: 'Chatbot', departmentId: '1' },
  ]
  const supervisor = { id: '4', name: 'Gustavo', role: 'Supervisor', departmentIds: ['2'] }
  const administrator = { id: '1', name: 'Admin', role: 'Administrador' }

  assert.deepEqual(
    filterConversationsForOperator(conversations, supervisor, []),
    conversations.slice(1),
  )
  assert.deepEqual(
    filterConversationsForOperator(conversations, administrator, []),
    conversations,
  )
})
