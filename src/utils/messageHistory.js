import { samePhone } from './phone.js'

export function getMessageTimestamp(message) {
  if (message?.timestamp !== undefined && message.timestamp !== null && message.timestamp !== '') {
    const timestamp = Number(message.timestamp)
    return Number.isFinite(timestamp) ? timestamp * (timestamp < 1e12 ? 1000 : 1) : NaN
  }
  if (!message?.date || !message?.time) return NaN
  const dateParts = String(message.date).split(/[/-]/).map(Number)
  const [day, month, year] = dateParts[0] > 31 ? [dateParts[2], dateParts[1], dateParts[0]] : dateParts
  const [hour, minute, second = 0] = String(message.time).split(':').map(Number)
  if (![day, month, year, hour, minute].every(Number.isFinite)) return NaN
  return new Date(year, month - 1, day, hour, minute, second).getTime()
}

export function getConversationOperatorName(conversation) {
  if (conversation?.status !== 'Em atendimento') return null

  const operatorName = conversation.assignedOperator
  if (typeof operatorName !== 'string' || !operatorName.trim()) return null
  return operatorName.trim()
}

export function getMessageOperatorName(message, conversation) {
  if (message?.from !== 'agent' || ['ai', 'gemini'].includes(message.source)) return null
  if ((message.text || '').startsWith('Olá! Meu nome é ')) return null

  return getConversationOperatorName(conversation)
}

export function getMessagesForPhone(messagesByPhone, phone) {
  return Object.entries(messagesByPhone || {})
    .filter(([entryPhone]) => samePhone(entryPhone, phone))
    .flatMap(([, messages]) => (Array.isArray(messages) ? messages : []))
    .map((message, index) => ({ message, index, timestamp: getMessageTimestamp(message) }))
    .sort((left, right) => {
      const leftValid = Number.isFinite(left.timestamp)
      const rightValid = Number.isFinite(right.timestamp)
      if (!leftValid && !rightValid) return left.index - right.index
      if (!leftValid) return 1
      if (!rightValid) return -1
      return left.timestamp - right.timestamp || left.index - right.index
    })
    .map(({ message }) => message)
}
