import { createHmac, timingSafeEqual } from "node:crypto";
import { dataCheckString, parseQuery } from "./telegramQuery.js";
import { normalizeUsername } from "./whitelist.js";

export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;

function secretKey(botToken) {
  return createHmac("sha256", "WebAppData").update(botToken).digest();
}

function field(pairs, key) {
  for (const [name, value] of pairs) {
    if (name === key) return value;
  }
  return "";
}

function parseObject(value) {
  let text = String(value || "").trim();
  if (!text) return null;
  for (let i = 0; i < 2; i += 1) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object") return parsed;
      return null;
    } catch {
      /* one more decode, in case the JSON is still percent-encoded */
    }
    try {
      const next = decodeURIComponent(text.replace(/\+/g, "%20"));
      if (next === text) break;
      text = next;
    } catch {
      break;
    }
  }
  return null;
}

export function idText(value) {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" && Number.isFinite(value)) {
    return String(Math.trunc(value));
  }
  return String(value ?? "").trim();
}

export function signInitData(fields, botToken) {
  const pairs = [];
  for (const [key, value] of Object.entries(fields)) {
    if (key === "hash" || value == null) continue;
    pairs.push([key, String(value)]);
  }
  const encoded = pairs
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
    )
    .join("&");
  const hash = createHmac("sha256", secretKey(botToken))
    .update(dataCheckString(encoded))
    .digest("hex");
  return `${encoded}&hash=${hash}`;
}

export function verifyInitData(
  initData,
  botToken,
  now = Date.now(),
  maxAgeSec = INIT_DATA_MAX_AGE_SEC,
) {
  const raw = String(initData || "").trim();
  const token = String(botToken || "").trim();
  if (!raw) return { ok: false, reason: "missing" };
  if (!token) return { ok: false, reason: "unavailable" };
  const pairs = parseQuery(raw);
  const hash = field(pairs, "hash");
  if (!/^[a-f0-9]{64}$/.test(hash)) return { ok: false, reason: "hash" };
  const calculated = createHmac("sha256", secretKey(token))
    .update(dataCheckString(raw))
    .digest("hex");
  const left = Buffer.from(calculated, "hex");
  const right = Buffer.from(hash, "hex");
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { ok: false, reason: "hash" };
  }
  const authDate = Number(field(pairs, "auth_date"));
  if (!Number.isFinite(authDate) || authDate <= 0) {
    return { ok: false, reason: "auth_date" };
  }
  const nowSec = Math.floor(now / 1000);
  if (authDate > nowSec + 60) return { ok: false, reason: "auth_date" };
  if (nowSec - authDate > maxAgeSec) return { ok: false, reason: "stale" };
  const user = parseObject(field(pairs, "user"));
  if (!user || idText(user.id) === "") return { ok: false, reason: "user" };
  const chat = parseObject(field(pairs, "chat"));
  return { ok: true, user, chat, authDate };
}

export function resolveAccess({ user, chat, adminChatId, users }) {
  const userId = idText(user?.id);
  const username = normalizeUsername(user?.username);
  const actor = username ? `@${username}` : userId ? `chat ${userId}` : "chat";
  const admin = idText(adminChatId);
  // A private chat with the bot uses the person's user id as the chat id.
  // TELEGRAM_CHAT_ID is that id, so the owner matches initData.user.id.
  const chatId = idText(chat?.id);
  const isAdmin =
    Boolean(admin) &&
    (userId === admin || (chatId === admin && userId === chatId));
  if (isAdmin) {
    return {
      ok: true,
      role: "admin",
      canDelete: true,
      canMerge: true,
      actor,
      userId,
    };
  }
  const list = users || {};
  const byChat = Object.entries(list).find(
    ([, row]) => row?.chatId && String(row.chatId) === userId,
  );
  const byName = username && list[username] ? [username, list[username]] : null;
  const match = byChat || byName;
  if (!match) return { ok: false, reason: "forbidden" };
  const canDelete = Boolean(match[1].canDelete);
  return {
    ok: true,
    role: "staff",
    canDelete,
    canMerge: canDelete,
    actor,
    userId,
  };
}
