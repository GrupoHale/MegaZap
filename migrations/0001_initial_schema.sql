-- Contatos
CREATE TABLE contacts (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  email TEXT,
  company TEXT,
  initials TEXT,
  color TEXT,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
  updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

-- Conversas
CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  contact_id TEXT NOT NULL REFERENCES contacts(id),
  phone TEXT NOT NULL,
  name TEXT NOT NULL,
  initials TEXT,
  color TEXT,
  preview TEXT,
  time TEXT,
  unread INTEGER DEFAULT 0,
  queue TEXT,
  department_id TEXT,
  department_name TEXT,
  status TEXT NOT NULL DEFAULT 'Aguardando',
  online INTEGER DEFAULT 1,
  assigned_operator TEXT,
  requires_operator_start INTEGER DEFAULT 0,
  ai_handoff INTEGER DEFAULT 0,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
  updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

-- Mensagens
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id),
  phone TEXT NOT NULL,
  direction TEXT NOT NULL,
  text TEXT,
  type TEXT,
  media_url TEXT,
  media_type TEXT,
  media_filename TEXT,
  media_mime_type TEXT,
  media_size INTEGER,
  provider_id TEXT,
  timestamp INTEGER NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

-- Webhooks processados (idempotência)
CREATE TABLE processed_webhooks (
  id TEXT PRIMARY KEY,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

-- Operadores
CREATE TABLE operators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  email TEXT UNIQUE,
  department_id TEXT,
  is_active INTEGER DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

-- Tags para contatos/conversas
CREATE TABLE tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  color TEXT,
  created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

-- Relacionamento conversa-tags
CREATE TABLE conversation_tags (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (conversation_id, tag_id)
);

-- Índices para performance
CREATE INDEX idx_contacts_phone ON contacts(phone);
CREATE INDEX idx_conversations_phone ON conversations(phone);
CREATE INDEX idx_conversations_status ON conversations(status);
CREATE INDEX idx_conversations_assigned_operator ON conversations(assigned_operator);
CREATE INDEX idx_conversations_updated_at ON conversations(updated_at DESC);
CREATE INDEX idx_messages_conversation ON messages(conversation_id);
CREATE INDEX idx_messages_phone ON messages(phone);
CREATE INDEX idx_messages_timestamp ON messages(timestamp DESC);
CREATE INDEX idx_messages_provider_id ON messages(provider_id);
CREATE INDEX idx_processed_webhooks_id ON processed_webhooks(id);
CREATE INDEX idx_operators_name ON operators(name);