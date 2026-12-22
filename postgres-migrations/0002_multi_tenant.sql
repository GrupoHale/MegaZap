CREATE TABLE IF NOT EXISTS megazap.environments (
  id UUID PRIMARY KEY,
  name TEXT NOT NULL,
  owner_name TEXT NOT NULL,
  email TEXT NOT NULL,
  plan TEXT NOT NULL DEFAULT 'Essencial',
  monthly_fee NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (monthly_fee >= 0),
  billing_status TEXT NOT NULL DEFAULT 'Em dia' CHECK (billing_status IN ('Em dia', 'Pendente')),
  is_blocked BOOLEAN NOT NULL DEFAULT FALSE,
  features JSONB NOT NULL DEFAULT '{"Atendimento":true,"CRM":false,"Agenda":false,"Rotina":false,"Tickets":false}'::jsonb,
  webhook_token TEXT NOT NULL UNIQUE,
  gupshup_app_id TEXT,
  gupshup_source TEXT,
  gupshup_app_name TEXT,
  gupshup_api_key_encrypted TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL
);

ALTER TABLE megazap.users
  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.user_sessions
  ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.user_sessions
  ADD COLUMN IF NOT EXISTS impersonated_tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;

ALTER TABLE megazap.app_data DROP CONSTRAINT IF EXISTS app_data_pkey;
ALTER TABLE megazap.app_data ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_app_data_tenant_key
  ON megazap.app_data (tenant_id, key);

ALTER TABLE megazap.companies ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.contacts ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.operators ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.departments ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.conversations ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.messages ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.quick_replies ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.templates ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.queues ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.conversation_tags ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.tags ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.deals ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
ALTER TABLE megazap.tickets ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES megazap.environments(id) ON DELETE RESTRICT;
CREATE TABLE IF NOT EXISTS megazap.announcements (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL REFERENCES megazap.environments(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  created_by TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_users_tenant ON megazap.users(tenant_id);
CREATE INDEX IF NOT EXISTS idx_user_sessions_tenant ON megazap.user_sessions(tenant_id);
CREATE INDEX IF NOT EXISTS idx_environments_email_lower ON megazap.environments(LOWER(email));
CREATE INDEX IF NOT EXISTS idx_announcements_tenant ON megazap.announcements(tenant_id);
CREATE INDEX IF NOT EXISTS idx_app_data_tenant ON megazap.app_data(tenant_id);
CREATE INDEX IF NOT EXISTS idx_companies_tenant ON megazap.companies(tenant_id);
CREATE INDEX IF NOT EXISTS idx_contacts_tenant ON megazap.contacts(tenant_id);
CREATE INDEX IF NOT EXISTS idx_operators_tenant ON megazap.operators(tenant_id);
CREATE INDEX IF NOT EXISTS idx_departments_tenant ON megazap.departments(tenant_id);
CREATE INDEX IF NOT EXISTS idx_conversations_tenant ON megazap.conversations(tenant_id);
CREATE INDEX IF NOT EXISTS idx_messages_tenant ON megazap.messages(tenant_id);
CREATE INDEX IF NOT EXISTS idx_quick_replies_tenant ON megazap.quick_replies(tenant_id);
CREATE INDEX IF NOT EXISTS idx_templates_tenant ON megazap.templates(tenant_id);
CREATE INDEX IF NOT EXISTS idx_queues_tenant ON megazap.queues(tenant_id);
CREATE INDEX IF NOT EXISTS idx_conversation_tags_tenant ON megazap.conversation_tags(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tags_tenant ON megazap.tags(tenant_id);
CREATE INDEX IF NOT EXISTS idx_deals_tenant ON megazap.deals(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tickets_tenant ON megazap.tickets(tenant_id);

ALTER TABLE megazap.environments ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.environments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS environment_access ON megazap.environments;
CREATE POLICY environment_access ON megazap.environments
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
    OR current_setting('app.auth_lookup', true) = 'true'
    OR current_setting('app.webhook_lookup', true) = 'true'
  )
  WITH CHECK (current_setting('app.is_platform_admin', true) = 'true');

ALTER TABLE megazap.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_access ON megazap.users;
CREATE POLICY user_access ON megazap.users
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR current_setting('app.auth_lookup', true) = 'true'
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  );

ALTER TABLE megazap.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.user_sessions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS session_access ON megazap.user_sessions;
CREATE POLICY session_access ON megazap.user_sessions
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR current_setting('app.auth_lookup', true) = 'true'
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  );

ALTER TABLE megazap.announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.announcements FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS announcement_access ON megazap.announcements;
CREATE POLICY announcement_access ON megazap.announcements
  USING (
    current_setting('app.is_platform_admin', true) = 'true'
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  )
  WITH CHECK (
    current_setting('app.is_platform_admin', true) = 'true'
    OR tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid
  );

ALTER TABLE megazap.app_data ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.app_data FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.app_data;
CREATE POLICY tenant_access ON megazap.app_data
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.companies ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.companies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.companies;
CREATE POLICY tenant_access ON megazap.companies
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.contacts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.contacts;
CREATE POLICY tenant_access ON megazap.contacts
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.operators ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.operators FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.operators;
CREATE POLICY tenant_access ON megazap.operators
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.departments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.departments;
CREATE POLICY tenant_access ON megazap.departments
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.conversations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.conversations;
CREATE POLICY tenant_access ON megazap.conversations
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.messages FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.messages;
CREATE POLICY tenant_access ON megazap.messages
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.quick_replies ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.quick_replies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.quick_replies;
CREATE POLICY tenant_access ON megazap.quick_replies
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.templates ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.templates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.templates;
CREATE POLICY tenant_access ON megazap.templates
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.queues ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.queues FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.queues;
CREATE POLICY tenant_access ON megazap.queues
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.conversation_tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.conversation_tags FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.conversation_tags;
CREATE POLICY tenant_access ON megazap.conversation_tags
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.tags FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.tags;
CREATE POLICY tenant_access ON megazap.tags
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.deals ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.deals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.deals;
CREATE POLICY tenant_access ON megazap.deals
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

ALTER TABLE megazap.tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE megazap.tickets FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_access ON megazap.tickets;
CREATE POLICY tenant_access ON megazap.tickets
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid)
  WITH CHECK (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
