import { getTenantStorageKey } from './tenantStorageScope.js'

const pendingWrites = new Map()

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
  const queueKey = getTenantStorageKey(key)
  const previous = pendingWrites.get(queueKey) || Promise.resolve()
  const write = () => {
    if (getTenantStorageKey(key) !== queueKey) throw new Error('O ambiente mudou antes de salvar os dados. Tente novamente.')
    return request(key, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ value }),
    })
  }
  const current = previous.then(write, write)
  pendingWrites.set(queueKey, current)
  return current.finally(() => {
    if (pendingWrites.get(queueKey) === current) pendingWrites.delete(queueKey)
  })
}

export function readLegacyRoutineCards() {
  const saved = window.localStorage.getItem(getTenantStorageKey('megazap-routine-cards'))
  if (!saved) return []
  const cards = JSON.parse(saved)
  if (!Array.isArray(cards)) throw new Error('Os cartões locais da rotina têm formato inválido.')
  return cards
}
