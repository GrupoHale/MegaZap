import { getTenantStorageKey } from './tenantStorageScope.js'

const KEY = 'megazap-agenda-data'

export const defaultServices = [
  { name: 'Instalação', detail: 'Instalação de rastreador e configuração', duration: '1h 30min', color: 'install', icon: 'plus' },
  { name: 'Manutenção', detail: 'Diagnóstico e reparo do equipamento', duration: '1h', color: 'maintenance', icon: 'settings' },
  { name: 'Retirada', detail: 'Desinstalação e recolhimento do aparelho', duration: '1h', color: 'removal', icon: 'transfer' },
  { name: 'Inspeção', detail: 'Verificação preventiva do veículo', duration: '45min', color: 'inspection', icon: 'check' },
]
export const defaultTechnicians = [
  { name: 'Carlos Mendes', roles: ['Instalação'], initials: 'CM', color: 'blue' },
  { name: 'Mariana Costa', roles: ['Inspeção'], initials: 'MC', color: 'lilac' },
  { name: 'Rafael Oliveira', roles: ['Manutenção'], initials: 'RO', color: 'mint' },
  { name: 'Bruno Santos', roles: ['Retirada'], initials: 'BS', color: 'peach' },
]

export function readAgendaData() {
  try { return JSON.parse(localStorage.getItem(getTenantStorageKey(KEY)) || 'null') } catch { return null }
}

export function saveAgendaData(data) {
  try { localStorage.setItem(getTenantStorageKey(KEY), JSON.stringify(data)) } catch { /* Storage can be unavailable in private browsing. */ }
}
