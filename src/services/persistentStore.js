async function request(key, options) {
  const response = await fetch(`/api/store?key=${encodeURIComponent(key)}`, options)
  const result = await response.json()
  if (!response.ok) throw new Error(result.error || `Falha ao acessar armazenamento (${response.status}).`)
  return result
}

export function readPersistentData(key) {
  return request(key)
}

export function writePersistentData(key, value) {
  return request(key, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ value }),
  })
}

export function readLegacyRoutineCards() {
  const saved = window.localStorage.getItem('megazap-routine-cards')
  if (!saved) return []
  const cards = JSON.parse(saved)
  if (!Array.isArray(cards)) throw new Error('Os cartões locais da rotina têm formato inválido.')
  return cards
}
