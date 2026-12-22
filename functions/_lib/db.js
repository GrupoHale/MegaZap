import { getQueueNameForDepartment } from '../../src/utils/conversationQueue.js'
import { getPostgresDB } from './postgres.js'

/**
 * PostgreSQL database layer for MegaZap, using D1-compatible query methods.
 * Provides persistent storage for conversations, contacts, companies, operators, messages, etc.
 */

// ===== SCHEMA =====
/*
-- Historical D1 schema reference. Current schema is postgres-migrations/0001_initial_schema.sql.
CREATE TABLE IF NOT EXISTS companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  company_id TEXT,
  initials TEXT,
  color TEXT DEFAULT 'blue',
  origin TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (company_id) REFERENCES companies(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_contacts_phone ON contacts(phone);
CREATE INDEX IF NOT EXISTS idx_contacts_company ON contacts(company_id);

CREATE TABLE IF NOT EXISTS operators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  department_id TEXT,
  role TEXT DEFAULT 'Operador',
  initials TEXT,
  color TEXT DEFAULT 'blue',
  is_active INTEGER DEFAULT 1,
  department_ids TEXT, -- JSON array of department IDs
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS departments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT 'blue',
  queue_name TEXT,
  operator_ids TEXT, -- JSON array of operator IDs
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS conversations (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  name TEXT NOT NULL,
  initials TEXT,
  color TEXT DEFAULT 'blue',
  preview TEXT DEFAULT '',
  time TEXT DEFAULT '',
  unread INTEGER DEFAULT 0,
  queue TEXT,
  department_id TEXT,
  department_name TEXT,
  status TEXT DEFAULT 'Aguardando', -- 'Aguardando', 'Em atendimento', 'Resolvido'
  online INTEGER DEFAULT 1,
  assigned_operator TEXT,
  requires_operator_start INTEGER DEFAULT 0,
  ai_handoff INTEGER DEFAULT 0,
  referral TEXT, -- JSON
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (department_id) REFERENCES departments(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_conversations_phone ON conversations(phone);
CREATE INDEX IF NOT EXISTS idx_conversations_status ON conversations(status);
CREATE INDEX IF NOT EXISTS idx_conversations_assigned ON conversations(assigned_operator);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL,
  phone TEXT NOT NULL,
  from_type TEXT NOT NULL, -- 'customer', 'agent', 'system'
  text TEXT DEFAULT '',
  media TEXT, -- JSON: {type, url, fileName, mimeType, caption, size}
  provider_id TEXT,
  source TEXT, -- 'ai', 'gemini', etc.
  timestamp INTEGER NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  type TEXT, -- 'conversation_event'
  action TEXT, -- 'started', 'ended'
  operator TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_phone ON messages(phone);
CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON messages(timestamp);

CREATE TABLE IF NOT EXISTS quick_replies (
  id TEXT PRIMARY KEY,
  shortcut TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gupshup_id TEXT,
  category TEXT DEFAULT 'UTILITY',
  language TEXT DEFAULT 'Português (BR)',
  status TEXT DEFAULT 'Rascunho', -- 'Rascunho', 'Aprovado'
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS queues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT 'blue',
  operators INTEGER DEFAULT 0,
  active INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS conversation_tags (
  conversation_id TEXT NOT NULL,
  tag_id TEXT NOT NULL,
  PRIMARY KEY (conversation_id, tag_id),
  FOREIGN KEY (conversation_id) REFERENCES conversations(id) ON DELETE CASCADE,
  FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#3B82F6',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS deals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT,
  value REAL,
  need TEXT,
  owner TEXT,
  initials TEXT,
  color TEXT,
  stage TEXT DEFAULT 'Novos leads',
  date TEXT,
  source TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS tickets (
  id TEXT PRIMARY KEY,
  subject TEXT NOT NULL,
  customer TEXT NOT NULL,
  email TEXT,
  initials TEXT,
  color TEXT,
  channel TEXT,
  category TEXT,
  priority TEXT,
  status TEXT,
  assignee TEXT,
  assignee_initials TEXT,
  updated TEXT,
  description TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
*/

export function getDB(env, options = {}) {
  if (env.DATABASE_URL) {
    return getPostgresDB(env, {
      tenantId: env.DATABASE_TENANT_ID || null,
      isPlatformAdmin: env.IS_PLATFORM_ADMIN === true,
      ...options,
    })
  }
  if (env.DB) return env.DB
  throw new Error('DATABASE_URL is not configured for this Worker.')
}

// ===== HELPERS =====
function now() { return Date.now() }
function jsonParse(value, fallback) { try { return JSON.parse(value) } catch { return fallback } }
function jsonStringify(value) { return JSON.stringify(value) }

// ===== COMPANIES =====
export async function getAllCompanies(db) {
  const result = await db.prepare('SELECT * FROM companies ORDER BY name').all()
  return result.results || []
}

export async function getCompanyById(db, id) {
  const result = await db.prepare('SELECT * FROM companies WHERE id = ?').bind(id).first()
  return result || null
}

export async function upsertCompany(db, company) {
  const timestamp = now()
  const exists = await getCompanyById(db, company.id)
  if (exists) {
    await db.prepare(`UPDATE companies SET name = ?, description = ?, updated_at = ? WHERE id = ?`)
      .bind(company.name, company.description || '', timestamp, company.id).run()
  } else {
    await db.prepare(`INSERT INTO companies (id, name, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?)`)
      .bind(company.id, company.name, company.description || '', timestamp, timestamp).run()
  }
  return getCompanyById(db, company.id)
}

export async function deleteCompany(db, id) {
  await db.prepare('DELETE FROM companies WHERE id = ?').bind(id).run()
  await db.prepare('UPDATE contacts SET company_id = NULL, updated_at = ? WHERE company_id = ?').bind(now(), id).run()
}

// ===== CONTACTS =====
export async function getAllContacts(db) {
  const result = await db.prepare('SELECT * FROM contacts ORDER BY name').all()
  return result.results || []
}

export async function getContactById(db, id) {
  const result = await db.prepare('SELECT * FROM contacts WHERE id = ?').bind(id).first()
  return result || null
}

export async function getContactByPhone(db, phone) {
  if (!phone) return null
  const result = await db.prepare('SELECT * FROM contacts WHERE phone = ?').bind(phone).first()
  return result || null
}

export async function upsertContact(db, contact) {
  const timestamp = now()
  const exists = contact.id ? await getContactById(db, contact.id) : null
  const id = contact.id || crypto.randomUUID()
  const initials = contact.initials || contact.name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0].toUpperCase()).join('')
  const color = contact.color || 'blue'

  if (exists) {
    await db.prepare(`UPDATE contacts SET name = ?, phone = ?, email = ?, company_id = ?, initials = ?, color = ?, origin = ?, updated_at = ? WHERE id = ?`)
      .bind(contact.name, contact.phone || '', contact.email || '', contact.company_id || null, initials, color, contact.origin || '', timestamp, id).run()
  } else {
    await db.prepare(`INSERT INTO contacts (id, name, phone, email, company_id, initials, color, origin, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, contact.name, contact.phone || '', contact.email || '', contact.company_id || null, initials, color, contact.origin || '', timestamp, timestamp).run()
  }
  return getContactById(db, id)
}

export async function deleteContact(db, id) {
  await db.prepare('DELETE FROM contacts WHERE id = ?').bind(id).run()
}

// ===== OPERATORS =====
export async function getAllOperators(db) {
  const result = await db.prepare('SELECT * FROM operators WHERE is_active = 1 ORDER BY name').all()
  const rows = result.results || []
  return rows.map(row => ({ ...row, departmentIds: jsonParse(row.department_ids, []) }))
}

export async function getOperatorById(db, id) {
  const result = await db.prepare('SELECT * FROM operators WHERE id = ?').bind(id).first()
  if (!result) return null
  return { ...result, departmentIds: jsonParse(result.department_ids, []) }
}

export async function upsertOperator(db, operator) {
  const timestamp = now()
  const exists = operator.id ? await getOperatorById(db, operator.id) : null
  const id = operator.id || crypto.randomUUID()
  const departmentIds = jsonStringify(operator.department_ids || operator.departmentIds || [])

  if (exists) {
    await db.prepare(`UPDATE operators SET name = ?, email = ?, department_id = ?, role = ?, initials = ?, color = ?, is_active = ?, department_ids = ?, updated_at = ? WHERE id = ?`)
      .bind(operator.name, operator.email || '', operator.department_id || '', operator.role || 'Operador', operator.initials || '', operator.color || 'blue', operator.is_active !== false ? 1 : 0, departmentIds, timestamp, id).run()
  } else {
    await db.prepare(`INSERT INTO operators (id, name, email, department_id, role, initials, color, is_active, department_ids, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, operator.name, operator.email || '', operator.department_id || '', operator.role || 'Operador', operator.initials || '', operator.color || 'blue', operator.is_active !== false ? 1 : 0, departmentIds, timestamp, timestamp).run()
  }
  return getOperatorById(db, id)
}

export async function deleteOperator(db, id) {
  await db.prepare('DELETE FROM operators WHERE id = ?').bind(id).run()
}

// ===== DEPARTMENTS =====
export async function getAllDepartments(db) {
  const result = await db.prepare('SELECT * FROM departments ORDER BY name').all()
  const rows = result.results || []
  return rows.map(row => ({ ...row, operatorIds: jsonParse(row.operator_ids, []) }))
}

export async function getDepartmentById(db, id) {
  const result = await db.prepare('SELECT * FROM departments WHERE id = ?').bind(id).first()
  if (!result) return null
  return { ...result, operatorIds: jsonParse(result.operator_ids, []) }
}

export async function upsertDepartment(db, department) {
  const timestamp = now()
  const exists = department.id ? await getDepartmentById(db, department.id) : null
  const id = department.id || crypto.randomUUID()
  const operatorIds = jsonStringify(department.operatorIds || department.operator_ids || [])

  if (exists) {
    await db.prepare(`UPDATE departments SET name = ?, description = ?, color = ?, queue_name = ?, operator_ids = ?, updated_at = ? WHERE id = ?`)
      .bind(department.name, department.description || '', department.color || 'blue', department.queueName || department.queue_name || '', operatorIds, timestamp, id).run()
  } else {
    await db.prepare(`INSERT INTO departments (id, name, description, color, queue_name, operator_ids, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, department.name, department.description || '', department.color || 'blue', department.queueName || department.queue_name || '', operatorIds, timestamp, timestamp).run()
  }
  return getDepartmentById(db, id)
}

export async function deleteDepartment(db, id) {
  await db.prepare('DELETE FROM departments WHERE id = ?').bind(id).run()
  await db.prepare('UPDATE conversations SET department_id = NULL, department_name = \'\', updated_at = ? WHERE department_id = ?').bind(now(), id).run()
  const operators = await getAllOperators(db)
  for (const op of operators) {
    const newIds = op.departmentIds.filter(d => d !== id)
    if (newIds.length !== op.departmentIds.length) await upsertOperator(db, { ...op, departmentIds: newIds })
  }
}

// ===== QUEUES =====
export async function getAllQueues(db) {
  const result = await db.prepare('SELECT * FROM queues ORDER BY name').all()
  return result.results || []
}

export async function upsertQueue(db, queue) {
  const timestamp = now()
  const exists = queue.id ? await db.prepare('SELECT * FROM queues WHERE id = ?').bind(queue.id).first() : null
  const id = queue.id || crypto.randomUUID()

  if (exists) {
    await db.prepare(`UPDATE queues SET name = ?, description = ?, color = ?, operators = ?, active = ?, updated_at = ? WHERE id = ?`)
      .bind(queue.name, queue.description || '', queue.color || 'blue', queue.operators || 0, queue.active || 0, timestamp, id).run()
  } else {
    await db.prepare(`INSERT INTO queues (id, name, description, color, operators, active, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, queue.name, queue.description || '', queue.color || 'blue', queue.operators || 0, queue.active || 0, timestamp, timestamp).run()
  }
  return db.prepare('SELECT * FROM queues WHERE id = ?').bind(id).first()
}

// ===== CONVERSATIONS =====
export async function getAllConversations(db, filters = {}) {
  let sql = 'SELECT * FROM conversations WHERE 1=1'
  const params = []

  if (filters.status) { sql += ' AND status = ?'; params.push(filters.status) }
  if (filters.assigned_operator) { sql += ' AND assigned_operator = ?'; params.push(filters.assigned_operator) }
  if (filters.queue) { sql += ' AND queue = ?'; params.push(filters.queue) }
  if (filters.search) { sql += ' AND (name LIKE ? OR phone LIKE ?)'; params.push(`%${filters.search}%`, `%${filters.search}%`) }
  if (filters.phone) { sql += ' AND phone = ?'; params.push(filters.phone) }
  if (filters.id) { sql += ' AND id = ?'; params.push(filters.id) }

  sql += ' ORDER BY updated_at DESC'
  if (filters.limit) { sql += ' LIMIT ?'; params.push(filters.limit) }
  if (filters.offset) { sql += ' OFFSET ?'; params.push(filters.offset) }

  const result = await db.prepare(sql).bind(...params).all()
  return result.results || []
}

export async function getConversationById(db, id) {
  const result = await db.prepare('SELECT * FROM conversations WHERE id = ?').bind(id).first()
  return result || null
}

export async function getConversationByPhone(db, phone, status = null) {
  let sql = 'SELECT * FROM conversations WHERE phone = ?'
  const params = [phone]
  if (status) { sql += ' AND status = ?'; params.push(status) }
  sql += ' ORDER BY updated_at DESC LIMIT 1'
  const result = await db.prepare(sql).bind(...params).first()
  return result || null
}

export async function upsertConversation(db, conversation) {
  const timestamp = now()
  const exists = conversation.id ? await getConversationById(db, conversation.id) : null
  const id = conversation.id || `gupshup-${conversation.phone}`
  const referral = conversation.referral ? jsonStringify(conversation.referral) : null

  if (exists) {
    await db.prepare(`UPDATE conversations SET phone = ?, name = ?, initials = ?, color = ?, preview = ?, time = ?, unread = ?, queue = ?, department_id = ?, department_name = ?, status = ?, online = ?, assigned_operator = ?, requires_operator_start = ?, ai_handoff = ?, referral = ?, updated_at = ? WHERE id = ?`)
      .bind(conversation.phone, conversation.name, conversation.initials || '', conversation.color || 'blue', conversation.preview || '', conversation.time || '', conversation.unread || 0, conversation.queue || '', conversation.department_id || null, conversation.department_name || '', conversation.status || 'Aguardando', conversation.online !== false ? 1 : 0, conversation.assigned_operator || null, conversation.requires_operator_start ? 1 : 0, conversation.ai_handoff ? 1 : 0, referral, timestamp, id).run()
  } else {
    await db.prepare(`INSERT INTO conversations (id, phone, name, initials, color, preview, time, unread, queue, department_id, department_name, status, online, assigned_operator, requires_operator_start, ai_handoff, referral, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(id, conversation.phone, conversation.name, conversation.initials || '', conversation.color || 'blue', conversation.preview || '', conversation.time || '', conversation.unread || 0, conversation.queue || '', conversation.department_id || null, conversation.department_name || '', conversation.status || 'Aguardando', conversation.online !== false ? 1 : 0, conversation.assigned_operator || null, conversation.requires_operator_start ? 1 : 0, conversation.ai_handoff ? 1 : 0, referral, timestamp, timestamp).run()
  }
  return getConversationById(db, id)
}

export async function updateConversationStatus(db, phone, status, assignedOperator = null, operatorName = null) {
  const timestamp = now()
  const conversation = await getConversationByPhone(db, phone)
  if (!conversation) return null

  const updates = { ...conversation, status, updated_at: timestamp }
  if (status === 'Em atendimento') {
    updates.assigned_operator = assignedOperator || operatorName || 'Ana Carolina'
    updates.requires_operator_start = 0
    updates.ai_handoff = 0
    if (updates.queue === 'Chatbot') updates.queue = getQueueNameForDepartment(updates.department_name)
  } else if (status === 'Aguardando') {
    updates.assigned_operator = null
    updates.requires_operator_start = 1
  } else if (status === 'Resolvido') {
    updates.assigned_operator = null
    updates.requires_operator_start = 0
  }
  return upsertConversation(db, updates)
}

// ===== MESSAGES =====
export async function getMessagesByConversation(db, conversationId, limit = 100, offset = 0) {
  const result = await db.prepare(`SELECT * FROM messages WHERE conversation_id = ? ORDER BY timestamp ASC LIMIT ? OFFSET ?`).bind(conversationId, limit, offset).all()
  return result.results || []
}

export async function getMessagesByPhone(db, phone, limit = 100, offset = 0) {
  const result = await db.prepare(`SELECT * FROM messages WHERE phone = ? ORDER BY timestamp ASC LIMIT ? OFFSET ?`).bind(phone, limit, offset).all()
  return result.results || []
}

export async function getMessageById(db, id) {
  const result = await db.prepare('SELECT * FROM messages WHERE id = ?').bind(id).first()
  return result || null
}

export async function getMessageByProviderId(db, providerId) {
  const result = await db.prepare('SELECT * FROM messages WHERE provider_id = ?').bind(providerId).first()
  return result || null
}

export async function addMessage(db, message) {
  const timestamp = now()
  const id = message.id || crypto.randomUUID()
  const media = message.media ? jsonStringify(message.media) : null

  await db.prepare(`INSERT INTO messages (id, conversation_id, phone, from_type, text, media, provider_id, source, timestamp, date, time, type, action, operator, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
    .bind(id, message.conversation_id, message.phone, message.from, message.text || '', media, message.provider_id || null, message.source || null, message.timestamp || timestamp, message.date || '', message.time || '', message.type || null, message.action || null, message.operatorName || message.operator || null, timestamp).run()

  await db.prepare(`UPDATE conversations SET preview = ?, time = ?, unread = unread + ?, updated_at = ? WHERE id = ?`).bind(message.text || '', message.time || '', message.from === 'customer' ? 1 : 0, timestamp, message.conversation_id).run()

  return getMessageById(db, id)
}

export async function appendConversationEvent(db, messages, previousStatus, nextStatus, operatorName) {
  const action = nextStatus === 'Em atendimento' && previousStatus !== 'Em atendimento' ? 'started' : nextStatus === 'Resolvido' && previousStatus === 'Em atendimento' ? 'ended' : null
  if (!action) return null

  const operator = typeof operatorName === 'string' && operatorName.trim() ? operatorName.trim().slice(0, 100) : 'Um operador'
  const now = new Date()
  const message = { id: `event-${crypto.randomUUID()}`, conversation_id: messages[0]?.conversation_id || '', phone: messages[0]?.phone || '', from_type: 'system', text: `${operator} ${action === 'started' ? 'iniciou' : 'encerrou'} o atendimento`, type: 'conversation_event', action, operator, timestamp: now.getTime(), date: now.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' }), time: now.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }) }
  return addMessage(db, message)
}

// ===== QUICK REPLIES =====
export async function getAllQuickReplies(db) {
  const result = await db.prepare('SELECT * FROM quick_replies ORDER BY shortcut').all()
  return result.results || []
}

export async function upsertQuickReply(db, reply) {
  const timestamp = now()
  const exists = reply.id ? await db.prepare('SELECT * FROM quick_replies WHERE id = ?').bind(reply.id).first() : null
  const id = reply.id || crypto.randomUUID()

  if (exists) {
    await db.prepare('UPDATE quick_replies SET shortcut = ?, title = ?, message = ?, updated_at = ? WHERE id = ?').bind(reply.shortcut, reply.title, reply.message, timestamp, id).run()
  } else {
    await db.prepare('INSERT INTO quick_replies (id, shortcut, title, message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)').bind(id, reply.shortcut, reply.title, reply.message, timestamp, timestamp).run()
  }
  return db.prepare('SELECT * FROM quick_replies WHERE id = ?').bind(id).first()
}

// ===== TEMPLATES =====
export async function getAllTemplates(db) {
  const result = await db.prepare('SELECT * FROM templates ORDER BY name').all()
  return result.results || []
}

export async function getTemplateById(db, id) {
  const result = await db.prepare('SELECT * FROM templates WHERE id = ?').bind(id).first()
  return result || null
}

export async function upsertTemplate(db, template) {
  const timestamp = now()
  const exists = template.id ? await getTemplateById(db, template.id) : null
  const id = template.id || crypto.randomUUID()

  if (exists) {
    await db.prepare(`UPDATE templates SET name = ?, gupshup_id = ?, category = ?, language = ?, status = ?, message = ?, updated_at = ? WHERE id = ?`).bind(template.name, template.gupshup_id || template.gupshupId || '', template.category || 'UTILITY', template.language || 'Português (BR)', template.status || 'Rascunho', template.message, timestamp, id).run()
  } else {
    await db.prepare(`INSERT INTO templates (id, name, gupshup_id, category, language, status, message, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, template.name, template.gupshup_id || template.gupshupId || '', template.category || 'UTILITY', template.language || 'Português (BR)', template.status || 'Rascunho', template.message, timestamp, timestamp).run()
  }
  return getTemplateById(db, id)
}

export async function deleteTemplate(db, id) {
  await db.prepare('DELETE FROM templates WHERE id = ?').bind(id).run()
}

// ===== TAGS =====
export async function getAllTags(db) {
  const result = await db.prepare('SELECT * FROM tags ORDER BY name').all()
  return result.results || []
}

export async function getConversationTags(db, conversationId) {
  const result = await db.prepare(`SELECT t.* FROM tags t JOIN conversation_tags ct ON t.id = ct.tag_id WHERE ct.conversation_id = ?`).bind(conversationId).all()
  return result.results || []
}

export async function setConversationTags(db, conversationId, tagIds) {
  await db.prepare('DELETE FROM conversation_tags WHERE conversation_id = ?').bind(conversationId).run()
  for (const tagId of tagIds) {
    await db.prepare('INSERT INTO conversation_tags (conversation_id, tag_id) VALUES (?, ?) ON CONFLICT (conversation_id, tag_id) DO NOTHING').bind(conversationId, tagId).run()
  }
}

export async function upsertTag(db, tag) {
  const timestamp = now()
  const exists = tag.id ? await db.prepare('SELECT * FROM tags WHERE id = ?').bind(tag.id).first() : null
  const id = tag.id || crypto.randomUUID()

  if (exists) {
    await db.prepare('UPDATE tags SET name = ?, color = ?, updated_at = ? WHERE id = ?').bind(tag.name, tag.color || '#3B82F6', timestamp, id).run()
  } else {
    await db.prepare('INSERT INTO tags (id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)').bind(id, tag.name, tag.color || '#3B82F6', timestamp, timestamp).run()
  }
  return db.prepare('SELECT * FROM tags WHERE id = ?').bind(id).first()
}

export async function deleteTag(db, id) {
  await db.prepare('DELETE FROM tags WHERE id = ?').bind(id).run()
}

// ===== DEALS =====
export async function getAllDeals(db) {
  const result = await db.prepare('SELECT * FROM deals ORDER BY date DESC').all()
  return result.results || []
}

export async function upsertDeal(db, deal) {
  const timestamp = now()
  const exists = deal.id ? await db.prepare('SELECT * FROM deals WHERE id = ?').bind(deal.id).first() : null
  const id = deal.id || String(Date.now())

  if (exists) {
    await db.prepare(`UPDATE deals SET name = ?, company = ?, value = ?, need = ?, owner = ?, initials = ?, color = ?, stage = ?, date = ?, source = ?, updated_at = ? WHERE id = ?`).bind(deal.name, deal.company || '', deal.value || null, deal.need || '', deal.owner || '', deal.initials || '', deal.color || 'blue', deal.stage || 'Novos leads', deal.date || '', deal.source || '', timestamp, id).run()
  } else {
    await db.prepare(`INSERT INTO deals (id, name, company, value, need, owner, initials, color, stage, date, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, deal.name, deal.company || '', deal.value || null, deal.need || '', deal.owner || '', deal.initials || '', deal.color || 'blue', deal.stage || 'Novos leads', deal.date || '', deal.source || '', timestamp, timestamp).run()
  }
  return db.prepare('SELECT * FROM deals WHERE id = ?').bind(id).first()
}

// ===== TICKETS =====
export async function getAllTickets(db) {
  const result = await db.prepare('SELECT * FROM tickets ORDER BY updated DESC').all()
  return result.results || []
}

export async function upsertTicket(db, ticket) {
  const timestamp = now()
  const exists = ticket.id ? await db.prepare('SELECT * FROM tickets WHERE id = ?').bind(ticket.id).first() : null
  const id = ticket.id || `TK-${Date.now()}`

  if (exists) {
    await db.prepare(`UPDATE tickets SET subject = ?, customer = ?, email = ?, initials = ?, color = ?, channel = ?, category = ?, priority = ?, status = ?, assignee = ?, assignee_initials = ?, updated = ?, description = ?, updated_at = ? WHERE id = ?`).bind(ticket.subject, ticket.customer, ticket.email || '', ticket.initials || '', ticket.color || 'blue', ticket.channel || '', ticket.category || '', ticket.priority || '', ticket.status || '', ticket.assignee || '', ticket.assigneeInitials || ticket.assignee_initials || '', ticket.updated || '', ticket.description || '', timestamp, id).run()
  } else {
    await db.prepare(`INSERT INTO tickets (id, subject, customer, email, initials, color, channel, category, priority, status, assignee, assignee_initials, updated, description, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(id, ticket.subject, ticket.customer, ticket.email || '', ticket.initials || '', ticket.color || 'blue', ticket.channel || '', ticket.category || '', ticket.priority || '', ticket.status || '', ticket.assignee || '', ticket.assigneeInitials || ticket.assignee_initials || '', ticket.updated || '', ticket.description || '', timestamp, timestamp).run()
  }
  return db.prepare('SELECT * FROM tickets WHERE id = ?').bind(id).first()
}