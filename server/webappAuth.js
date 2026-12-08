import { createHmac, timingSafeEqual } from "node:crypto";
import { normalizeUsername } from "./whitelist.js";

export const INIT_DATA_MAX_AGE_SEC = 24 * 60 * 60;

function dataCheckString(params) {
  return [...params.entries()]
    .filter(([key]) => key !== "hash")
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([key, value]) => `${key}=${value}`)
    .join("\n");
}

function secretKey(botToken) {
  return createHmac("sha256", "WebAppData").update(botToken).digest();
}

export function signInitData(fields, botToken) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(fields)) {
    if (key === "hash" || value == null) continue;
    params.set(key, String(value));
  }
  const hash = createHmac("sha256", secretKey(botToken))
    .update(dataCheckString(params))
    .digest("hex");
  params.set("hash", hash);
  return params.toString();
}

export function verifyInitData(
  initData,
  botToken,
  now = Date.now(),
  maxAgeSec = INIT_DATA_MAX_AGE_SEC,
) {
  const raw = String(initData || "").trim();
  const token = String(botToken || "").trim();
  if (!raw || !token) return { ok: false, reason: "missing" };
  const params = new URLSearchParams(raw);
  const hash = params.get("hash") || "";
  if (!/^[a-f0-9]{64}$/.test(hash)) return { ok: false, reason: "hash" };
  const calculated = createHmac("sha256", secretKey(token))
    .update(dataCheckString(params))
    .digest("hex");
  const left = Buffer.from(calculated, "hex");
  const right = Buffer.from(hash, "hex");
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { ok: false, reason: "hash" };
  }
  const authDate = Number(params.get("auth_date"));
  if (!Number.isFinite(authDate) || authDate <= 0) {
    return { ok: false, reason: "auth_date" };
  }
  const nowSec = Math.floor(now / 1000);
  if (authDate > nowSec + 60) return { ok: false, reason: "auth_date" };
  if (nowSec - authDate > maxAgeSec) return { ok: false, reason: "stale" };
  let user = null;
  try {
    user = JSON.parse(params.get("user") || "null");
  } catch {
    user = null;
  }
  if (!user || user.id == null) return { ok: false, reason: "user" };
  return { ok: true, user, authDate };
}

export function resolveAccess({ user, adminChatId, users }) {
  const userId = String(user?.id ?? "");
  const username = normalizeUsername(user?.username);
  const actor = username ? `@${username}` : `chat ${userId}`;
  const admin = String(adminChatId || "").trim();
  if (admin && userId === admin) {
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
