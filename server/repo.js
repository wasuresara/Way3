import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { GENESIS, sealEvent, verifyEvents } from "./chain.js";
import { canonicalStatus } from "./statuses.js";
import { parsePeriod, summarise } from "./stats.js";
import { historyEntries } from "./historyText.js";
import { ALIAS_SCHEMA, CRM_SCHEMA } from "./crmSchema.js";
import {
  backfillAliases,
  backfillClients,
  cancelPurgeNonce,
  clearInquiryRecord,
  countOperationalRows,
  eraseClientRecords,
  insertPending,
  purgeOperationalData,
  savePurgeNonce as storePurgeNonce,
  linkClient,
  listClientDirectory,
  loadClientBundle,
  mapClientRow,
  mergeClientRecords,
  readHistoryMessage,
  recentInquiryRows,
  searchClientRows,
  splitClientRecords,
  takePending,
  writeHistoryMessage,
} from "./crmDb.js";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS whitelist_users (
    username TEXT PRIMARY KEY,
    chat_id TEXT,
    subscribed BOOLEAN NOT NULL DEFAULT FALSE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`,
  `CREATE TABLE IF NOT EXISTS inquiries (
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
  )`,
  `CREATE TABLE IF NOT EXISTS inquiry_messages (
    inquiry_id TEXT NOT NULL REFERENCES inquiries (id) ON DELETE CASCADE,
    chat_id TEXT NOT NULL,
    message_id BIGINT NOT NULL,
    PRIMARY KEY (inquiry_id, chat_id)
  )`,
  `CREATE TABLE IF NOT EXISTS inquiry_events (
    seq INTEGER PRIMARY KEY,
    inquiry_id TEXT NOT NULL REFERENCES inquiries (id) ON DELETE CASCADE,
    event_type TEXT NOT NULL,
    actor TEXT NOT NULL,
    payload JSONB NOT NULL,
    prev_hash TEXT NOT NULL,
    event_hash TEXT NOT NULL,
    at_iso TEXT NOT NULL
  )`,
  `CREATE INDEX IF NOT EXISTS inquiry_events_inquiry_idx
    ON inquiry_events (inquiry_id, seq)`,
];

const ready = new Map();

// Bump when SCHEMA, CRM_SCHEMA or ALIAS_SCHEMA gains a statement.
// A matching app_meta.schema_version skips DDL and the client backfill.
const SCHEMA_VERSION = 1;

const META_SQL = `CREATE TABLE IF NOT EXISTS app_meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
)`;

export function databaseUrl(env = process.env) {
  return String(env.DATABASE_URL || env.POSTGRES_URL || "").trim();
}

// Client records stay until someone asks for deletion. The old 12-month
// default (INQUIRY_RETENTION_MONTHS) is retired and ignored.
export function retentionMonths() {
  return 0;
}

const clients = new Map();

function client(url) {
  if (!clients.has(url)) clients.set(url, neon(url));
  return clients.get(url);
}

function missingRelation(error) {
  if (error?.code === "42P01") return true;
  return /does not exist/i.test(String(error?.message || ""));
}

function asBool(value) {
  return value === true || value === "t" || value === "true";
}

export async function migrateSchema(sql) {
  let version = 0;
  try {
    const rows = await sql`
      SELECT value FROM app_meta WHERE key = ${"schema_version"}
    `;
    const raw = rows[0]?.value;
    const parsed = raw == null ? 0 : Number(raw);
    version = Number.isFinite(parsed) ? parsed : 0;
  } catch (error) {
    if (!missingRelation(error)) throw error;
    version = 0;
  }
  if (version >= SCHEMA_VERSION) return;

  const statements = [...SCHEMA, ...CRM_SCHEMA, ...ALIAS_SCHEMA, META_SQL];
  const batch = statements.map((statement) => sql.query(statement));
  try {
    await sql.transaction(batch);
  } catch (error) {
    if (missingRelation(error)) throw error;
    for (const statement of statements) await sql.query(statement);
  }

  if (version < 1) {
    let needClients = true;
    let needAliases = true;
    try {
      const rows = await sql`
        SELECT
          EXISTS (
            SELECT 1 FROM inquiries
            WHERE client_id IS NULL AND anonymised_at IS NULL
          ) AS need_clients,
          EXISTS (
            SELECT 1 FROM clients c
            WHERE c.deleted_at IS NULL
              AND NOT EXISTS (
                SELECT 1 FROM client_aliases a WHERE a.client_id = c.id
              )
          ) AS need_aliases
      `;
      needClients = asBool(rows[0]?.need_clients);
      needAliases = asBool(rows[0]?.need_aliases);
    } catch (error) {
      if (!missingRelation(error)) throw error;
    }
    if (needClients) await backfillClients(sql);
    if (needAliases) await backfillAliases(sql);
  }

  await sql`
    INSERT INTO app_meta (key, value)
    VALUES ('schema_version', ${String(SCHEMA_VERSION)})
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
  `;
}

async function ensureSchema(sql) {
  if (!ready.has(sql)) {
    ready.set(
      sql,
      migrateSchema(sql).catch((error) => {
        ready.delete(sql);
        throw error;
      }),
    );
  }
  return ready.get(sql);
}

function usersFromRows(rows, adminPaused = false) {
  const users = {};
  for (const row of rows) {
    users[row.username] = {
      chatId: row.chat_id ? String(row.chat_id) : null,
      subscribed: Boolean(row.subscribed && row.chat_id),
      canDelete: Boolean(row.can_delete),
    };
  }
  return { version: 1, users, adminPaused: Boolean(adminPaused) };
}

function pausedFromMeta(rows) {
  return String(rows?.[0]?.value || "") === "1";
}

function mapEvent(row) {
  return {
    seq: row.seq,
    inquiryId: row.inquiry_id,
    type: row.event_type,
    actor: row.actor,
    payload: row.payload ?? {},
    prevHash: row.prev_hash,
    eventHash: row.event_hash,
    at: row.at_iso,
    redacted: Boolean(row.redacted),
  };
}

function mapInquiry(row) {
  if (!row) return null;
  const services = Array.isArray(row.services_json) ? row.services_json : [];
  return {
    id: row.id,
    name: row.name || "",
    phone: row.phone || "",
    email: row.email || "",
    language: row.site_language,
    contactLanguage: row.contact_language,
    categories: row.categories
      ? row.categories.split(", ").filter(Boolean)
      : [],
    hairLengthLabel: row.hair_length || "",
    date: row.preferred_date,
    time: row.preferred_time,
    estimate: row.estimate,
    shownEstimate: row.estimate,
    open: row.open_count,
    shownLines: services,
    lines: services,
    anonymised: Boolean(row.anonymised_at),
    status: row.status || "",
    statusActor: row.status_actor || "",
    statusAt: row.status_at ? new Date(row.status_at).toISOString() : "",
    createdAt: new Date(row.created_at).toISOString(),
    clientId: row.client_id || "",
    visitNo: row.visit_no == null ? 0 : Number(row.visit_no),
    matchFlag: row.match_flag || "",
  };
}

async function appendEvent(sql, fields) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const tip = await sql`
      SELECT seq, event_hash FROM inquiry_events ORDER BY seq DESC LIMIT 1
    `;
    const prevHash = tip[0]?.event_hash || GENESIS;
    const seq = Number(tip[0]?.seq || 0) + 1;
    const event = sealEvent(prevHash, seq, fields);
    const inserted = await sql`
      INSERT INTO inquiry_events (
        seq, inquiry_id, event_type, actor, payload, prev_hash, event_hash, at_iso
      )
      VALUES (
        ${event.seq},
        ${event.inquiryId},
        ${event.type},
        ${event.actor},
        ${JSON.stringify(event.payload)}::jsonb,
        ${event.prevHash},
        ${event.eventHash},
        ${event.at}
      )
      ON CONFLICT (seq) DO NOTHING
      RETURNING seq
    `;
    if (inserted.length) return event;
  }
  throw new Error("chain_conflict");
}

export function createNeonRepo(env = process.env) {
  const url = databaseUrl(env);
  const sql = url ? client(url) : null;
  const gate = async () => {
    if (!sql) return false;
    await ensureSchema(sql);
    return true;
  };

  return {
    configured: Boolean(url),
    async read() {
      if (!(await gate())) return null;
      const [rows, meta] = await sql.transaction(
        [
          sql`
            SELECT username, chat_id, subscribed, can_delete
            FROM whitelist_users
            ORDER BY username
          `,
          sql`SELECT value FROM app_meta WHERE key = ${"admin_paused"}`,
        ],
        { readOnly: true },
      );
      return usersFromRows(rows, pausedFromMeta(meta));
    },
    async readMenuState() {
      if (!(await gate())) return null;
      const [userRows, metaRows] = await sql.transaction(
        [
          sql`
            SELECT username, chat_id, subscribed, can_delete
            FROM whitelist_users
            ORDER BY username
          `,
          sql`SELECT value FROM app_meta WHERE key = ${"menu_snapshot"}`,
        ],
        { readOnly: true },
      );
      return {
        users: usersFromRows(userRows).users,
        menuSnapshot: metaRows[0]?.value || "",
      };
    },
    async meta(key) {
      if (!(await gate())) return null;
      const rows = await sql`
        SELECT value FROM app_meta WHERE key = ${key}
      `;
      return rows[0]?.value ?? null;
    },
    async setMeta(key, value) {
      if (!(await gate())) return false;
      await sql`
        INSERT INTO app_meta (key, value)
        VALUES (${key}, ${value})
        ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
      `;
      return true;
    },
    async update(mutator) {
      if (!(await gate())) return null;
      const [rows, meta] = await sql.transaction(
        [
          sql`SELECT username, chat_id, subscribed, can_delete FROM whitelist_users`,
          sql`SELECT value FROM app_meta WHERE key = ${"admin_paused"}`,
        ],
        { readOnly: true },
      );
      const current = usersFromRows(rows, pausedFromMeta(meta));
      const next = mutator(current);
      if (next === current) return current;
      const entries = Object.entries(next.users || {});
      const writes = entries.map(
        ([name, user]) =>
          sql`
            INSERT INTO whitelist_users (username, chat_id, subscribed, can_delete, updated_at)
            VALUES (
              ${name},
              ${user.chatId},
              ${Boolean(user.subscribed)},
              ${Boolean(user.canDelete)},
              now()
            )
          `,
      );
      const paused = Boolean(next.adminPaused);
      await sql.transaction([
        sql`DELETE FROM whitelist_users`,
        ...writes,
        sql`
          INSERT INTO app_meta (key, value)
          VALUES ('admin_paused', ${paused ? "1" : "0"})
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value
        `,
      ]);
      return { ...next, adminPaused: paused };
    },
    async createInquiry(record, at) {
      if (!(await gate())) return null;
      const services = (record.shownLines || record.lines || []).map(
        (line) => ({
          category: line.category || "",
          name: line.name,
          lengthLabel: line.lengthLabel || "",
          priceText: line.priceText || "",
          open: Boolean(line.open),
        }),
      );
      let link = null;
      try {
        link = await linkClient(sql, record, at);
      } catch {
        link = null;
      }
      const matchFlag = link?.flag
        ? `${link.flag.code}:${link.flag.otherClientId || ""}`
        : null;
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const id = randomBytes(4).toString("hex");
        try {
          await sql`
            INSERT INTO inquiries (
              id, name, phone, email, site_language, contact_language, categories,
              services_json, hair_length, preferred_date, preferred_time, estimate,
              open_count, client_id, visit_no, match_flag
            )
            VALUES (
              ${id},
              ${record.name},
              ${record.phone || null},
              ${record.email || null},
              ${record.language},
              ${record.contactLanguage},
              ${record.categories.join(", ")},
              ${JSON.stringify(services)}::jsonb,
              ${record.hairLengthLabel || ""},
              ${record.date},
              ${record.time},
              ${record.shownEstimate || record.estimate || ""},
              ${record.open || 0},
              ${link?.clientId || null},
              ${link?.visitNo || null},
              ${matchFlag}
            )
          `;
          try {
            await appendEvent(sql, {
              inquiryId: id,
              type: "created",
              actor: "client",
              at,
              payload: {
                contactLanguage: record.contactLanguage,
                estimate: record.shownEstimate || record.estimate || "",
                serviceCount: services.length,
                siteLanguage: record.language,
                clientId: link?.clientId || "",
                via: link?.via || "",
                matchFlag: link?.flag?.code || "",
                otherClientId: link?.flag?.otherClientId || "",
              },
            });
          } catch (error) {
            await sql`DELETE FROM inquiries WHERE id = ${id}`;
            throw error;
          }
          return id;
        } catch (error) {
          if (!/duplicate|unique/i.test(String(error))) throw error;
        }
      }
      return null;
    },
    async setStatus(inquiryId, status, actor, at) {
      if (!(await gate())) return null;
      const stored = canonicalStatus(status);
      if (!stored) return null;
      const updated = await sql`
        UPDATE inquiries
        SET status = ${stored}, status_actor = ${actor}, status_at = ${at}::timestamptz
        WHERE id = ${inquiryId} AND anonymised_at IS NULL
        RETURNING id
      `;
      if (!updated.length) return null;
      await appendEvent(sql, {
        inquiryId,
        type: "status",
        actor,
        at,
        payload: { status: stored },
      });
      return inquiryId;
    },
    async logContact(inquiryId, kind, actor, at) {
      if (!(await gate())) return null;
      const found = await sql`
        SELECT id FROM inquiries WHERE id = ${inquiryId} AND anonymised_at IS NULL
      `;
      if (!found.length) return null;
      await appendEvent(sql, {
        inquiryId,
        type: "contact",
        actor,
        at,
        payload: { kind },
      });
      return inquiryId;
    },
    async saveMessage(inquiryId, chatId, messageId) {
      if (!(await gate())) return;
      await sql`
        INSERT INTO inquiry_messages (inquiry_id, chat_id, message_id)
        VALUES (${inquiryId}, ${String(chatId)}, ${messageId})
        ON CONFLICT (inquiry_id, chat_id) DO UPDATE SET message_id = EXCLUDED.message_id
      `;
    },
    async listMessages(inquiryId) {
      if (!(await gate())) return [];
      const rows = await sql`
        SELECT chat_id, message_id FROM inquiry_messages WHERE inquiry_id = ${inquiryId}
      `;
      return rows.map((row) => ({
        chatId: String(row.chat_id),
        messageId: Number(row.message_id),
      }));
    },
    async getInquiry(inquiryId) {
      if (!(await gate())) return null;
      const rows = await sql`SELECT * FROM inquiries WHERE id = ${inquiryId}`;
      return mapInquiry(rows[0]);
    },
    async history(inquiryId) {
      if (!(await gate())) return [];
      const rows = await sql`
        SELECT * FROM inquiry_events WHERE inquiry_id = ${inquiryId} ORDER BY seq
      `;
      return rows.map(mapEvent);
    },
    async verify() {
      if (!(await gate())) return { ok: false, count: 0, brokenSeq: null };
      const rows = await sql`SELECT * FROM inquiry_events ORDER BY seq`;
      return verifyEvents(rows.map(mapEvent));
    },
    async allowedChat(chatId) {
      if (!(await gate())) return false;
      const rows = await sql`
        SELECT 1 FROM whitelist_users
        WHERE chat_id = ${String(chatId)} AND subscribed = TRUE
        LIMIT 1
      `;
      return rows.length > 0;
    },
    async usernameForChat(chatId) {
      if (!(await gate())) return "";
      const rows = await sql`
        SELECT username FROM whitelist_users WHERE chat_id = ${String(chatId)} LIMIT 1
      `;
      return rows[0]?.username || "";
    },
    async anonymiseExpired() {
      // Kept so older callers no-op. Clients are not expired on a timer.
      return [];
    },
    async searchClients(query) {
      if (!(await gate())) return [];
      const rows = await searchClientRows(sql, query);
      return rows.map(mapClientRow);
    },
    async clientProfile(clientId) {
      if (!(await gate())) return null;
      const bundle = await loadClientBundle(sql, clientId);
      if (!bundle) return null;
      return {
        client: bundle.client,
        inquiries: bundle.inquiries.map(mapInquiry),
      };
    },
    async listClients(query = {}) {
      if (!(await gate())) return [];
      return listClientDirectory(sql, query);
    },
    async clientDetail(clientId) {
      if (!(await gate())) return null;
      const bundle = await loadClientBundle(sql, clientId);
      if (!bundle) return null;
      const byInquiry = new Map();
      for (const row of bundle.events) {
        const event = mapEvent(row);
        const list = byInquiry.get(event.inquiryId) || [];
        list.push(event);
        byInquiry.set(event.inquiryId, list);
      }
      return {
        client: bundle.client,
        inquiries: bundle.inquiries.map((row) => {
          const inquiry = mapInquiry(row);
          inquiry.history = historyEntries(byInquiry.get(inquiry.id) || []);
          return inquiry;
        }),
      };
    },
    async mergeClients(sourceId, targetId, actor, at) {
      if (!(await gate())) return { ok: false, error: "store" };
      return mergeClientRecords(sql, appendEvent, {
        sourceId,
        targetId,
        actor,
        at,
      });
    },
    async splitClient(clientId, inquiryIds, actor, at) {
      if (!(await gate())) return { ok: false, error: "store" };
      return splitClientRecords(sql, appendEvent, {
        clientId,
        inquiryIds,
        actor,
        at,
      });
    },
    async historyMessage(inquiryId, chatId) {
      if (!(await gate())) return 0;
      return readHistoryMessage(sql, inquiryId, chatId);
    },
    async saveHistoryMessage(inquiryId, chatId, messageId) {
      if (!(await gate())) return;
      await writeHistoryMessage(sql, inquiryId, chatId, messageId);
    },
    async recentInquiries(limit = 8) {
      if (!(await gate())) return [];
      return recentInquiryRows(sql, limit);
    },
    async stats(arg, now = new Date()) {
      if (!(await gate())) return null;
      const period = parsePeriod(arg, now);
      if (!period) return { error: "period" };
      const [clients, rows] = await sql.transaction(
        [
          sql`
            SELECT COUNT(*)::int AS n FROM clients WHERE deleted_at IS NULL
          `,
          sql`
            SELECT i.client_id, i.created_at, i.status, i.anonymised_at,
                   c.deleted_at AS client_deleted
            FROM inquiries i
            LEFT JOIN clients c ON c.id = i.client_id
          `,
        ],
        { readOnly: true },
      );
      const report = summarise({
        clientCount: Number(clients[0]?.n || 0),
        from: period.from ? period.from.getTime() : null,
        to: period.to ? period.to.getTime() : null,
        inquiries: rows.map((row) => ({
          clientId: row.client_id || "",
          createdAt: new Date(row.created_at).toISOString(),
          status: canonicalStatus(row.status) || row.status || "",
          anonymised: Boolean(row.anonymised_at),
          clientDeleted: Boolean(row.client_deleted),
        })),
      });
      return { period, report };
    },
    async canDeleteChat(chatId) {
      if (!(await gate())) return false;
      const rows = await sql`
        SELECT 1 FROM whitelist_users
        WHERE chat_id = ${String(chatId)}
          AND can_delete = TRUE
          AND subscribed = TRUE
        LIMIT 1
      `;
      return rows.length > 0;
    },
    async purgeCounts() {
      if (!(await gate())) return null;
      return countOperationalRows(sql);
    },
    async savePurgeNonce(fields) {
      if (!(await gate())) return false;
      return storePurgeNonce(sql, fields);
    },
    async cancelPurge(nonce, chatId) {
      if (!(await gate())) return false;
      return cancelPurgeNonce(sql, nonce, chatId);
    },
    async purgeAll({ nonce, chatId }) {
      if (!(await gate())) return { ok: false, reason: "failed" };
      return purgeOperationalData(sql, { nonce, chatId });
    },
    async createPending(fields) {
      if (!(await gate())) return null;
      return insertPending(sql, fields);
    },
    async takePending(id, chatId) {
      if (!(await gate())) return null;
      return takePending(sql, id, chatId);
    },
    async eraseClient(clientId, actor, at) {
      if (!(await gate())) return null;
      return eraseClientRecords(sql, appendEvent, { clientId, actor, at });
    },
    async clearInquiry(inquiryId, actor, at) {
      if (!(await gate())) return null;
      return clearInquiryRecord(sql, appendEvent, { inquiryId, actor, at });
    },
  };
}
