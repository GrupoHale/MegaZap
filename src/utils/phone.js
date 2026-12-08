export function normalizePhone(value) {
  const digits = String(value || '').replace(/\D/g, '')
  return digits.length >= 8 && digits.length <= 15 ? digits : null
}

function brazilianNationalNumber(value) {
  const digits = normalizePhone(value)
  if (!digits) return null
  return digits.startsWith('55') && (digits.length === 12 || digits.length === 13)
    ? digits.slice(2)
    : digits
}

function phoneMatchKeys(value) {
  const national = brazilianNationalNumber(value)
  if (!national) return []
  const keys = [national]
  const areaCode = national.slice(0, 2)
  const subscriber = national.slice(2)
  if (national.length === 10 && /^[6-9]/.test(subscriber)) {
    keys.push(`${areaCode}9${subscriber}`)
  } else if (national.length === 11 && subscriber.startsWith('9')) {
    keys.push(`${areaCode}${subscriber.slice(1)}`)
  }
  return keys
}

export function samePhone(first, second) {
  const firstKeys = new Set(phoneMatchKeys(first))
  return phoneMatchKeys(second).some((key) => firstKeys.has(key))
}

export function toWhatsAppDestination(value) {
  const digits = normalizePhone(value)
  if (!digits) return null
  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) return digits
  return digits.length === 10 || digits.length === 11 ? `55${digits}` : digits
}
