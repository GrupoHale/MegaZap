import { json, errorResponse, requireAuth } from '../_lib/inbox.js'
import { getDB } from '../_lib/db.js'

function checkAuth(request) {
  const session = requireAuth(request)
  if (!session) return { error: json({ error: 'Não autenticado' }, 401) }
  return { session }
}

export async function onRequestGet({ env, request }) {
  const auth = checkAuth(request)
  if (auth.error) return auth.error

  try {
    const db = getDB(env)
    
    const [
      contacts,
      operators,
      departments,
      tags,
      templates,
      quickReplies,
      queues
    ] = await Promise.all([
      db.getAllContacts(),
      db.getOperators(false),
      db.db.prepare('SELECT * FROM departments ORDER BY name').all(),
      db.getTags(),
      db.db.prepare('SELECT * FROM templates ORDER BY name').all(),
      db.db.prepare('SELECT * FROM quick_replies ORDER BY shortcut').all(),
      db.db.prepare('SELECT * FROM queues ORDER BY name').all()
    ])

    return json({
      contacts: contacts.results || contacts,
      operators: operators.results || operators,
      departments: departments.results || departments,
      tags: tags.results || tags,
      templates: templates.results || templates,
      quickReplies: quickReplies.results || quickReplies,
      queues: queues.results || queues
    })
  } catch (error) {
    return errorResponse(error)
  }
}