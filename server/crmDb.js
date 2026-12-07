import { randomBytes } from "node:crypto";
import {
  contactKeys,
  emailKey,
  matchClient,
  mergedContact,
  nameKey,
  phoneKey,
  strongName,
} from "./clients.js";
import { CRM_SCHEMA, VISIT_SQL } from "./crmSchema.js";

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

async function loadCandidates(sql, incoming) {
  const rows = [];
  if (incoming.phoneKey) {
    rows.push(
      ...(await sql`
        SELECT * FROM clients
        WHERE deleted_at IS NULL AND phone_key = ${incoming.phoneKey}
      `),
    );
  }
  if (incoming.emailKey) {
    rows.push(
      ...(await sql`
        SELECT * FROM clients
        WHERE deleted_at IS NULL AND email_key = ${incoming.emailKey}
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
  }
  const byId = new Map();
  for (const row of rows) byId.set(row.id, mapCandidate(row));
  return [...byId.values()];
}

async function visitNoFor(sql, clientId) {
  const count = await sql`
    SELECT COUNT(*)::int AS n FROM inquiries WHERE client_id = ${clientId}
  `;
  return Number(count[0]?.n || 0) + 1;
}

export async function linkClient(sql, record) {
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
    return {
      clientId: match.client.id,
      visitNo: await visitNoFor(sql, match.client.id),
      via: match.via,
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
    return {
      clientId: rows[0].id,
      visitNo: await visitNoFor(sql, rows[0].id),
      via: "phone",
    };
  }
  return { clientId: id, visitNo: 1, via: "new" };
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

export async function applyCrmSchema(sql) {
  for (const statement of CRM_SCHEMA) await sql.query(statement);
  await backfillClients(sql);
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
      SELECT * FROM clients
      WHERE deleted_at IS NULL AND phone_key = ${phone}
      ORDER BY created_at
    `;
    if (exact.length) return exact;
    if (phone.length >= 8) {
      const pattern = `%${phone}`;
      const rows = await sql`
        SELECT * FROM clients
        WHERE deleted_at IS NULL AND phone_key LIKE ${pattern}
        ORDER BY created_at
        LIMIT 8
      `;
      const supported = rows.filter((row) => {
        const key = row.phone_key || "";
        return (
          key !== phone && key.endsWith(phone) && key.length - phone.length <= 4
        );
      });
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
      SELECT * FROM clients
      WHERE deleted_at IS NULL AND email_key = ${email}
      ORDER BY created_at
      LIMIT 8
    `;
    if (rows.length) return rows;
  }

  if (name.length >= 2) {
    const exact = await sql`
      SELECT * FROM clients
      WHERE deleted_at IS NULL AND name_key = ${name}
      ORDER BY created_at
      LIMIT 8
    `;
    if (exact.length) return exact;
    return sql`
      SELECT * FROM clients
      WHERE deleted_at IS NULL AND name_key LIKE ${likePattern(name)}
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

export async function insertPending(sql, { kind, targetId, actor, chatId }) {
  const id = randomBytes(4).toString("hex");
  await sql`
    INSERT INTO pending_actions (id, kind, target_id, actor, chat_id)
    VALUES (${id}, ${kind}, ${targetId}, ${actor}, ${String(chatId)})
  `;
  return id;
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
