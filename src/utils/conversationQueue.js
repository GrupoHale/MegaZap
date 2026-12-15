export const DEFAULT_HUMAN_DEPARTMENT = Object.freeze({
  id: '1',
  name: 'Comercial',
  queueName: 'Vendas',
})

export function getQueueNameForDepartment(departmentName) {
  const name = typeof departmentName === 'string' ? departmentName.trim() : ''
  if (name === DEFAULT_HUMAN_DEPARTMENT.name) return DEFAULT_HUMAN_DEPARTMENT.queueName
  return name || DEFAULT_HUMAN_DEPARTMENT.queueName
}

export function isChatbotConversation(conversation) {
  return conversation?.status === 'Aguardando'
    && conversation.queue === 'Chatbot'
    && conversation.aiHandoff !== true
}

export function isWaitingConversation(conversation) {
  return conversation?.status === 'Aguardando' && !isChatbotConversation(conversation)
}

export function filterConversationsForOperator(conversations, currentOperator, departments) {
  if (!currentOperator || !/operador/i.test(currentOperator.role || '')) return conversations

  const allowedDepartmentIds = new Set((currentOperator.departmentIds || departments
    .filter((department) => department.operatorIds?.map(String).includes(String(currentOperator.id)))
    .map((department) => String(department.id))).map(String))
  return conversations.filter((conversation) => (
    allowedDepartmentIds.has(String(conversation.departmentId))
    || conversation.assignedOperator === currentOperator.name
  ))
}
