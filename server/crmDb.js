import { randomBytes } from "node:crypto";
import { planMerge, planSplit } from "./clientIdentity.js";
import {
  contactKeys,
  emailKey,
  foldAliases,
  matchClient,
  mergedContact,
  nameKey,
  phoneKey,
  planAlternates,
  strongName,
} from "./clients.js";
import { ALIAS_SCHEMA, CRM_SCHEMA, VISIT_SQL } from "./crmSchema.js";
import { purgeTransactionSql } from "./purge.js";

function mapCandidate(row) {
  return {
    id: row.id,
    name: row.name || "",
    phone: row.phone || "",
    email: row.email || "",
    phoneKey: row.phone_key || "",
    emailKey: row.email_key || "",
    nameKey: row.name_key || "",
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : "",
    deletedAt: row.deleted_at ? new Date(row.deleted_at).toISOString() : "",
  };
}

export function mapClientRow(row) {
  if (!row) return null;
  return mapCandidate(row);
}

function mapAlias(row) {
  return {
    kind: row.kind,
    key: row.key,
    value: row.value || "",
    firstSeen: row.first_seen ? new Date(row.first_seen).toISOString() : "",
    lastSeen: row.last_seen ? new Date(row.last_seen).toISOString() : "",
  };
}

async function withAliases(sql, clients) {
  if (!clients.length) return clients;
  const aliases = [];
  for (const client of clients) {
    aliases.push(
      ...(await sql`
        SELECT client_id, kind, key, value, first_seen, last_seen
        FROM client_aliases
        WHERE client_id = ${client.id}
      `),
    );
  }
  const byId = new Map();
  for (const row of aliases) {
    const list = byId.get(row.client_id) || [];
    list.push(mapAlias(row));
    byId.set(row.client_id, list);
  }
  return clients.map((client) => ({
    ...client,
    aliases: byId.get(client.id) || [],
  }));
}

async function loadCandidates(sql, incoming) {
  const rows = [];
  if (incoming.phoneKey) {
    rows.push(
      ...(await sql`
        SELECT * FROM clients
        WHERE deleted_at IS NULL AND phone_key = ${incoming.phoneKey}
      `),
    );
    rows.push(
      ...(await sql`
        SELECT c.* FROM clients c
        JOIN client_aliases a ON a.client_id = c.id
        WHERE c.deleted_at IS NULL
          AND a.kind = 'phone'
          AND a.key = ${incoming.phoneKey}
      `),
    );
    if (incoming.phoneKey.length >= 8) {
      const pattern = `%${incoming.phoneKey}`;
      rows.push(
        ...(await sql`
          SELECT * FROM clients
          WHERE deleted_at IS NULL AND phone_key LIKE ${pattern}
          LIMIT 8
        `),
      );
      rows.push(
        ...(await sql`
          SELECT c.* FROM clients c
          JOIN client_aliases a ON a.client_id = c.id
          WHERE c.deleted_at IS NULL
            AND a.kind = 'phone'
            AND a.key LIKE ${pattern}
          LIMIT 8
        `),
      );
    }
  }
  if (incoming.emailKey) {
    rows.push(
      ...(await sql`
        SELECT * FROM clients
        WHERE deleted_at IS NULL AND email_key = ${incoming.emailKey}
      `),
    );
    rows.push(
      ...(await sql`
        SELECT c.* FROM clients c
        JOIN client_aliases a ON a.client_id = c.id
        WHERE c.deleted_at IS NULL
          AND a.kind = 'email'
          AND a.key = ${incoming.emailKey}
      `),
    );
  }
  if (strongName(incoming.nameKey)) {
    rows.push(
      ...(await sql`
        SELECT * FROM clients
        WHERE deleted_at IS NULL AND name_key = ${incoming.nameKey}
      `),
    );
    rows.push(
      ...(await sql`
        SELECT c.* FROM clients c
        JOIN client_aliases a ON a.client_id = c.id
        WHERE c.deleted_at IS NULL
          AND a.kind = 'name'
          AND a.key = ${incoming.nameKey}
      `),
    );
  }
  const byId = new Map();
  for (const row of rows) byId.set(row.id, mapCandidate(row));
  return withAliases(sql, [...byId.values()]);
}

async function otherPhoneOwner(sql, key, exceptId) {
  const rows = await sql`
    SELECT id AS client_id FROM clients
    WHERE deleted_at IS NULL AND phone_key = ${key} AND id <> ${exceptId}
    UNION
    SELECT a.client_id FROM client_aliases a
    JOIN clients c ON c.id = a.client_id
    WHERE c.deleted_at IS NULL
      AND a.kind = 'phone'
      AND a.key = ${key}
      AND a.client_id <> ${exceptId}
    LIMIT 1
  `;
  return rows[0]?.client_id || "";
}

async function upsertAlias(sql, clientId, alias) {
  if (!alias?.kind || !alias?.key) return false;
  if (alias.kind === "phone") {
    const owner = await otherPhoneOwner(sql, alias.key, clientId);
    if (owner) return false;
  }
  const first = alias.firstSeen || alias.seenAt || new Date().toISOString();
  const last = alias.lastSeen || alias.seenAt || first;
  await sql`
    INSERT INTO client_aliases (client_id, kind, key, value, first_seen, last_seen)
    VALUES (
      ${clientId},
      ${alias.kind},
      ${alias.key},
      ${alias.value || ""},
      ${first}::timestamptz,
      ${last}::timestamptz
    )
    ON CONFLICT (client_id, kind, key) DO UPDATE SET
      value = EXCLUDED.value,
      first_seen = LEAST(client_aliases.first_seen, EXCLUDED.first_seen),
      last_seen = GREATEST(client_aliases.last_seen, EXCLUDED.last_seen)
  `;
  return true;
}

async function saveAliases(sql, clientId, aliases) {
  for (const alias of aliases || []) {
    try {
      await upsertAlias(sql, clientId, alias);
    } catch {
      // One contact must not block the rest of the book.
    }
  }
}

async function visitNoFor(sql, clientId) {
  const count = await sql`
    SELECT COUNT(*)::int AS n FROM inquiries WHERE client_id = ${clientId}
  `;
  return Number(count[0]?.n || 0) + 1;
}

export async function linkClient(
  sql,
  record,
  seenAt = new Date().toISOString(),
) {
  const incoming = contactKeys(record);
  const match = matchClient(await loadCandidates(sql, incoming), incoming);
  if (match) {
    const next = mergedContact(match.client, incoming);
    await sql`
      UPDATE clients SET
        name = ${next.name || null},
        phone = ${next.phone || null},
        email = ${next.email || null},
        phone_key = ${next.phoneKey || null},
        email_key = ${next.emailKey || null},
        name_key = ${next.nameKey || null},
        updated_at = now()
      WHERE id = ${match.client.id} AND deleted_at IS NULL
    `;
    await saveAliases(
      sql,
      match.client.id,
      planAlternates(match.client, incoming, seenAt, {
        skipEmail: Boolean(match.flag),
      }),
    );
    return {
      clientId: match.client.id,
      visitNo: await visitNoFor(sql, match.client.id),
      via: match.via,
      flag: match.flag || null,
    };
  }

  const id = randomBytes(4).toString("hex");
  try {
    await sql`
      INSERT INTO clients (id, name, phone, email, phone_key, email_key, name_key)
      VALUES (
        ${id},
        ${incoming.name || null},
        ${incoming.phone || null},
        ${incoming.email || null},
        ${incoming.phoneKey || null},
        ${incoming.emailKey || null},
        ${incoming.nameKey || null}
      )
    `;
  } catch (error) {
    if (!/duplicate|unique/i.test(String(error)) || !incoming.phoneKey)
      throw error;
    const rows = await sql`
      SELECT id FROM clients
      WHERE deleted_at IS NULL AND phone_key = ${incoming.phoneKey}
      LIMIT 1
    `;
    if (!rows.length) throw error;
    await saveAliases(
      sql,
      rows[0].id,
      planAlternates({ createdAt: seenAt }, incoming, seenAt),
    );
    return {
      clientId: rows[0].id,
      visitNo: await visitNoFor(sql, rows[0].id),
      via: "phone",
      flag: null,
    };
  }
  await saveAliases(
    sql,
    id,
    planAlternates({ createdAt: seenAt }, incoming, seenAt),
  );
  return { clientId: id, visitNo: 1, via: "new", flag: null };
}

export async function backfillClients(sql) {
  const rows = await sql`
    SELECT id, name, phone, email
    FROM inquiries
    WHERE client_id IS NULL AND anonymised_at IS NULL
    ORDER BY created_at ASC, id ASC
  `;
  for (const row of rows) {
    try {
      const linked = await linkClient(sql, {
        name: row.name || "",
        phone: row.phone || "",
        email: row.email || "",
      });
      if (!linked?.clientId) continue;
      await sql`
        UPDATE inquiries SET client_id = ${linked.clientId}
        WHERE id = ${row.id} AND client_id IS NULL
      `;
    } catch {
      // One bad row must not block the rest of the book.
    }
  }
  await sql.query(VISIT_SQL);
}

export async function backfillAliases(sql) {
  const clients = await sql`
    SELECT id, name, phone, email, created_at
    FROM clients
    WHERE deleted_at IS NULL
  `;
  for (const client of clients) {
    const inquiries = await sql`
      SELECT name, phone, email, created_at
      FROM inquiries
      WHERE client_id = ${client.id} AND anonymised_at IS NULL
      ORDER BY created_at ASC, id ASC
    `;
    const created = client.created_at
      ? new Date(client.created_at).toISOString()
      : new Date().toISOString();
    const rows = aliasRowsFromContact(client, created);
    for (const inquiry of inquiries) {
      const at = inquiry.created_at
        ? new Date(inquiry.created_at).toISOString()
        : created;
      rows.push(...aliasRowsFromContact(inquiry, at));
    }
    for (const alias of foldAliases([], rows)) {
      try {
        await upsertAlias(sql, client.id, alias);
      } catch {
        // One bad contact must not stop the migration.
      }
    }
  }
}

function aliasRowsFromContact(record, seenAt) {
  const keys = contactKeys({
    name: record.name || "",
    phone: record.phone || "",
    email: record.email || "",
  });
  const rows = [];
  if (keys.nameKey) {
    rows.push({
      kind: "name",
      key: keys.nameKey,
      value: keys.name,
      seenAt,
    });
  }
  if (keys.phoneKey) {
    rows.push({
      kind: "phone",
      key: keys.phoneKey,
      value: keys.phone,
      seenAt,
    });
  }
  if (keys.emailKey) {
    rows.push({
      kind: "email",
      key: keys.emailKey,
      value: keys.email,
      seenAt,
    });
  }
  return rows;
}

export async function applyCrmSchema(sql) {
  for (const statement of CRM_SCHEMA) await sql.query(statement);
  for (const statement of ALIAS_SCHEMA) await sql.query(statement);
  await backfillClients(sql);
  await backfillAliases(sql);
}

function likePattern(name) {
  return `%${String(name).replace(/[%_\\]/g, "")}%`;
}

export async function searchClientRows(sql, query) {
  const raw = String(query || "").trim();
  if (!raw) return [];
  const phone = phoneKey(raw);
  const email = emailKey(raw);
  const name = nameKey(raw);
  const id = raw.toLowerCase();

  if (phone) {
    const exact = await sql`
      SELECT DISTINCT c.* FROM clients c
      LEFT JOIN client_aliases a
        ON a.client_id = c.id AND a.kind = 'phone' AND a.key = ${phone}
      WHERE c.deleted_at IS NULL
        AND (c.phone_key = ${phone} OR a.client_id IS NOT NULL)
      ORDER BY created_at
    `;
    if (exact.length) return exact;
    if (phone.length >= 8) {
      const pattern = `%${phone}`;
      const rows = await sql`
        SELECT DISTINCT c.* FROM clients c
        LEFT JOIN client_aliases a
          ON a.client_id = c.id AND a.kind = 'phone'
        WHERE c.deleted_at IS NULL
          AND (c.phone_key LIKE ${pattern} OR a.key LIKE ${pattern})
        ORDER BY created_at
        LIMIT 8
      `;
      const supported = [];
      for (const row of rows) {
        const key = row.phone_key || "";
        const own =
          key &&
          key !== phone &&
          key.endsWith(phone) &&
          key.length - phone.length <= 4;
        if (own) {
          supported.push(row);
          continue;
        }
        const aliasRows = await sql`
          SELECT key FROM client_aliases
          WHERE client_id = ${row.id} AND kind = 'phone' AND key LIKE ${pattern}
          LIMIT 4
        `;
        const aliasHit = aliasRows.some((alias) => {
          const value = alias.key || "";
          return (
            value !== phone &&
            value.endsWith(phone) &&
            value.length - phone.length <= 4
          );
        });
        if (aliasHit) supported.push(row);
      }
      if (supported.length) return supported;
    }
  }

  if (/^[a-f0-9]{8}$/.test(id)) {
    const byClient = await sql`
      SELECT * FROM clients WHERE id = ${id} AND deleted_at IS NULL
    `;
    if (byClient.length) return byClient;
    const byInquiry = await sql`
      SELECT c.* FROM clients c
      JOIN inquiries i ON i.client_id = c.id
      WHERE i.id = ${id} AND c.deleted_at IS NULL
    `;
    if (byInquiry.length) return byInquiry;
  }

  if (email) {
    const rows = await sql`
      SELECT DISTINCT c.* FROM clients c
      LEFT JOIN client_aliases a
        ON a.client_id = c.id AND a.kind = 'email' AND a.key = ${email}
      WHERE c.deleted_at IS NULL
        AND (c.email_key = ${email} OR a.client_id IS NOT NULL)
      ORDER BY created_at
      LIMIT 8
    `;
    if (rows.length) return rows;
  }

  if (name.length >= 2) {
    const pattern = likePattern(name);
    const exact = await sql`
      SELECT DISTINCT c.* FROM clients c
      LEFT JOIN client_aliases a
        ON a.client_id = c.id AND a.kind = 'name' AND a.key = ${name}
      WHERE c.deleted_at IS NULL
        AND (c.name_key = ${name} OR a.client_id IS NOT NULL)
      ORDER BY created_at
      LIMIT 8
    `;
    if (exact.length) return exact;
    return sql`
      SELECT DISTINCT c.* FROM clients c
      LEFT JOIN client_aliases a
        ON a.client_id = c.id AND a.kind = 'name'
      WHERE c.deleted_at IS NULL
        AND (c.name_key LIKE ${pattern} OR a.key LIKE ${pattern})
      ORDER BY created_at
      LIMIT 8
    `;
  }

  return [];
}

export async function wipeInquiry(sql, inquiryId) {
  await sql`
    UPDATE inquiries SET
      name = NULL,
      phone = NULL,
      email = NULL,
      categories = '',
      services_json = '[]'::jsonb,
      hair_length = '',
      preferred_date = '',
      preferred_time = '',
      estimate = '',
      status = NULL,
      status_actor = NULL,
      status_at = NULL,
      anonymised_at = COALESCE(anonymised_at, now())
    WHERE id = ${inquiryId}
  `;
  await sql`
    UPDATE inquiry_events
    SET payload = '{"erased":true}'::jsonb,
        redacted = TRUE
    WHERE inquiry_id = ${inquiryId}
      AND redacted = FALSE
      AND event_type <> 'erased'
  `;
}

async function messageRows(sql, inquiryId) {
  const rows = await sql`
    SELECT chat_id, message_id FROM inquiry_messages WHERE inquiry_id = ${inquiryId}
  `;
  return rows.map((row) => ({
    chatId: String(row.chat_id),
    messageId: Number(row.message_id),
  }));
}

export async function eraseClientRecords(
  sql,
  appendEvent,
  { clientId, actor, at },
) {
  const found = await sql`
    SELECT id FROM clients WHERE id = ${clientId} AND deleted_at IS NULL
  `;
  if (!found.length) return null;
  const inquiries = await sql`
    SELECT id FROM inquiries WHERE client_id = ${clientId} ORDER BY created_at, id
  `;
  const messages = [];
  for (const row of inquiries) {
    messages.push(...(await messageRows(sql, row.id)));
    await wipeInquiry(sql, row.id);
    await appendEvent(sql, {
      inquiryId: row.id,
      type: "erased",
      actor,
      at,
      payload: { scope: "client", clientId },
    });
  }
  await sql`DELETE FROM client_aliases WHERE client_id = ${clientId}`;
  await sql`
    UPDATE clients SET
      name = NULL,
      phone = NULL,
      email = NULL,
      phone_key = NULL,
      email_key = NULL,
      name_key = NULL,
      deleted_at = now(),
      updated_at = now()
    WHERE id = ${clientId} AND deleted_at IS NULL
  `;
  return {
    clientId,
    inquiryIds: inquiries.map((row) => row.id),
    messages,
  };
}

export async function clearInquiryRecord(
  sql,
  appendEvent,
  { inquiryId, actor, at },
) {
  const rows = await sql`
    SELECT id, client_id FROM inquiries
    WHERE id = ${inquiryId} AND anonymised_at IS NULL
  `;
  if (!rows.length) return null;
  const messages = await messageRows(sql, inquiryId);
  await wipeInquiry(sql, inquiryId);
  const clientId = rows[0].client_id || "";
  await appendEvent(sql, {
    inquiryId,
    type: "erased",
    actor,
    at,
    payload: { scope: "inquiry", clientId },
  });
  return { inquiryId, clientId, messages };
}

export async function insertPending(
  sql,
  { kind, targetId, actor, chatId, id },
) {
  const token = id || randomBytes(4).toString("hex");
  await sql`
    INSERT INTO pending_actions (id, kind, target_id, actor, chat_id)
    VALUES (${token}, ${kind}, ${targetId}, ${actor}, ${String(chatId)})
  `;
  return token;
}

export async function countOperationalRows(sql) {
  const rows = await sql`
    SELECT
      (SELECT COUNT(*)::int FROM clients) AS clients,
      (SELECT COUNT(*)::int FROM inquiries) AS inquiries,
      (SELECT COUNT(*)::int FROM inquiry_events) AS history
  `;
  const row = rows[0] || {};
  return {
    clients: Number(row.clients) || 0,
    inquiries: Number(row.inquiries) || 0,
    history: Number(row.history) || 0,
  };
}

export async function savePurgeNonce(sql, { nonce, chatId, actor }) {
  await sql`
    DELETE FROM pending_actions
    WHERE kind = 'purge' AND created_at < now() - interval '5 minutes'
  `;
  await insertPending(sql, {
    id: nonce,
    kind: "purge",
    targetId: "all",
    actor: actor || "admin",
    chatId,
  });
  return true;
}

export async function cancelPurgeNonce(sql, nonce, chatId) {
  const rows = await sql`
    DELETE FROM pending_actions
    WHERE id = ${nonce}
      AND kind = 'purge'
      AND chat_id = ${String(chatId)}
    RETURNING id
  `;
  return rows.length > 0;
}

function claimExpired(error) {
  return String(error?.message || "").includes("purge_expired");
}

// One transaction: count the rows, then claim the nonce and truncate.
// A failed claim raises inside the statement, so Postgres rolls the
// truncate back with it. The error text is not forwarded anywhere.
export async function purgeOperationalData(sql, { nonce, chatId }) {
  const statement = purgeTransactionSql({ nonce, chatId });
  if (!statement) return { ok: false, reason: "invalid" };
  try {
    const results = await sql.transaction((txn) => [
      txn`
        SELECT
          (SELECT COUNT(*)::int FROM clients) AS clients,
          (SELECT COUNT(*)::int FROM inquiries) AS inquiries,
          (SELECT COUNT(*)::int FROM inquiry_events) AS history
      `,
      txn.query(statement),
    ]);
    const row = results?.[0]?.[0] || {};
    return {
      ok: true,
      counts: {
        clients: Number(row.clients) || 0,
        inquiries: Number(row.inquiries) || 0,
        history: Number(row.history) || 0,
      },
    };
  } catch (error) {
    if (claimExpired(error)) return { ok: false, reason: "expired" };
    return { ok: false, reason: "failed" };
  }
}

export async function takePending(sql, id, chatId) {
  await sql`
    DELETE FROM pending_actions WHERE created_at < now() - interval '2 days'
  `;
  const rows = await sql`
    DELETE FROM pending_actions
    WHERE id = ${id}
      AND chat_id = ${String(chatId)}
      AND created_at > now() - interval '1 day'
    RETURNING kind, target_id, actor, chat_id
  `;
  const row = rows[0];
  if (!row) return null;
  return {
    kind: row.kind,
    targetId: row.target_id,
    actor: row.actor,
    chatId: String(row.chat_id),
  };
}

function uniqueValues(primary, aliases) {
  const values = [];
  if (primary) values.push(primary);
  for (const alias of aliases || []) {
    if (alias.value && !values.includes(alias.value)) values.push(alias.value);
  }
  return values;
}

function directoryFrom(row, aliases) {
  const names = (aliases || []).filter((alias) => alias.kind === "name");
  return {
    id: row.id,
    name: row.name || "",
    phone: row.phone || "",
    email: row.email || "",
    nameKey: row.name_key || "",
    altNames: names
      .filter((alias) => alias.key !== (row.name_key || ""))
      .map((alias) => alias.value),
    phones: uniqueValues(
      row.phone || "",
      (aliases || []).filter((alias) => alias.kind === "phone"),
    ),
    emails: uniqueValues(
      row.email || "",
      (aliases || []).filter((alias) => alias.kind === "email"),
    ),
    inquiryCount: Number(row.inquiry_count || 0),
    bookedCount: Number(row.booked_count || 0),
    lastStatus: row.last_status || "",
    lastAt: row.last_at ? new Date(row.last_at).toISOString() : "",
    conflict: Boolean(row.conflict),
  };
}

export async function listClientDirectory(sql, { q, sort, dir } = {}) {
  const query = String(q || "").trim();
  let allowed = null;
  if (query) {
    const found = await searchClientRows(sql, query);
    allowed = new Set(found.map((row) => row.id));
    if (!allowed.size) return [];
  }
  const rows = await sql`
    SELECT
      c.id,
      c.name,
      c.phone,
      c.email,
      c.name_key,
      (SELECT COUNT(*)::int FROM inquiries i WHERE i.client_id = c.id) AS inquiry_count,
      (SELECT COUNT(*)::int FROM inquiries i
        WHERE i.client_id = c.id
          AND i.status = 'booked'
          AND i.anonymised_at IS NULL) AS booked_count,
      (SELECT i.status FROM inquiries i
        WHERE i.client_id = c.id
        ORDER BY i.created_at DESC, i.id DESC
        LIMIT 1) AS last_status,
      (SELECT i.created_at FROM inquiries i
        WHERE i.client_id = c.id
        ORDER BY i.created_at DESC, i.id DESC
        LIMIT 1) AS last_at,
      EXISTS (
        SELECT 1 FROM inquiries i
        WHERE i.client_id = c.id AND COALESCE(i.match_flag, '') <> ''
      ) AS conflict
    FROM clients c
    WHERE c.deleted_at IS NULL
  `;
  const listed = [];
  for (const row of rows) {
    if (allowed && !allowed.has(row.id)) continue;
    const aliases = (
      await sql`
        SELECT kind, key, value, first_seen, last_seen
        FROM client_aliases
        WHERE client_id = ${row.id}
      `
    ).map(mapAlias);
    listed.push(directoryFrom(row, aliases));
  }
  const field =
    sort === "inquiries"
      ? "inquiryCount"
      : sort === "booked"
        ? "bookedCount"
        : "lastAt";
  const sign = dir === "asc" ? 1 : -1;
  listed.sort((left, right) => {
    const a = left[field] ?? "";
    const b = right[field] ?? "";
    if (typeof a === "number" && typeof b === "number") return (a - b) * sign;
    if (!a && b) return 1;
    if (a && !b) return -1;
    return String(a).localeCompare(String(b)) * sign;
  });
  return listed;
}

async function loadBook(sql) {
  const clientRows = await sql`SELECT * FROM clients`;
  const clients = await withAliases(sql, clientRows.map(mapCandidate));
  const inquiryRows = await sql`
    SELECT id, client_id, name, phone, email, created_at, anonymised_at, status, visit_no
    FROM inquiries
  `;
  return {
    clients,
    inquiries: inquiryRows.map((row) => ({
      id: row.id,
      clientId: row.client_id || "",
      name: row.name || "",
      phone: row.phone || "",
      email: row.email || "",
      createdAt: row.created_at ? new Date(row.created_at).toISOString() : "",
      anonymised: Boolean(row.anonymised_at),
      status: row.status || "",
      visitNo: row.visit_no == null ? 0 : Number(row.visit_no),
    })),
  };
}

function aliasSignature(list) {
  return (list || [])
    .map(
      (alias) =>
        `${alias.kind}|${alias.key}|${alias.value}|${alias.firstSeen}|${alias.lastSeen}`,
    )
    .sort()
    .join("\n");
}

async function replaceAliases(sql, clientId, aliases) {
  await sql`DELETE FROM client_aliases WHERE client_id = ${clientId}`;
  for (const alias of aliases || []) await upsertAlias(sql, clientId, alias);
}

async function persistBook(sql, before, after) {
  const previous = new Map(before.clients.map((client) => [client.id, client]));
  for (const client of after.clients) {
    const prev = previous.get(client.id);
    if (!client.deletedAt || !prev || prev.deletedAt) continue;
    await sql`
      UPDATE clients SET
        name = NULL,
        phone = NULL,
        email = NULL,
        phone_key = NULL,
        email_key = NULL,
        name_key = NULL,
        deleted_at = ${client.deletedAt}::timestamptz,
        updated_at = now()
      WHERE id = ${client.id} AND deleted_at IS NULL
    `;
    await sql`DELETE FROM client_aliases WHERE client_id = ${client.id}`;
  }
  for (const client of after.clients) {
    const prev = previous.get(client.id);
    if (client.deletedAt) continue;
    if (!prev) {
      await sql`
        INSERT INTO clients (
          id, name, phone, email, phone_key, email_key, name_key, created_at
        )
        VALUES (
          ${client.id},
          ${client.name || null},
          ${client.phone || null},
          ${client.email || null},
          ${client.phoneKey || null},
          ${client.emailKey || null},
          ${client.nameKey || null},
          ${client.createdAt || new Date().toISOString()}::timestamptz
        )
      `;
      await replaceAliases(sql, client.id, client.aliases);
      continue;
    }
    const changed =
      (prev.name || "") !== (client.name || "") ||
      (prev.phone || "") !== (client.phone || "") ||
      (prev.email || "") !== (client.email || "") ||
      (prev.phoneKey || "") !== (client.phoneKey || "") ||
      (prev.emailKey || "") !== (client.emailKey || "") ||
      (prev.nameKey || "") !== (client.nameKey || "");
    if (changed) {
      await sql`
        UPDATE clients SET
          name = ${client.name || null},
          phone = ${client.phone || null},
          email = ${client.email || null},
          phone_key = ${client.phoneKey || null},
          email_key = ${client.emailKey || null},
          name_key = ${client.nameKey || null},
          updated_at = now()
        WHERE id = ${client.id} AND deleted_at IS NULL
      `;
    }
    if (aliasSignature(prev.aliases) !== aliasSignature(client.aliases)) {
      await replaceAliases(sql, client.id, client.aliases);
    }
  }
  const beforeInquiry = new Map(
    before.inquiries.map((inquiry) => [inquiry.id, inquiry]),
  );
  for (const inquiry of after.inquiries) {
    const prev = beforeInquiry.get(inquiry.id);
    if (!prev) continue;
    if (
      prev.clientId === inquiry.clientId &&
      Number(prev.visitNo) === Number(inquiry.visitNo)
    ) {
      continue;
    }
    await sql`
      UPDATE inquiries
      SET client_id = ${inquiry.clientId || null},
          visit_no = ${inquiry.visitNo || null}
      WHERE id = ${inquiry.id}
    `;
  }
}

async function writeIdentityLogs(sql, appendEvent, logs, actor, at) {
  for (const log of logs || []) {
    await appendEvent(sql, {
      inquiryId: log.inquiryId,
      type: log.type,
      actor,
      at,
      payload: log.payload,
    });
  }
}

export async function mergeClientRecords(
  sql,
  appendEvent,
  { sourceId, targetId, actor, at },
) {
  const before = await loadBook(sql);
  const plan = planMerge(before, { sourceId, targetId, at });
  if (!plan.ok) return plan;
  await persistBook(sql, before, plan);
  await writeIdentityLogs(sql, appendEvent, plan.logs, actor, at);
  return {
    ok: true,
    sourceId,
    targetId,
    moved: plan.logs.length,
  };
}

export async function splitClientRecords(
  sql,
  appendEvent,
  { clientId, inquiryIds, actor, at },
) {
  const before = await loadBook(sql);
  const newClientId = randomBytes(4).toString("hex");
  const plan = planSplit(before, {
    clientId,
    inquiryIds,
    newClientId,
    at,
  });
  if (!plan.ok) return plan;
  await persistBook(sql, before, plan);
  await writeIdentityLogs(sql, appendEvent, plan.logs, actor, at);
  return { ok: true, clientId, newClientId, moved: plan.logs.length };
}

export async function loadClientBundle(sql, clientId) {
  const rows = await sql`
    SELECT * FROM clients WHERE id = ${clientId} AND deleted_at IS NULL
  `;
  const client = mapClientRow(rows[0]);
  if (!client) return null;
  const [withAlias] = await withAliases(sql, [client]);
  const inquiries = await sql`
    SELECT * FROM inquiries
    WHERE client_id = ${clientId}
    ORDER BY created_at ASC, id ASC
  `;
  const events = await sql`
    SELECT * FROM inquiry_events
    WHERE inquiry_id IN (
      SELECT id FROM inquiries WHERE client_id = ${clientId}
    )
    ORDER BY seq
  `;
  return { client: withAlias, inquiries, events };
}

export async function readHistoryMessage(sql, inquiryId, chatId) {
  const rows = await sql`
    SELECT message_id FROM history_messages
    WHERE inquiry_id = ${inquiryId} AND chat_id = ${String(chatId)}
  `;
  return rows[0] ? Number(rows[0].message_id) : 0;
}

export async function writeHistoryMessage(sql, inquiryId, chatId, messageId) {
  await sql`
    INSERT INTO history_messages (inquiry_id, chat_id, message_id)
    VALUES (${inquiryId}, ${String(chatId)}, ${messageId})
    ON CONFLICT (inquiry_id, chat_id)
    DO UPDATE SET message_id = EXCLUDED.message_id
  `;
}

export async function recentInquiryRows(sql, limit = 8) {
  const rows = await sql`
    SELECT id, name, created_at, status
    FROM inquiries
    WHERE anonymised_at IS NULL
    ORDER BY created_at DESC, id DESC
    LIMIT ${limit}
  `;
  return rows.map((row) => ({
    id: row.id,
    name: row.name || "",
    createdAt: row.created_at ? new Date(row.created_at).toISOString() : "",
    status: row.status || "",
  }));
}
