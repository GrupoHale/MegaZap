ALTER TABLE megazap.environments
  ALTER COLUMN features SET DEFAULT '{"Atendimento":true,"CRM":false,"Agenda":false,"Rotina":false,"Tickets":false}'::jsonb;

UPDATE megazap.environments
SET features = features || '{"Rotina":false}'::jsonb
WHERE NOT (features ? 'Rotina');
