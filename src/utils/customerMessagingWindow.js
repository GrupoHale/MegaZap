import { getMessageTimestamp } from './messageHistory.js'

const CUSTOMER_WINDOW_MS = 24 * 60 * 60 * 1000

export function isCustomerWindowOpen(messages, now = Date.now()) {
  const latestIncoming = [...messages].reverse().find((item) => (
    item.from === 'customer' && Number.isFinite(getMessageTimestamp(item))
  ))
  const timestamp = getMessageTimestamp(latestIncoming)
  return Number.isFinite(timestamp) && now - timestamp < CUSTOMER_WINDOW_MS
}

export function canSendFreeformMessage({ conversation, previewOnly, awaitingTemplateReply, customerWindowOpen }) {
  return Boolean(conversation)
    && conversation.status !== 'Resolvido'
    && !previewOnly
    && !conversation.requiresOperatorStart
    && !awaitingTemplateReply
    && customerWindowOpen
}
