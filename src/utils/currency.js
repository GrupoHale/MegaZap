const MAX_CURRENCY_DIGITS = 15
const currencyInputFormatter = new Intl.NumberFormat('pt-BR', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

function getCurrencyDigits(value) {
  return String(value || '').replace(/\D/g, '').slice(0, MAX_CURRENCY_DIGITS)
}

export function formatCurrencyInput(value) {
  const digits = getCurrencyDigits(value)
  return digits ? currencyInputFormatter.format(Number(digits) / 100) : ''
}

export function parseCurrencyInput(value) {
  const digits = getCurrencyDigits(value)
  return digits ? Number(digits) / 100 : 0
}
