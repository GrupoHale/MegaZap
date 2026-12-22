async function serveMedia({ request, env, params }) {
  const mediaId = String(params.mediaId || '')
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(mediaId)) {
    return new Response('Arquivo não encontrado.', { status: 404 })
  }
  if (!env.MEGAZAP_STATE) {
    return new Response('Hospedagem temporária de mídia não configurada.', { status: 503 })
  }

  const id = env.MEGAZAP_STATE.idFromName(`megazap-inbox:${env.DATABASE_TENANT_ID || 'unassigned'}`)
  const url = new URL(request.url)
  return env.MEGAZAP_STATE.get(id).fetch(`https://inbox/media/${mediaId}${url.search}`, {
    method: request.method,
  })
}

export const onRequestGet = serveMedia
export const onRequestHead = serveMedia
