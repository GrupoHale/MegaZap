ALTER TABLE megazap.announcements
  ADD COLUMN IF NOT EXISTS campaign_id UUID;

UPDATE megazap.announcements
SET campaign_id = md5(created_at::TEXT || ':' || created_by || ':' || title || ':' || body)::UUID
WHERE campaign_id IS NULL;

ALTER TABLE megazap.announcements
  ALTER COLUMN campaign_id SET NOT NULL;

ALTER TABLE megazap.announcements
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE INDEX IF NOT EXISTS idx_announcements_campaign
  ON megazap.announcements(campaign_id);
