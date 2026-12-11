export class Database {
  constructor(env) {
    this.db = env.DB;
    this.env = env;
  }

  // ===== CONTACTS =====
  async upsertContact(contact) {
    const now = Date.now();
    await this.db.prepare(`
      INSERT INTO contacts (id, phone, name, email, company, initials, color, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(phone) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        company = excluded.company,
        initials = excluded.initials,
        color = excluded.color,
        updated_at = excluded.updated_at
    `).bind(
      contact.id, contact.phone, contact.name,
      contact.email || '', contact.company || '',
      contact.initials, contact.color,
      contact.created_at || now, now
    ).run();
  }

  async getContactByPhone(phone) {
    return this.db.prepare('SELECT * FROM contacts WHERE phone = ?').bind(phone).first();
  }

  async getAllContacts() {
    return this.db.prepare('SELECT * FROM contacts ORDER BY name').all();
  }

  async getContactById(id) {
    return this.db.prepare('SELECT * FROM contacts WHERE id = ?').bind(id).first();
  }

  // ===== CONVERSATIONS =====
  async upsertConversation(conv) {
    const now = Date.now();
    await this.db.prepare(`
      INSERT INTO conversations (
        id, contact_id, phone, name, initials, color, preview, time, unread,
        queue, department_id, department_name, status, online, assigned_operator,
        requires_operator_start, ai_handoff, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        contact_id = excluded.contact_id,
        phone = excluded.phone,
        name = excluded.name,
        initials = excluded.initials,
        color = excluded.color,
        preview = excluded.preview,
        time = excluded.time,
        unread = excluded.unread,
        queue = excluded.queue,
        department_id = excluded.department_id,
        department_name = excluded.department_name,
        status = excluded.status,
        online = excluded.online,
        assigned_operator = excluded.assigned_operator,
        requires_operator_start = excluded.requires_operator_start,
        ai_handoff = excluded.ai_handoff,
        updated_at = excluded.updated_at
    `).bind(
      conv.id, conv.contact_id || conv.id, conv.phone, conv.name,
      conv.initials, conv.color, conv.preview || '', conv.time || '',
      conv.unread || 0, conv.queue || '', conv.department_id || '',
      conv.department_name || '', conv.status, conv.online ? 1 : 0,
      conv.assigned_operator || '', conv.requires_operator_start ? 1 : 0,
      conv.ai_handoff ? 1 : 0, conv.created_at || now, now
    ).run();
  }

  async getConversationByPhone(phone, status = null) {
    let query = 'SELECT * FROM conversations WHERE phone = ?';
    const params = [phone];
    if (status) {
      query += ' AND status = ?';
      params.push(status);
    }
    query += ' ORDER BY updated_at DESC LIMIT 1';
    return this.db.prepare(query).bind(...params).first();
  }

  async getConversationById(id) {
    return this.db.prepare('SELECT * FROM conversations WHERE id = ?').bind(id).first();
  }
  async getAllConversations(filters = {}) {
    let query = `
      SELECT c.*, co.name as contact_name, co.email as contact_email
      FROM conversations c
      LEFT JOIN contacts co ON c.contact_id = co.id
    `;
    const conditions = [];
    const params = [];

    if (filters.status) {
      conditions.push('c.status = ?');
      params.push(filters.status);
    }
    if (filters.assigned_operator) {
      conditions.push('c.assigned_operator = ?');
      params.push(filters.assigned_operator);
    }
    if (filters.queue) {
      conditions.push('c.queue = ?');
      params.push(filters.queue);
    }
    if (filters.search) {
      conditions.push('(c.name LIKE ? OR c.phone LIKE ? OR co.name LIKE ? OR co.email LIKE ?)');
      const searchTerm = `%${filters.search}%`;
      params.push(searchTerm, searchTerm, searchTerm, searchTerm);
    }

    if (conditions.length) {
      query += ' WHERE ' + conditions.join(' AND ');
    }

    query += ' ORDER BY c.updated_at DESC';

    if (filters.limit) {
      query += ' LIMIT ?';
      params.push(filters.limit);
    }
    if (filters.offset) {
      query += ' OFFSET ?';
      params.push(filters.offset);
    }

    return this.db.prepare(query).bind(...params).all();
  }

  async updateConversationStatus(id, status, operator = null) {
    const now = Date.now();
    let query = 'UPDATE conversations SET status = ?, updated_at = ?';
    const params = [status, now];
    if (operator) {
      query += ', assigned_operator = ?';
      params.push(operator);
    }
    if (status === 'Em atendimento') {
      query += ', requires_operator_start = 0';
    }
    if (status === 'Resolvido') {
      query += ', requires_operator_start = 1, assigned_operator = NULL';
    }
    query += ' WHERE id = ?';
    params.push(id);
    return this.db.prepare(query).bind(...params).run();
  }

  async updateConversation(id, updates) {
    const now = Date.now();
    const allowedFields = [
      'name', 'initials', 'color', 'preview', 'time', 'unread',
      'queue', 'department_id', 'department_name', 'status', 'online',
      'assigned_operator', 'requires_operator_start', 'ai_handoff'
    ];
    const setClause = [];
    const params = [];
    for (const [key, value] of Object.entries(updates)) {
      if (allowedFields.includes(key)) {
        setClause.push(`${key} = ?`);
        params.push(value);
      }
    }
    if (!setClause.length) return;
    setClause.push('updated_at = ?');
    params.push(now);
    params.push(id);
    await this.db.prepare(`UPDATE conversations SET ${setClause.join(', ')} WHERE id = ?`).bind(...params).run();
  }
  // ===== MESSAGES =====
  async insertMessage(message) {
    await this.db.prepare(`
      INSERT INTO messages (
        id, conversation_id, phone, direction, text, type,
        media_url, media_type, media_filename, media_mime_type, media_size,
        provider_id, timestamp, date, time, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO NOTHING
    `).bind(
      message.id, message.conversation_id, message.phone,
      message.direction, message.text || '', message.type || 'text',
      message.media_url || '', message.media_type || '',
      message.media_filename || '', message.media_mime_type || '',
      message.media_size || 0, message.provider_id || '',
      message.timestamp, message.date, message.time, Date.now()
    ).run();
  }

  async getMessagesByPhone(phone, limit = 100, offset = 0) {
    return this.db.prepare(`
      SELECT * FROM messages WHERE phone = ?
      ORDER BY timestamp DESC LIMIT ? OFFSET ?
    `).bind(phone, limit, offset).all();
  }

  async getMessagesByConversation(conversationId, limit = 100, offset = 0) {
    return this.db.prepare(`
      SELECT * FROM messages WHERE conversation_id = ?
      ORDER BY timestamp ASC LIMIT ? OFFSET ?
    `).bind(conversationId, limit, offset).all();
  }

  async getMessageById(id) {
    return this.db.prepare('SELECT * FROM messages WHERE id = ?').bind(id).first();
  }

  async getMessageByProviderId(providerId) {
    return this.db.prepare('SELECT * FROM messages WHERE provider_id = ?').bind(providerId).first();
  }

  // ===== WEBHOOKS =====
  async isWebhookProcessed(id) {
    const result = await this.db.prepare('SELECT 1 FROM processed_webhooks WHERE id = ?').bind(id).first();
    return !!result;
  }

  async markWebhookProcessed(id) {
    await this.db.prepare('INSERT OR IGNORE INTO processed_webhooks (id) VALUES (?)').bind(id).run();
  }

  // ===== OPERATORS =====
  async getOperators(activeOnly = true) {
    let query = 'SELECT * FROM operators';
    if (activeOnly) query += ' WHERE is_active = 1';
    query += ' ORDER BY name';
    return this.db.prepare(query).all();
  }

  async getOperatorById(id) {
    return this.db.prepare('SELECT * FROM operators WHERE id = ?').bind(id).first();
  }

  async upsertOperator(operator) {
    const now = Date.now();
    await this.db.prepare(`
      INSERT INTO operators (id, name, email, department_id, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        email = excluded.email,
        department_id = excluded.department_id,
        is_active = excluded.is_active
    `).bind(operator.id, operator.name, operator.email || '', operator.department_id || '', operator.is_active ? 1 : 0, now).run();
  }

  async deleteOperator(id) {
    await this.db.prepare('DELETE FROM operators WHERE id = ?').bind(id).run();
  }

  // ===== TAGS =====
  async getTags() {
    return this.db.prepare('SELECT * FROM tags ORDER BY name').all();
  }

  async upsertTag(tag) {
    const now = Date.now();
    await this.db.prepare(`
      INSERT INTO tags (id, name, color, created_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        color = excluded.color
    `).bind(tag.id, tag.name, tag.color || '#3B82F6', now).run();
  }

  async deleteTag(id) {
    await this.db.prepare('DELETE FROM tags WHERE id = ?').bind(id).run();
  }

  async setConversationTags(conversationId, tagIds) {
    await this.db.prepare('DELETE FROM conversation_tags WHERE conversation_id = ?').bind(conversationId).run();
    if (tagIds.length) {
      for (const tagId of tagIds) {
        await this.db.prepare(`
          INSERT OR IGNORE INTO conversation_tags (conversation_id, tag_id) VALUES (?, ?)
        `).bind(conversationId, tagId).run();
      }
    }
  }

  async getConversationTags(conversationId) {
    return this.db.prepare(`
      SELECT t.* FROM tags t
      JOIN conversation_tags ct ON t.id = ct.tag_id
      WHERE ct.conversation_id = ?
    `).bind(conversationId).all();
  }
  // ===== ANALYTICS =====
  async getOverviewStats() {
    const [totalContacts, totalConversations, totalMessages, openConversations] = await Promise.all([
      this.db.prepare('SELECT COUNT(*) as count FROM contacts').first(),
      this.db.prepare('SELECT COUNT(*) as count FROM conversations').first(),
      this.db.prepare('SELECT COUNT(*) as count FROM messages').first(),
      this.db.prepare("SELECT COUNT(*) as count FROM conversations WHERE status != 'Resolvido'").first()
    ]);
    return {
      totalContacts: totalContacts?.count || 0,
      totalConversations: totalConversations?.count || 0,
      totalMessages: totalMessages?.count || 0,
      openConversations: openConversations?.count || 0
    };
  }

  async getConversationsByStatus() {
    return this.db.prepare(`
      SELECT status, COUNT(*) as count 
      FROM conversations 
      GROUP BY status
    `).all();
  }

  async getMessagesByDay(days = 30) {
    return this.db.prepare(`
      SELECT date, COUNT(*) as count 
      FROM messages 
      WHERE timestamp > ?
      GROUP BY date 
      ORDER BY date DESC
    `).bind(Date.now() - days * 24 * 60 * 60 * 1000).all();
  }

  async getOperatorWorkload() {
    return this.db.prepare(`
      SELECT assigned_operator as operator, COUNT(*) as count 
      FROM conversations 
      WHERE assigned_operator IS NOT NULL AND status = 'Em atendimento'
      GROUP BY assigned_operator
    `).all();
  }

  async getConversationCountByQueue() {
    return this.db.prepare(`
      SELECT queue, COUNT(*) as count 
      FROM conversations 
      WHERE queue IS NOT NULL AND queue != ''
      GROUP BY queue
    `).all();
  }

  async getResponseTimeStats(days = 7) {
    return this.db.prepare(`
      SELECT 
        c.assigned_operator as operator,
        AVG(m.timestamp - c.created_at) as avg_first_response_ms,
        COUNT(*) as conversations_count
      FROM conversations c
      JOIN messages m ON m.conversation_id = c.id
      WHERE c.status != 'Aguardando' 
        AND m.direction = 'operator'
        AND c.created_at > ?
      GROUP BY c.assigned_operator
    `).bind(Date.now() - days * 24 * 60 * 60 * 1000).all();
  }

  // ===== SYNC HELPERS =====
  async syncContactFromState(contact) {
    await this.upsertContact({
      id: contact.id,
      phone: contact.phone,
      name: contact.name,
      email: contact.email || '',
      company: contact.company || 'Pessoa física',
      initials: contact.initials,
      color: contact.color,
      created_at: contact.created_at
    });
  }

  async syncConversationFromState(conv) {
    await this.upsertConversation({
      id: conv.id,
      contact_id: conv.id,
      phone: conv.phone,
      name: conv.name,
      initials: conv.initials,
      color: conv.color,
      preview: conv.preview,
      time: conv.time,
      unread: conv.unread,
      queue: conv.queue,
      department_id: conv.departmentId,
      department_name: conv.departmentName,
      status: conv.status,
      online: conv.online,
      assigned_operator: conv.assignedOperator,
      requires_operator_start: conv.requiresOperatorStart,
      ai_handoff: conv.aiHandoff,
      created_at: conv.created_at
    });
  }

  async syncMessageFromState(message, phone, conversationId) {
    await this.insertMessage({
      id: message.id,
      conversation_id: conversationId,
      phone: phone,
      direction: message.from,
      text: message.text,
      type: message.type || (message.media ? message.media.type : 'text'),
      media_url: message.media?.url,
      media_type: message.media?.type,
      media_filename: message.media?.fileName,
      media_mime_type: message.media?.mimeType,
      media_size: message.media?.size,
      provider_id: message.providerId,
      timestamp: message.timestamp,
      date: message.date,
      time: message.time
    });
  }
}

export function getDB(env) {
  return new Database(env);
}