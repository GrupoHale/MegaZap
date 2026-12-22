let activeTenantScope = 'anonymous'

export function setTenantStorageScope(scope) {
  activeTenantScope = String(scope || 'anonymous')
}

export function getTenantStorageKey(key) {
  return `${key}:${encodeURIComponent(activeTenantScope)}`
}
