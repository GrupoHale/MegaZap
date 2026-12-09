export function isChatbotConversation(conversation) {
  return conversation?.status === 'Aguardando'
    && conversation.queue === 'Chatbot'
    && conversation.aiHandoff !== true
}

export function isWaitingConversation(conversation) {
  return conversation?.status === 'Aguardando' && !isChatbotConversation(conversation)
}
