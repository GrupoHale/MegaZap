import assert from 'node:assert/strict'
import test from 'node:test'
import { isChatbotConversation, isWaitingConversation } from '../src/utils/conversationQueue.js'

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
