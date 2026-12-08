// Applied on boot from server/repo.js. Each statement is idempotent.
// db/002_clients.sql is the same text for anyone reading the schema by hand.

export const CRM_SCHEMA = [
  `ALTER TABLE whitelist_users ADD COLUMN IF NOT EXISTS can_delete BOOLEAN NOT NULL DEFAULT FALSE`,
  `CREATE TABLE IF NOT EXISTS clients (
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
  )`,
  `CREATE UNIQUE INDEX IF NOT EXISTS clients_phone_active_idx
    ON clients (phone_key)
    WHERE deleted_at IS NULL AND phone_key IS NOT NULL`,
  `CREATE INDEX IF NOT EXISTS clients_email_active_idx
    ON clients (email_key)
    WHERE deleted_at IS NULL AND email_key IS NOT NULL`,
  `ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS client_id TEXT`,
  `ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS visit_no INTEGER`,
  `CREATE INDEX IF NOT EXISTS inquiries_client_idx ON inquiries (client_id)`,
  `ALTER TABLE inquiry_events ADD COLUMN IF NOT EXISTS redacted BOOLEAN NOT NULL DEFAULT FALSE`,
  `CREATE TABLE IF NOT EXISTS pending_actions (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    target_id TEXT NOT NULL,
    actor TEXT NOT NULL,
    chat_id TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `UPDATE inquiries SET status = 'progress' WHERE status = 'missed'`,
];

export const VISIT_SQL = `UPDATE inquiries AS i
SET visit_no = ranked.n
FROM (
  SELECT id, ROW_NUMBER() OVER (PARTITION BY client_id ORDER BY created_at, id)::int AS n
  FROM inquiries
  WHERE client_id IS NOT NULL
) AS ranked
WHERE i.id = ranked.id AND i.visit_no IS DISTINCT FROM ranked.n`;

// Alternate names, phones and emails, the conflict flag, and the message
// the bot edits when История is pressed again. db/003_client_aliases.sql
// is the same text. Each statement is safe to run more than once.
export const ALIAS_SCHEMA = [
  `CREATE TABLE IF NOT EXISTS client_aliases (
    client_id TEXT NOT NULL,
    kind TEXT NOT NULL,
    key TEXT NOT NULL,
    value TEXT NOT NULL,
    first_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
    last_seen TIMESTAMPTZ NOT NULL DEFAULT now(),
    PRIMARY KEY (client_id, kind, key)
  )`,
  `CREATE INDEX IF NOT EXISTS client_aliases_lookup_idx
    ON client_aliases (kind, key)`,
  `ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS match_flag TEXT`,
  `CREATE TABLE IF NOT EXISTS history_messages (
    inquiry_id TEXT NOT NULL,
    chat_id TEXT NOT NULL,
    message_id BIGINT NOT NULL,
    PRIMARY KEY (inquiry_id, chat_id)
  )`,
];
