-- Alternate names, phones and emails for one client, plus the flag used
-- when a phone and an email point at two different clients.
-- server/repo.js runs these statements on startup (CREATE/ALTER IF NOT EXISTS).
-- Safe to run more than once. Existing inquiries are copied into
-- client_aliases by server/crmDb.js backfillAliases, which skips a phone
-- that already belongs to another active client and never merges two clients.

CREATE TABLE IF NOT EXISTS client_aliases (
  client_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  key TEXT NOT NULL,
  value TEXT NOT NULL,
  first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (client_id, kind, key)
);

CREATE INDEX IF NOT EXISTS client_aliases_lookup_idx
  ON client_aliases (kind, key);

ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS match_flag TEXT;

CREATE TABLE IF NOT EXISTS history_messages (
  inquiry_id TEXT NOT NULL,
  chat_id TEXT NOT NULL,
  message_id BIGINT NOT NULL,
  PRIMARY KEY (inquiry_id, chat_id)
);
