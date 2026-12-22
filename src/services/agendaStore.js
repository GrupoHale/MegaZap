import { getTenantStorageKey } from './tenantStorageScope.js'

const KEY = 'megazap-agenda-data'

export const defaultServices = []
export const defaultTechnicians = []

export function readAgendaData() {
  try { return JSON.parse(localStorage.getItem(getTenantStorageKey(KEY)) || 'null') } catch { return null }
}

export function saveAgendaData(data) {
  try { localStorage.setItem(getTenantStorageKey(KEY), JSON.stringify(data)) } catch { /* Storage can be unavailable in private browsing. */ }
}
