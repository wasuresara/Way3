import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

// Tables created in db/*.sql.
// Purged: every client, alternate contact, inquiry, status change and the
// hash-chained log. Kept: the team whitelist (can_delete is the "+" right
// on that table), the short-lived confirmation rows in pending_actions,
// and app_meta (schema version and the command-menu snapshot).
// inquiry_events holds both
// status changes and the hash chain; seq is assigned in the app, so an
// empty table makes the next event seq 1 and /verify accepts the chain.
export const PURGE_TABLES = [
  "inquiry_events",
  "inquiry_messages",
  "history_messages",
  "inquiries",
  "client_aliases",
  "clients",
];

export const KEPT_TABLES = ["whitelist_users", "pending_actions", "app_meta"];

export const PURGE_TTL_SEC = 5 * 60;

const YES = "🗑 Да, удалить всё";
const NO = "Отмена";

export const PURGE_TEXT = {
  refused: "Эта команда только для администратора.",
  unavailable: "База ещё не подключена. Ничего не удалено.",
  cancelled: "Отменено. Данные не удалены.",
  expired: "Срок кнопки истёк. Отправьте /purge ещё раз. Данные не удалены.",
  invalid: "Подтверждение недействительно. Данные не удалены.",
  failed: "Не получилось очистить базу. Данные не изменены.",
  stale: "Это подтверждение уже не действует.",
  cleared: "База очищена",
  cancelledToast: "Отменено",
};

function canon(value) {
  return String(value ?? "").trim();
}

function countsOf(counts) {
  return {
    clients: Number(counts?.clients) || 0,
    inquiries: Number(counts?.inquiries) || 0,
    history: Number(counts?.history) || 0,
  };
}

export function isPurgeAdmin(chatId, fromId, env) {
  const admin = canon(env?.TELEGRAM_CHAT_ID);
  if (!admin) return false;
  return canon(chatId) === admin && canon(fromId) === admin;
}

export function purgeSecret(env) {
  return canon(env?.TELEGRAM_WEBHOOK_SECRET);
}

function sign(secret, action, chatId, fromId, exp, nonce) {
  const payload = [
    "purge.v1",
    action,
    canon(chatId),
    canon(fromId),
    String(exp),
    nonce,
  ].join("|");
  return createHmac("sha256", secret)
    .update(payload)
    .digest("base64url")
    .slice(0, 22);
}

function safeEqual(left, right) {
  const a = Buffer.from(String(left));
  const b = Buffer.from(String(right));
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function issuePurgeToken({ secret, chatId, fromId, now = Date.now() }) {
  const exp = Math.floor(now / 1000) + PURGE_TTL_SEC;
  const nonce = randomBytes(6).toString("hex");
  const yesSig = sign(secret, "confirm", chatId, fromId, exp, nonce);
  const noSig = sign(secret, "cancel", chatId, fromId, exp, nonce);
  return {
    nonce,
    exp,
    yes: `py:${exp}.${nonce}.${yesSig}`,
    no: `pn:${exp}.${nonce}.${noSig}`,
  };
}

export function isPurgeCallback(data) {
  return /^p[yn]:/.test(String(data || ""));
}

export function verifyPurgeCallback(
  data,
  { secret, chatId, fromId, now = Date.now() },
) {
  const match =
    /^p([yn]):(\d{1,12})\.([a-f0-9]{12})\.([A-Za-z0-9_-]{22})$/.exec(
      String(data || ""),
    );
  if (!match || !secret) return { ok: false, reason: "invalid" };
  const action = match[1] === "y" ? "confirm" : "cancel";
  const exp = Number(match[2]);
  const nonce = match[3];
  const sig = match[4];
  const expected = sign(secret, action, chatId, fromId, exp, nonce);
  if (!safeEqual(expected, sig)) return { ok: false, reason: "invalid" };
  const nowSec = Math.floor(now / 1000);
  if (!Number.isSafeInteger(exp) || exp > nowSec + PURGE_TTL_SEC + 30) {
    return { ok: false, reason: "invalid" };
  }
  if (nowSec > exp) return { ok: false, reason: "expired", action, nonce };
  return { ok: true, action, nonce, exp };
}

export function purgeKeyboard(token) {
  return {
    inline_keyboard: [
      [
        { text: YES, callback_data: token.yes },
        { text: NO, callback_data: token.no },
      ],
    ],
  };
}

export function purgePrompt(counts) {
  const n = countsOf(counts);
  return [
    "Очистка базы theWAY",
    "",
    `Клиенты: ${n.clients}`,
    `Заявки: ${n.inquiries}`,
    `Записи истории: ${n.history}`,
    "",
    "Будут удалены все клиенты, дополнительные контакты, заявки и журнал событий. Цепочка хешей начнётся заново.",
    "Белый список команды и права «+» останутся.",
    "",
    "Это нельзя отменить. Кнопка действует 5 минут.",
  ].join("\n");
}

export function purgeResult(counts) {
  const n = countsOf(counts);
  return [
    "База очищена.",
    "",
    `Клиенты: ${n.clients}`,
    `Заявки: ${n.inquiries}`,
    `Записи истории: ${n.history}`,
    "",
    "Журнал пуст, проверка цепочки проходит на пустой цепочке.",
    "Белый список и права «+» не изменены.",
  ].join("\n");
}

// Nonce and chat id are checked before they are copied into the statement.
// The block claims the nonce and truncates in one Postgres statement, so a
// stale or reused button cannot delete anything.
export function purgeTransactionSql({ nonce, chatId }) {
  if (!/^[a-f0-9]{12}$/.test(String(nonce || ""))) return "";
  if (!/^-?\d{1,20}$/.test(canon(chatId))) return "";
  const tables = PURGE_TABLES.join(", ");
  return [
    "DO $$",
    "BEGIN",
    "  DELETE FROM pending_actions",
    `  WHERE id = '${nonce}'`,
    "    AND kind = 'purge'",
    `    AND chat_id = '${canon(chatId)}'`,
    "    AND created_at > now() - interval '5 minutes';",
    "  IF NOT FOUND THEN",
    "    RAISE EXCEPTION 'purge_expired';",
    "  END IF;",
    `  TRUNCATE TABLE ${tables} RESTART IDENTITY CASCADE;`,
    "END",
    "$$;",
  ].join("\n");
}

export async function handlePurgeCommand({
  chatId,
  fromId,
  env,
  repo,
  actor,
  now = Date.now(),
}) {
  if (!isPurgeAdmin(chatId, fromId, env)) {
    return { text: PURGE_TEXT.refused };
  }
  const secret = purgeSecret(env);
  if (!secret || !repo?.purgeCounts || !repo?.savePurgeNonce) {
    return { text: PURGE_TEXT.unavailable };
  }
  const counts = await repo.purgeCounts();
  if (!counts) return { text: PURGE_TEXT.unavailable };
  const token = issuePurgeToken({ secret, chatId, fromId, now });
  const saved = await repo.savePurgeNonce({
    nonce: token.nonce,
    chatId,
    actor: actor || "admin",
  });
  if (!saved) return { text: PURGE_TEXT.unavailable };
  return { text: purgePrompt(counts), markup: purgeKeyboard(token) };
}

export async function resolvePurgeCallback({
  data,
  chatId,
  fromId,
  chatType,
  env,
  repo,
  now = Date.now(),
}) {
  if (!isPurgeCallback(data)) return null;
  if (chatType && chatType !== "private") {
    return { answer: PURGE_TEXT.refused };
  }
  if (!isPurgeAdmin(chatId, fromId, env)) {
    return { answer: PURGE_TEXT.refused };
  }
  const verdict = verifyPurgeCallback(data, {
    secret: purgeSecret(env),
    chatId,
    fromId,
    now,
  });
  if (!verdict.ok) {
    const expired = verdict.reason === "expired";
    return {
      answer: expired ? "Срок истёк" : "Недействительно",
      editText: expired ? PURGE_TEXT.expired : PURGE_TEXT.invalid,
    };
  }
  if (verdict.action === "cancel") {
    let removed = false;
    try {
      removed = repo?.cancelPurge
        ? await repo.cancelPurge(verdict.nonce, chatId)
        : false;
    } catch {
      removed = false;
    }
    if (!removed) return { answer: "Уже не действует" };
    return {
      answer: PURGE_TEXT.cancelledToast,
      editText: PURGE_TEXT.cancelled,
    };
  }
  let result = null;
  try {
    result = repo?.purgeAll
      ? await repo.purgeAll({ nonce: verdict.nonce, chatId })
      : null;
  } catch {
    result = null;
  }
  if (!result?.ok) {
    const expired = result?.reason === "expired";
    return {
      answer: expired ? "Срок истёк" : "Не очищено",
      editText: expired ? PURGE_TEXT.expired : PURGE_TEXT.failed,
    };
  }
  return { answer: PURGE_TEXT.cleared, editText: purgeResult(result.counts) };
}
