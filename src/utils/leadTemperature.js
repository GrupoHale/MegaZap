import { getMessageTimestamp } from './messageHistory.js'
import { samePhone } from './phone.js'

const INACTIVITY_CYCLE_MS = 48 * 60 * 60 * 1000
const INTENT_KEYWORDS = /\b(?:preco|precos|valor|valores|plano|planos|orcamento|orcamentos|comprar|compra|comprando)\b/
const CONVERSION_KEYWORDS = /\b(?:pagamento|pagar|paguei|pix|boleto|cartao|cartoes|dados cadastrais|dados para cadastro|meus dados|cpf|cnpj|rg|endereco)\b/

function normalizeText(text) {
  return String(text || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

export function getLeadTemperature(score) {
  if (score >= 50) return 'hot'
  if (score >= 25) return 'warm'
  return 'cold'
}

export function calculateLeadTemperature({
  messages = [],
  appointments = [],
  phone = '',
  contactName = '',
  now = 0,
}) {
  const customerMessages = messages
    .map((message, index) => ({ message, index, timestamp: getMessageTimestamp(message) }))
    .filter(({ message }) => message.from === 'customer')
    .sort((left, right) => {
      const leftValid = Number.isFinite(left.timestamp)
      const rightValid = Number.isFinite(right.timestamp)
      if (!leftValid && !rightValid) return left.index - right.index
      if (!leftValid) return 1
      if (!rightValid) return -1
      return left.timestamp - right.timestamp || left.index - right.index
    })

  let baseScore = customerMessages.length ? 10 : 0
  let historicalDecayCycles = 0
  let lastInteractionAt = null
  let engagementCount = 0
  let intentCount = 0
  let conversionMessageCount = 0

  for (const { message, timestamp } of customerMessages) {
    if (Number.isFinite(timestamp)) {
      if (lastInteractionAt !== null) {
        historicalDecayCycles += Math.max(0, Math.floor((timestamp - lastInteractionAt) / INACTIVITY_CYCLE_MS))
      }
      lastInteractionAt = timestamp
    }

    const text = typeof message.text === 'string' ? message.text.trim() : ''
    if (!text || message.media) continue

    const normalizedText = normalizeText(text)
    engagementCount += 1
    baseScore += 5

    if (INTENT_KEYWORDS.test(normalizedText)) {
      intentCount += 1
      baseScore += 25
    }
    if (CONVERSION_KEYWORDS.test(normalizedText)) {
      conversionMessageCount += 1
      baseScore += 40
    }
  }

  const matchingAppointments = (Array.isArray(appointments) ? appointments : []).filter((appointment) => {
    if (phone && appointment.phone) return samePhone(appointment.phone, phone)
    return contactName && String(appointment.client || '').trim().toLocaleLowerCase('pt-BR')
      === contactName.trim().toLocaleLowerCase('pt-BR')
  })
  baseScore += matchingAppointments.length * 40

  const currentDecayCycles = lastInteractionAt === null || !Number.isFinite(now)
    ? 0
    : Math.max(0, Math.floor((now - lastInteractionAt) / INACTIVITY_CYCLE_MS))
  const decayCycles = historicalDecayCycles + currentDecayCycles
  const score = Math.max(0, baseScore - (decayCycles * 15))

  return {
    score,
    temperature: getLeadTemperature(score),
    baseScore,
    lastInteractionAt,
    historicalDecayCycles,
    decayCycles,
    engagementCount,
    intentCount,
    conversionMessageCount,
    appointmentCount: matchingAppointments.length,
  }
}

export function refreshCachedLeadTemperature(snapshot, now) {
  if (!snapshot || !Number.isFinite(snapshot.baseScore)) return null
  const lastInteractionAt = Number.isFinite(snapshot.lastInteractionAt) ? snapshot.lastInteractionAt : null
  const historicalDecayCycles = Number.isFinite(snapshot.historicalDecayCycles)
    ? snapshot.historicalDecayCycles
    : 0
  const currentDecayCycles = lastInteractionAt === null || !Number.isFinite(now)
    ? 0
    : Math.max(0, Math.floor((now - lastInteractionAt) / INACTIVITY_CYCLE_MS))
  const decayCycles = historicalDecayCycles + currentDecayCycles
  const score = Math.max(0, snapshot.baseScore - (decayCycles * 15))

  return {
    ...snapshot,
    score,
    temperature: getLeadTemperature(score),
    decayCycles,
  }
}
