-- Client records, the + delete flag, and deletion confirmations.
-- server/repo.js runs these statements on startup (CREATE/ALTER IF NOT EXISTS,
-- and the status update only touches rows still on the old value).
-- Safe to run more than once on a database that already has inquiries.
--
-- The old status "missed" (Не записан / не дозвонились) becomes "progress"
-- (🟡 В обработке). Booked and declined stay as they are.
-- Event payloads are not rewritten, so the hash chain stays valid.
-- /history shows the new label for the old value.

ALTER TABLE whitelist_users ADD COLUMN IF NOT EXISTS can_delete BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS clients (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  name TEXT,
  phone TEXT,
  email TEXT,
  phone_key TEXT,
  email_key TEXT,
  name_key TEXT,
  deleted_at TIMESTAMPTZ
);

CREATE UNIQUE INDEX IF NOT EXISTS clients_phone_active_idx
  ON clients (phone_key)
  WHERE deleted_at IS NULL AND phone_key IS NOT NULL;

CREATE INDEX IF NOT EXISTS clients_email_active_idx
  ON clients (email_key)
  WHERE deleted_at IS NULL AND email_key IS NOT NULL;

ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS client_id TEXT;

ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS visit_no INTEGER;

CREATE INDEX IF NOT EXISTS inquiries_client_idx ON inquiries (client_id);

ALTER TABLE inquiry_events ADD COLUMN IF NOT EXISTS redacted BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS pending_actions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  target_id TEXT NOT NULL,
  actor TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

UPDATE inquiries SET status = 'progress' WHERE status = 'missed';

UPDATE inquiries AS i
SET visit_no = ranked.n
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY client_id ORDER BY created_at, id)::int AS n
  FROM inquiries
  WHERE client_id IS NOT NULL
) AS ranked
WHERE i.id = ranked.id AND i.visit_no IS DISTINCT FROM ranked.n;
