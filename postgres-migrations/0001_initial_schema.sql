CREATE TABLE IF NOT EXISTS megazap.app_data (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  company_id TEXT REFERENCES megazap.companies(id) ON DELETE SET NULL,
  initials TEXT,
  color TEXT DEFAULT 'blue',
  origin TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_contacts_phone ON megazap.contacts(phone);
CREATE INDEX IF NOT EXISTS idx_contacts_company ON megazap.contacts(company_id);

CREATE TABLE IF NOT EXISTS megazap.operators (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT,
  department_id TEXT,
  role TEXT DEFAULT 'Operador',
  initials TEXT,
  color TEXT DEFAULT 'blue',
  is_active INTEGER DEFAULT 1,
  department_ids TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.departments (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT 'blue',
  queue_name TEXT,
  operator_ids TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.conversations (
  id TEXT PRIMARY KEY,
  phone TEXT NOT NULL,
  name TEXT NOT NULL,
  initials TEXT,
  color TEXT DEFAULT 'blue',
  preview TEXT DEFAULT '',
  time TEXT DEFAULT '',
  unread INTEGER DEFAULT 0,
  queue TEXT,
  department_id TEXT REFERENCES megazap.departments(id) ON DELETE SET NULL,
  department_name TEXT,
  status TEXT DEFAULT 'Aguardando',
  online INTEGER DEFAULT 1,
  assigned_operator TEXT,
  requires_operator_start INTEGER DEFAULT 0,
  ai_handoff INTEGER DEFAULT 0,
  referral TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_conversations_phone ON megazap.conversations(phone);
CREATE INDEX IF NOT EXISTS idx_conversations_status ON megazap.conversations(status);
CREATE INDEX IF NOT EXISTS idx_conversations_assigned ON megazap.conversations(assigned_operator);

CREATE TABLE IF NOT EXISTS megazap.messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES megazap.conversations(id) ON DELETE CASCADE,
  phone TEXT NOT NULL,
  from_type TEXT NOT NULL,
  text TEXT DEFAULT '',
  media TEXT,
  provider_id TEXT,
  source TEXT,
  timestamp BIGINT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  type TEXT,
  action TEXT,
  operator TEXT,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation ON megazap.messages(conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_phone ON megazap.messages(phone);
CREATE INDEX IF NOT EXISTS idx_messages_timestamp ON megazap.messages(timestamp);

CREATE TABLE IF NOT EXISTS megazap.quick_replies (
  id TEXT PRIMARY KEY,
  shortcut TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.templates (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  gupshup_id TEXT,
  category TEXT DEFAULT 'UTILITY',
  language TEXT DEFAULT 'Português (BR)',
  status TEXT DEFAULT 'Rascunho',
  message TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.queues (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  color TEXT DEFAULT 'blue',
  operators INTEGER DEFAULT 0,
  active INTEGER DEFAULT 0,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.tags (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  color TEXT DEFAULT '#3B82F6',
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.conversation_tags (
  conversation_id TEXT NOT NULL REFERENCES megazap.conversations(id) ON DELETE CASCADE,
  tag_id TEXT NOT NULL REFERENCES megazap.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (conversation_id, tag_id)
);

CREATE TABLE IF NOT EXISTS megazap.deals (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  company TEXT,
  value DOUBLE PRECISION,
  need TEXT,
  owner TEXT,
  initials TEXT,
  color TEXT,
  stage TEXT DEFAULT 'Novos leads',
  date TEXT,
  source TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.tickets (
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
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE IF NOT EXISTS megazap.users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'user')),
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower ON megazap.users (LOWER(email));

CREATE TABLE IF NOT EXISTS megazap.user_sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES megazap.users(id) ON DELETE CASCADE,
  expires_at BIGINT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_user_sessions_expiry ON megazap.user_sessions(expires_at);
