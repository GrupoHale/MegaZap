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

export function getTransferNotificationMessages({ departmentName, operatorName, waitingMessage = '' }) {
  const transferMessage = operatorName
    ? `🤖: Você foi transferido(a) para o setor ${departmentName}, atendente: ${operatorName}.`
    : `🤖: Você foi transferido(a) para o setor ${departmentName}.`

  return operatorName || !waitingMessage.trim()
    ? [transferMessage]
    : [transferMessage, waitingMessage.trim()]
}

export function isChatbotConversation(conversation) {
  return conversation?.status === 'Aguardando'
    && conversation.queue === 'Chatbot'
    && conversation.aiHandoff !== true
}

export function isWaitingConversation(conversation) {
  return conversation?.status === 'Aguardando' && !isChatbotConversation(conversation)
}

export function filterConversationsForOperator(conversations, currentOperator, departments = []) {
  const role = String(currentOperator?.role || '').trim().toLocaleLowerCase()
  if (!currentOperator || ['admin', 'administrador'].includes(role)) return conversations

  const operatorId = String(currentOperator.id)
  const operatorName = typeof currentOperator.name === 'string' ? currentOperator.name.trim() : ''
  const allowedDepartmentIds = new Set([
    ...(Array.isArray(currentOperator.departmentIds) ? currentOperator.departmentIds : []),
    ...departments
      .filter((department) => (
        department.operatorIds?.map(String).includes(operatorId)
        || (currentOperator.department && department.name === currentOperator.department)
      ))
      .map((department) => department.id),
  ].map(String))

  return conversations.filter((conversation) => {
    if (isChatbotConversation(conversation)) return true
    if (conversation.status === 'Em atendimento') {
      return Boolean(operatorName) && conversation.assignedOperator === operatorName
    }
    if (isWaitingConversation(conversation)) {
      return allowedDepartmentIds.has(String(conversation.departmentId))
    }
    if (conversation.status === 'Resolvido') {
      return allowedDepartmentIds.has(String(conversation.departmentId))
        || (Boolean(operatorName) && conversation.assignedOperator === operatorName)
    }
    return false
  })
}
