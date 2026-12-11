import { json, errorResponse } from '../_lib/inbox.js'
import { getDB } from '../_lib/db.js'

export async function onRequestGet({ env, request }) {
  try {
    const db = getDB(env)
    const url = new URL(request.url)
    const type = url.searchParams.get('type') || 'overview'
    
    switch (type) {
      case 'overview': {
        const stats = await db.getOverviewStats()
        return json(stats)
      }
      
      case 'conversations-by-status': {
        const result = await db.getConversationsByStatus()
        return json(result.results || result)
      }
      
      case 'messages-by-day': {
        const days = parseInt(url.searchParams.get('days') || '30')
        const result = await db.getMessagesByDay(days)
        return json(result.results || result)
      }
      
      case 'operator-workload': {
        const result = await db.getOperatorWorkload()
        return json(result.results || result)
      }
      
      case 'conversations-by-queue': {
        const result = await db.getConversationCountByQueue()
        return json(result.results || result)
      }
      
      case 'response-times': {
        const days = parseInt(url.searchParams.get('days') || '7')
        const result = await db.getResponseTimeStats(days)
        return json(result.results || result)
      }
      
      default:
        return json({ error: 'Tipo de relatório inválido. Use: overview, conversations-by-status, messages-by-day, operator-workload, conversations-by-queue, response-times' }, 400)
    }
  } catch (error) {
    return errorResponse(error)
  }
}