import assert from 'node:assert/strict'
import test from 'node:test'
import { filterConversationsForOperator, isChatbotConversation, isWaitingConversation } from '../src/utils/conversationQueue.js'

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

test('limits operators to their departments and assigned conversations', () => {
  const conversations = [
    { id: 'department', departmentId: '2' },
    { id: 'assigned', departmentId: '1', assignedOperator: 'Ana' },
    { id: 'other', departmentId: '1', assignedOperator: 'João' },
  ]
  const operator = { id: '5', name: 'Ana', role: 'Operador', departmentIds: ['2'] }

  assert.deepEqual(
    filterConversationsForOperator(conversations, operator, []),
    conversations.slice(0, 2),
  )
})
