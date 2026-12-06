import { randomBytes } from "node:crypto";
import { neon } from "@neondatabase/serverless";
import { GENESIS, sealEvent, verifyEvents } from "./chain.js";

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

export function databaseUrl(env = process.env) {
  return String(env.DATABASE_URL || env.POSTGRES_URL || "").trim();
}

export function retentionMonths(env = process.env) {
  const value = Number(String(env.INQUIRY_RETENTION_MONTHS ?? "12").trim());
  if (!Number.isInteger(value) || value < 0 || value > 120) return 12;
  return value;
}

const clients = new Map();

function client(url) {
  if (!clients.has(url)) clients.set(url, neon(url));
  return clients.get(url);
}

async function ensureSchema(sql) {
  if (!ready.has(sql)) {
    ready.set(
      sql,
      (async () => {
        for (const statement of SCHEMA) await sql.query(statement);
      })().catch((error) => {
        ready.delete(sql);
        throw error;
      }),
    );
  }
  return ready.get(sql);
}

function usersFromRows(rows) {
  const users = {};
  for (const row of rows) {
    users[row.username] = {
      chatId: row.chat_id ? String(row.chat_id) : null,
      subscribed: Boolean(row.subscribed && row.chat_id),
    };
  }
  return { version: 1, users };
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
      const rows = await sql`
        SELECT username, chat_id, subscribed FROM whitelist_users ORDER BY username
      `;
      return usersFromRows(rows);
    },
    async update(mutator) {
      if (!(await gate())) return null;
      const current = usersFromRows(
        await sql`SELECT username, chat_id, subscribed FROM whitelist_users`,
      );
      const next = mutator(current);
      if (next === current) return current;
      const entries = Object.entries(next.users);
      const writes = entries.map(
        ([name, user]) =>
          sql`
            INSERT INTO whitelist_users (username, chat_id, subscribed, updated_at)
            VALUES (${name}, ${user.chatId}, ${Boolean(user.subscribed)}, now())
          `,
      );
      await sql.transaction([sql`DELETE FROM whitelist_users`, ...writes]);
      return next;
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
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const id = randomBytes(4).toString("hex");
        try {
          await sql`
            INSERT INTO inquiries (
              id, name, phone, email, site_language, contact_language, categories,
              services_json, hair_length, preferred_date, preferred_time, estimate, open_count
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
              ${record.open || 0}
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
      const updated = await sql`
        UPDATE inquiries
        SET status = ${status}, status_actor = ${actor}, status_at = ${at}::timestamptz
        WHERE id = ${inquiryId} AND anonymised_at IS NULL
        RETURNING id
      `;
      if (!updated.length) return null;
      await appendEvent(sql, {
        inquiryId,
        type: "status",
        actor,
        at,
        payload: { status },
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
    async anonymiseExpired(months) {
      if (!(await gate()) || !months) return [];
      const rows = await sql`
        UPDATE inquiries
        SET name = NULL, phone = NULL, email = NULL, anonymised_at = now()
        WHERE anonymised_at IS NULL
          AND created_at < now() - make_interval(months => ${months})
        RETURNING id
      `;
      const at = new Date().toISOString();
      for (const row of rows) {
        await appendEvent(sql, {
          inquiryId: row.id,
          type: "anonymised",
          actor: "system",
          at,
          payload: { months },
        });
      }
      return rows.map((row) => row.id);
    },
  };
}
