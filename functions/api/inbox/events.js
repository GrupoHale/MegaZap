import { json } from '../../_lib/inbox.js'

export async function onRequestGet({ request, env }) {
  if (!env.MEGAZAP_STATE) {
    return json({ error: 'Configure o binding Durable Object MEGAZAP_STATE para atualizações em tempo real.' }, 503)
  }
  const id = env.MEGAZAP_STATE.idFromName(`megazap-inbox:${env.DATABASE_TENANT_ID || 'unassigned'}`)
  return env.MEGAZAP_STATE.get(id).fetch(request)
}
