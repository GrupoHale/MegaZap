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

export function getMessageDateInfo(message, now = new Date()) {
  const timestamp = getMessageTimestamp(message)
  if (!Number.isFinite(timestamp)) return null

  const date = new Date(timestamp)
  if (!Number.isFinite(date.getTime())) return null
  const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
  const messageDay = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const daysAgo = (today - messageDay) / 86400000

  let label
  if (daysAgo === 0) label = 'Hoje'
  else if (daysAgo === 1) label = 'Ontem'
  else label = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)

  return { key: dateKey, label }
}

export function isHumanAgentMessage(message) {
  return message?.from === 'agent' && !['ai', 'gemini', 'automation'].includes(message.source)
}

export function getConversationOperatorName(conversation) {
  if (conversation?.status !== 'Em atendimento') return null

  const operatorName = conversation.assignedOperator
  if (typeof operatorName !== 'string' || !operatorName.trim()) return null
  return operatorName.trim()
}

export function getMessageOperatorName(message, conversation) {
  if (!isHumanAgentMessage(message)) return null
  const savedOperatorName = [message.operatorName, message.operator]
    .find((name) => typeof name === 'string' && name.trim())
  if (savedOperatorName) return savedOperatorName.trim()

  const legacyPrefix = typeof message.text === 'string'
    ? message.text.match(/^([^:\r\n]{1,100}):\r?\n/)
    : null
  if (legacyPrefix) return legacyPrefix[1].trim()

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
