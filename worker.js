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
import { onRequestGet as getAnalytics } from './functions/api/analytics.js'
import {
  onRequestPost as postAuthLogin,
  onRequestPost as postAuthLogout,
  onRequestGet as getAuthMe
} from './functions/api/auth.js'
import { onRequestGet as getCrmSync } from './functions/api/crm-sync.js'
import {
  onRequestGet as getCrmContacts, onRequestPost as postCrmContacts, onRequestPut as putCrmContacts, onRequestDelete as deleteCrmContacts
} from './functions/api/crm-contacts.js'
import {
  onRequestGet as getCrmOperators, onRequestPost as postCrmOperators, onRequestPut as putCrmOperators, onRequestDelete as deleteCrmOperators
} from './functions/api/crm-operators.js'
import {
  onRequestGet as getCrmDepartments, onRequestPost as postCrmDepartments, onRequestPut as putCrmDepartments, onRequestDelete as deleteCrmDepartments
} from './functions/api/crm-departments.js'
import {
  onRequestGet as getCrmQueues, onRequestPost as postCrmQueues, onRequestPut as putCrmQueues, onRequestDelete as deleteCrmQueues
} from './functions/api/crm-queues.js'
import {
  onRequestGet as getCrmTemplates, onRequestPost as postCrmTemplates, onRequestPut as putCrmTemplates, onRequestDelete as deleteCrmTemplates
} from './functions/api/crm-templates.js'
import {
  onRequestGet as getCrmQuickReplies, onRequestPost as postCrmQuickReplies, onRequestPut as putCrmQuickReplies, onRequestDelete as deleteCrmQuickReplies
} from './functions/api/crm-quick-replies.js'
import {
  onRequestGet as getCrmTags, onRequestPost as postCrmTags, onRequestPut as putCrmTags, onRequestDelete as deleteCrmTags
} from './functions/api/crm-tags.js'
import { json, sanitizeMediaFilename } from './functions/_lib/inbox.js'
import { DurableObject } from 'cloudflare:workers'

const INBOX_STATE_KEY = 'inbox-state'
const MEDIA_TTL_MS = 60 * 60 * 1000

export class InboxState extends DurableObject {
  async fetch(request) {
    const { pathname } = new URL(request.url)
    const mediaPath = pathname.match(/^\/media\/([\da-f-]+)$/i)

    if (mediaPath) {
      const mediaId = mediaPath[1]
      if (!/^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i.test(mediaId)) {
        return new Response('Arquivo não encontrado.', { status: 404 })
      }

      const dataKey = `media:data:${mediaId}`
      const metadataKey = `media:metadata:${mediaId}`
      if (request.method === 'PUT') {
        const data = await request.arrayBuffer()
        const expiresAt = Date.now() + MEDIA_TTL_MS
        const currentAlarm = await this.ctx.storage.getAlarm()
        await this.ctx.storage.put(dataKey, data)
        await this.ctx.storage.put(metadataKey, JSON.stringify({
          contentType: request.headers.get('Content-Type') || 'application/octet-stream',
          fileName: sanitizeMediaFilename(request.headers.get('X-Media-Filename')),
          size: data.byteLength,
          expiresAt,
        }))
        if (!currentAlarm || currentAlarm > expiresAt) await this.ctx.storage.setAlarm(expiresAt)
        return Response.json({ expiresAt }, { status: 201 })
      }

      if (request.method === 'DELETE') {
        await this.ctx.storage.delete(dataKey)
        await this.ctx.storage.delete(metadataKey)
        return new Response(null, { status: 204 })
      }

      if (request.method !== 'GET' && request.method !== 'HEAD') {
        return new Response('Method not allowed', { status: 405 })
      }

      const serializedMetadata = await this.ctx.storage.get(metadataKey)
      if (typeof serializedMetadata !== 'string') return new Response('Arquivo não encontrado.', { status: 404 })
      const metadata = JSON.parse(serializedMetadata)
      if (metadata.expiresAt <= Date.now()) {
        await this.ctx.storage.delete(dataKey)
        await this.ctx.storage.delete(metadataKey)
        return new Response('Arquivo não encontrado.', { status: 404 })
      }
      const disposition = new URL(request.url).searchParams.has('download') ? 'attachment' : 'inline'
      const headers = new Headers({
        'Cache-Control': 'no-store',
        'Content-Disposition': `${disposition}; filename*=UTF-8''${encodeURIComponent(metadata.fileName)}`,
        'Content-Length': String(metadata.size),
        'Content-Type': metadata.contentType,
        'X-Content-Type-Options': 'nosniff',
      })
      if (request.method === 'HEAD') return new Response(null, { headers })
      const data = await this.ctx.storage.get(dataKey)
      if (!(data instanceof ArrayBuffer)) return new Response('Arquivo não encontrado.', { status: 404 })
      return new Response(data, { headers })
    }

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

  async alarm() {
    const metadataEntries = await this.ctx.storage.list({ prefix: 'media:metadata:' })
    let nextExpiry = null
    for (const [metadataKey, serializedMetadata] of metadataEntries) {
      const metadata = JSON.parse(serializedMetadata)
      if (metadata.expiresAt <= Date.now()) {
        const mediaId = metadataKey.slice('media:metadata:'.length)
        await this.ctx.storage.delete(`media:data:${mediaId}`)
        await this.ctx.storage.delete(metadataKey)
      } else if (nextExpiry === null || metadata.expiresAt < nextExpiry) {
        nextExpiry = metadata.expiresAt
      }
    }
    if (nextExpiry !== null) await this.ctx.storage.setAlarm(nextExpiry)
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
    if (mediaPath && ['GET', 'HEAD'].includes(request.method)) {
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

    // ===== ANALYTICS =====
    if (pathname === '/api/analytics' && request.method === 'GET') {
      return getAnalytics(context)
    }

    // ===== AUTH =====
    if (pathname === '/api/auth/login' && request.method === 'POST') {
      return postAuthLogin(context)
    }
    if (pathname === '/api/auth/logout' && request.method === 'POST') {
      return postAuthLogout(context)
    }
    if (pathname === '/api/auth/me' && request.method === 'GET') {
      return getAuthMe(context)
    }

    // ===== CRM SYNC (all data at once) =====
    if (pathname === '/api/crm/sync' && request.method === 'GET') {
      return getCrmSync(context)
    }

    // ===== CRM - CONTACTS =====
    if (pathname === '/api/crm/contacts') {
      if (request.method === 'GET') return getCrmContacts(context)
      if (request.method === 'POST') return postCrmContacts(context)
      if (request.method === 'PUT') return putCrmContacts(context)
      if (request.method === 'DELETE') return deleteCrmContacts(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    // ===== CRM - OPERATORS =====
    if (pathname === '/api/crm/operators') {
      if (request.method === 'GET') return getCrmOperators(context)
      if (request.method === 'POST') return postCrmOperators(context)
      if (request.method === 'PUT') return putCrmOperators(context)
      if (request.method === 'DELETE') return deleteCrmOperators(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    // ===== CRM - DEPARTMENTS =====
    if (pathname === '/api/crm/departments') {
      if (request.method === 'GET') return getCrmDepartments(context)
      if (request.method === 'POST') return postCrmDepartments(context)
      if (request.method === 'PUT') return putCrmDepartments(context)
      if (request.method === 'DELETE') return deleteCrmDepartments(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    // ===== CRM - QUEUES =====
    if (pathname === '/api/crm/queues') {
      if (request.method === 'GET') return getCrmQueues(context)
      if (request.method === 'POST') return postCrmQueues(context)
      if (request.method === 'PUT') return putCrmQueues(context)
      if (request.method === 'DELETE') return deleteCrmQueues(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    // ===== CRM - TEMPLATES =====
    if (pathname === '/api/crm/templates') {
      if (request.method === 'GET') return getCrmTemplates(context)
      if (request.method === 'POST') return postCrmTemplates(context)
      if (request.method === 'PUT') return putCrmTemplates(context)
      if (request.method === 'DELETE') return deleteCrmTemplates(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    // ===== CRM - QUICK REPLIES =====
    if (pathname === '/api/crm/quick-replies') {
      if (request.method === 'GET') return getCrmQuickReplies(context)
      if (request.method === 'POST') return postCrmQuickReplies(context)
      if (request.method === 'PUT') return putCrmQuickReplies(context)
      if (request.method === 'DELETE') return deleteCrmQuickReplies(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    // ===== CRM - TAGS =====
    if (pathname === '/api/crm/tags') {
      if (request.method === 'GET') return getCrmTags(context)
      if (request.method === 'POST') return postCrmTags(context)
      if (request.method === 'PUT') return putCrmTags(context)
      if (request.method === 'DELETE') return deleteCrmTags(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    // ===== CRM - CONVERSATIONS (legacy) =====
    if (pathname === '/api/crm/conversations') {
      if (request.method === 'GET') return onRequestGetConversations(context)
      if (request.method === 'PUT') return onRequestPutConversations(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    // ===== CRM - MESSAGES (legacy) =====
    if (pathname === '/api/crm/messages' && request.method === 'GET') {
      return onRequestGetMessages(context)
    }

    return env.ASSETS.fetch(request)
  },
}
