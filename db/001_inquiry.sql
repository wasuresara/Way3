-- Neon Postgres schema for beta inquiries, the staff whitelist, and the
-- append-only hash-chained event log. The API also creates these tables on
-- first use (CREATE TABLE IF NOT EXISTS). Run this file yourself if you prefer.
-- Pick an EU region (Frankfurt, aws-eu-central-1) when you create the database.

CREATE TABLE IF NOT EXISTS whitelist_users (
  username TEXT PRIMARY KEY,
  chat_id TEXT,
  subscribed BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS inquiries (
  id TEXT PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  name TEXT,
  phone TEXT,
  email TEXT,
  site_language TEXT NOT NULL,
  contact_language TEXT NOT NULL,
  categories TEXT NOT NULL DEFAULT '',
  services_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  hair_length TEXT NOT NULL DEFAULT '',
  preferred_date TEXT NOT NULL,
  preferred_time TEXT NOT NULL,
  estimate TEXT NOT NULL DEFAULT '',
  open_count INTEGER NOT NULL DEFAULT 0,
  status TEXT,
  status_actor TEXT,
  status_at TIMESTAMPTZ,
  anonymised_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS inquiry_messages (
  inquiry_id TEXT NOT NULL REFERENCES inquiries (id) ON DELETE CASCADE,
  chat_id TEXT NOT NULL,
  message_id BIGINT NOT NULL,
  PRIMARY KEY (inquiry_id, chat_id)
);

CREATE TABLE IF NOT EXISTS inquiry_events (
  seq INTEGER PRIMARY KEY,
  inquiry_id TEXT NOT NULL REFERENCES inquiries (id) ON DELETE CASCADE,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  payload JSONB NOT NULL,
  prev_hash TEXT NOT NULL,
  event_hash TEXT NOT NULL,
  at_iso TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS inquiry_events_inquiry_idx
  ON inquiry_events (inquiry_id, seq);

-- Schema version and the last command-menu snapshot. Not client data.
CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
