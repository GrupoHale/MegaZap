import { onRequestGet as getInbox } from './functions/api/inbox.js'
import { onRequestPost as postMessage } from './functions/api/messages.js'
import { onRequestPost as postMediaMessage } from './functions/api/media-messages.js'
import { onRequestGet as getMedia } from './functions/api/media.js'
import { onRequestPost as postTemplateMessage } from './functions/api/template-messages.js'
import { onRequestPost as postConversationStatus } from './functions/api/conversation-status.js'
import { onRequestGet as getTemplates } from './functions/api/templates.js'
import {
  onRequestGet as getWebhookStatus,
  onRequestPost as receiveWebhook,
} from './functions/webhooks/gupshup.js'
import { json } from './functions/_lib/inbox.js'
import { DurableObject } from 'cloudflare:workers'

const INBOX_STATE_KEY = 'inbox-state'

export class InboxState extends DurableObject {
  async fetch(request) {
    const { pathname } = new URL(request.url)

    if (pathname === '/api/inbox/events') {
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('WebSocket upgrade required', { status: 426 })
      }
      const pair = new WebSocketPair()
      const [client, server] = Object.values(pair)
      this.ctx.acceptWebSocket(server)
      server.send(JSON.stringify({ type: 'connected' }))
      return new Response(null, { status: 101, webSocket: client })
    }

    if (pathname === '/notify' && request.method === 'POST') {
      for (const socket of this.ctx.getWebSockets()) {
        try {
          socket.send(JSON.stringify({ type: 'inbox:update' }))
        } catch {
          socket.close(1011, 'Notification failed')
        }
      }
      return new Response(null, { status: 204 })
    }

    if (pathname !== '/state') return new Response('Not found', { status: 404 })

    if (request.method === 'GET') {
      const state = await this.ctx.storage.get(INBOX_STATE_KEY)
      return Response.json(state ?? null)
    }

    if (request.method === 'PUT') {
      const state = await request.json()
      await this.ctx.storage.put(INBOX_STATE_KEY, state)
      return new Response(null, { status: 204 })
    }

    return new Response('Method not allowed', { status: 405 })
  }

  webSocketMessage() {}

  webSocketClose(socket, code, reason) {
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) socket.close(code, reason)
    else socket.close()
  }

  webSocketError(socket) {
    socket.close(1011, 'WebSocket error')
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)
    const context = { request, env }

    if (pathname === '/health' && request.method === 'GET') {
      return json({ status: 'ok' })
    }

    if (pathname === '/webhooks/gupshup') {
      if (request.method === 'GET') return getWebhookStatus(context)
      if (request.method === 'POST') return receiveWebhook(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    if (pathname === '/api/inbox' && request.method === 'GET') {
      return getInbox(context)
    }

    const mediaPath = pathname.match(/^\/api\/media\/([^/]+)$/)
    if (mediaPath && request.method === 'GET') {
      return getMedia({ ...context, params: { mediaId: mediaPath[1] } })
    }

    if (pathname === '/api/inbox/events' && request.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
      if (!env.MEGAZAP_STATE) return json({ error: 'Configure o binding Durable Object MEGAZAP_STATE para atualizações em tempo real.' }, 503)
      const id = env.MEGAZAP_STATE.idFromName('megazap-inbox')
      return env.MEGAZAP_STATE.get(id).fetch(request)
    }

    if (pathname === '/api/messages' && request.method === 'POST') {
      return postMessage(context)
    }

    if (pathname === '/api/media-messages' && request.method === 'POST') {
      return postMediaMessage(context)
    }

    if (pathname === '/api/template-messages' && request.method === 'POST') {
      return postTemplateMessage(context)
    }

    if (pathname === '/api/templates' && request.method === 'GET') {
      return getTemplates(context)
    }

    if (pathname === '/api/conversation/status' && request.method === 'POST') {
      return postConversationStatus(context)
    }

    return env.ASSETS.fetch(request)
  },
}
