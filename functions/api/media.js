export async function onRequestGet({ request, env, params }) {
  if (!env.MEGAZAP_MEDIA) return new Response('Armazenamento de mídia não configurado.', { status: 503 })
  const mediaId = String(params.mediaId || '')
  if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(mediaId)) {
    return new Response('Arquivo não encontrado.', { status: 404 })
  }
  const object = await env.MEGAZAP_MEDIA.get(mediaId)
  if (!object) return new Response('Arquivo não encontrado.', { status: 404 })

  const fileName = String(object.customMetadata?.fileName || 'arquivo')
  const disposition = new URL(request.url).searchParams.has('download') ? 'attachment' : 'inline'
  const headers = new Headers()
  object.writeHttpMetadata(headers)
  headers.set('Content-Disposition', `${disposition}; filename*=UTF-8''${encodeURIComponent(fileName)}`)
  headers.set('Cache-Control', 'private, max-age=3600')
  headers.set('X-Content-Type-Options', 'nosniff')
  return new Response(object.body, { headers })
}
