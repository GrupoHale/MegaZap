import { onRequestGet as getInbox } from './functions/api/inbox.js'
import { onRequestPost as postMessage } from './functions/api/messages.js'
import { onRequestPost as postMediaMessage } from './functions/api/media-messages.js'
import { onRequestGet as getMedia } from './functions/api/media.js'
import { onRequestPost as postTemplateMessage } from './functions/api/template-messages.js'
import { onRequestPost as postConversationStatus } from './functions/api/conversation-status.js'
import { onRequestGet as getStoredData, onRequestPut as putStoredData } from './functions/api/store.js'
import { onRequestGet as getTemplates } from './functions/api/templates.js'
import {
  getAuthenticatedUser,
  onRequestGetSession,
  onRequestPostLogin,
  onRequestPostLogout,
  onRequestPostChangePassword,
  onRequestPostResetUserPassword,
  onRequestPostUsers,
} from './functions/api/auth.js'
import {
  loadTenantRuntime,
  onRequestDeleteImpersonation,
  onRequestDeleteEnvironment,
  onRequestDeleteUser,
  onRequestGetAdminAnnouncements,
  onRequestPutAdminAnnouncement,
  onRequestPostToggleAdminAnnouncement,
  onRequestDeleteAdminAnnouncement,
  onRequestGetEnvironments,
  onRequestGetTenantAnnouncements,
  onRequestGetUsers as getAdminUsers,
  onRequestPostEnvironment,
  onRequestPostEnvironmentBlock,
  onRequestPostRotateEnvironmentWebhook,
  onRequestPostAdminAnnouncement,
  onRequestPostImpersonate,
  onRequestPostResetUser,
  onRequestPostUser,
  onRequestPutEnvironment,
  resolveWebhookTenant,
} from './functions/api/admin.js'
import {
  onRequestGet as getWebhookStatus,
  onRequestPost as receiveWebhook,
} from './functions/webhooks/gupshup.js'
import { errorResponse, json, sanitizeMediaFilename } from './functions/_lib/inbox.js'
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
  async fetch(request, env, executionContext) {
    const { pathname } = new URL(request.url)
    const context = { request, env }
    if (typeof executionContext?.waitUntil === 'function') {
      context.waitUntil = executionContext.waitUntil.bind(executionContext)
    }

    if (pathname === '/health' && request.method === 'GET') {
      return json({ status: 'ok' })
    }

    if (pathname.startsWith('/webhooks/gupshup')) {
      if (request.method === 'GET' && pathname === '/webhooks/gupshup') return getWebhookStatus(context)
      if (request.method === 'POST') {
        const webhookMatch = pathname.match(/^\/webhooks\/gupshup\/([a-f0-9]{64})$/i)
        const token = webhookMatch?.[1]
        if (!token) return json({ error: 'Informe o token do ambiente na URL do webhook.' }, 404)
        try {
          const environment = await resolveWebhookTenant(env, token)
          if (!environment || environment.is_blocked) return json({ error: 'Ambiente não encontrado ou bloqueado.' }, 404)
          context.env = await loadTenantRuntime(env, environment.id)
          return receiveWebhook(context)
        } catch (error) {
          return errorResponse(error)
        }
      }
      return json({ error: 'Método não permitido.' }, 405)
    }

    if (pathname.startsWith('/api/auth/')) {
      if (pathname === '/api/auth/session' && request.method === 'GET') return onRequestGetSession(context)
      if (pathname === '/api/auth/login' && request.method === 'POST') return onRequestPostLogin(context)
      if (pathname === '/api/auth/logout' && request.method === 'POST') return onRequestPostLogout(context)
      if (pathname === '/api/auth/change-password' && request.method === 'POST') return onRequestPostChangePassword(context)
      if (pathname === '/api/auth/users' && request.method === 'POST') return onRequestPostUsers(context)
      if (pathname === '/api/auth/users/password' && request.method === 'POST') return onRequestPostResetUserPassword(context)
      return json({ error: 'Rota de autenticação não encontrada ou método não permitido.' }, 404)
    }

    if (pathname.startsWith('/api/')) {
      try {
        context.user = await getAuthenticatedUser(request, env)
        if (!context.user) return json({ error: 'Faça login para continuar.' }, 401)
      } catch (error) {
        return errorResponse(error)
      }
    }

    if (pathname.startsWith('/api/admin/')) {
      if (!context.user?.isPlatformAdmin) return json({ error: 'Apenas o suporte pode gerenciar ambientes.' }, 403)
      context.env = { ...env, IS_PLATFORM_ADMIN: true }
      const environmentMatch = pathname.match(/^\/api\/admin\/environments\/([a-f0-9-]+)(\/block|\/webhook)?$/i)
      const announcementMatch = pathname.match(/^\/api\/admin\/announcements\/([a-f0-9-]+)(\/active)?$/i)
      const resetMatch = pathname.match(/^\/api\/admin\/users\/([a-f0-9-]+)\/password$/i)
      const deleteUserMatch = pathname.match(/^\/api\/admin\/users\/([a-f0-9-]+)$/i)
      if (pathname === '/api/admin/environments' && request.method === 'GET') return onRequestGetEnvironments(context)
      if (pathname === '/api/admin/environments' && request.method === 'POST') return onRequestPostEnvironment(context)
      if (environmentMatch && environmentMatch[2] && request.method === 'POST') {
        if (environmentMatch[2] === '/webhook') {
          return onRequestPostRotateEnvironmentWebhook({ ...context, params: { id: environmentMatch[1] } })
        }
        return onRequestPostEnvironmentBlock({ ...context, params: { id: environmentMatch[1] } })
      }
      if (environmentMatch && !environmentMatch[2] && request.method === 'PUT') {
        return onRequestPutEnvironment({ ...context, params: { id: environmentMatch[1] } })
      }
      if (environmentMatch && !environmentMatch[2] && request.method === 'DELETE') {
        return onRequestDeleteEnvironment({ ...context, params: { id: environmentMatch[1] } })
      }
      if (pathname === '/api/admin/users' && request.method === 'GET') return getAdminUsers(context)
      if (pathname === '/api/admin/users' && request.method === 'POST') return onRequestPostUser(context)
      if (pathname === '/api/admin/announcements' && request.method === 'GET') return onRequestGetAdminAnnouncements(context)
      if (pathname === '/api/admin/announcements' && request.method === 'POST') return onRequestPostAdminAnnouncement(context)
      if (announcementMatch && announcementMatch[2] === '/active' && request.method === 'POST') {
        return onRequestPostToggleAdminAnnouncement({ ...context, params: { id: announcementMatch[1] } })
      }
      if (announcementMatch && !announcementMatch[2] && request.method === 'PUT') {
        return onRequestPutAdminAnnouncement({ ...context, params: { id: announcementMatch[1] } })
      }
      if (announcementMatch && !announcementMatch[2] && request.method === 'DELETE') {
        return onRequestDeleteAdminAnnouncement({ ...context, params: { id: announcementMatch[1] } })
      }
      if (resetMatch && request.method === 'POST') {
        return onRequestPostResetUser({ ...context, params: { id: resetMatch[1] } })
      }
      if (deleteUserMatch && request.method === 'DELETE') {
        return onRequestDeleteUser({ ...context, params: { id: deleteUserMatch[1] } })
      }
      if (pathname === '/api/admin/impersonate' && request.method === 'POST') return onRequestPostImpersonate(context)
      if (pathname === '/api/admin/impersonate' && request.method === 'DELETE') return onRequestDeleteImpersonation(context)
      return json({ error: 'Rota administrativa não encontrada ou método não permitido.' }, 404)
    }

    if (pathname.startsWith('/api/')) {
      try {
        if (!context.user.tenantId) return json({ error: 'Selecione um ambiente no painel admin antes de acessar o Lab.' }, 403)
        context.env = await loadTenantRuntime(env, context.user.tenantId, {
          allowBlocked: context.user.isPlatformAdmin,
        })
        const needsService = ['/api/inbox', '/api/messages', '/api/media-messages', '/api/template-messages', '/api/templates', '/api/conversation/status'].includes(pathname)
          || pathname.startsWith('/api/media/')
        if (needsService && context.env.TENANT_FEATURES?.Atendimento !== true) {
          return json({ error: 'O módulo de Atendimento não está habilitado para este ambiente.' }, 403)
        }
        if (pathname === '/api/store'
          && new URL(request.url).searchParams.get('key') === 'routine-cards'
          && context.env.TENANT_FEATURES?.Rotina !== true) {
          return json({ error: 'O módulo de Rotina não está habilitado para este ambiente.' }, 403)
        }
      } catch (error) {
        return errorResponse(error)
      }
    }

    if (pathname === '/api/announcements' && request.method === 'GET') {
      return onRequestGetTenantAnnouncements(context)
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
      const id = context.env.MEGAZAP_STATE.idFromName(`megazap-inbox:${context.user.tenantId}`)
      return context.env.MEGAZAP_STATE.get(id).fetch(request)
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

    if (pathname === '/api/store') {
      if (request.method === 'GET') return getStoredData(context)
      if (request.method === 'PUT') return putStoredData(context)
      return json({ error: 'Método não permitido.' }, 405)
    }

    return env.ASSETS.fetch(request)
  },
}
