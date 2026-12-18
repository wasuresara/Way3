/* eslint-env node */
import { normalizeInquiry } from "../src/components/Inquiry/inquiryCatalog.js";
import { renderInquiry } from "../server/inquiryFormat.js";
import { inquiryKeyboard } from "../server/keyboard.js";
import { linkSecret, requestOrigin } from "../server/links.js";
import { createNeonRepo } from "../server/repo.js";
import { sendTelegramHtml } from "../server/telegramSend.js";
import { subscriberChatIds } from "../server/whitelist.js";

export const maxDuration = 15;

// Same public Web3Forms key the main-page form already ships in the browser.
// Used only when TELEGRAM_BOT_TOKEN or TELEGRAM_CHAT_ID is missing, or Telegram fails.
const WEB3FORMS_KEY = "41ed0238-761d-448a-bc1f-219407011160";
const WEB3FORMS_URL = "https://api.web3forms.com/submit";

const WINDOW_MS = 10 * 60 * 1000;
const MAX_REQUESTS = 5;
const MAX_BODY = 6000;

const hits = new Map();

const ALLOWED_ORIGINS = new Set([
  "https://theway.berlin",
  "https://www.theway.berlin",
]);

export function resetInquiryLimits() {
  hits.clear();
}

function json(body, status, request) {
  return withCors(
    new Response(JSON.stringify(body), {
      status,
      headers: {
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      },
    }),
    request,
  );
}

function withCors(response, request) {
  const origin = request?.headers?.get("origin");
  if (!origin || !ALLOWED_ORIGINS.has(origin)) return response;
  const headers = new Headers(response.headers);
  headers.set("Access-Control-Allow-Origin", origin);
  headers.set("Vary", "Origin");
  headers.set("Access-Control-Allow-Methods", "POST, OPTIONS");
  headers.set("Access-Control-Allow-Headers", "Content-Type");
  return new Response(response.body, { status: response.status, headers });
}

function clientIp(request) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return request.headers.get("x-real-ip") || "unknown";
}

function rateLimit(ip, now) {
  const entry = hits.get(ip);
  if (!entry || now - entry.start > WINDOW_MS) {
    hits.set(ip, { start: now, count: 1 });
  } else {
    entry.count += 1;
    if (entry.count > MAX_REQUESTS) return true;
  }
  if (hits.size > 1000) {
    for (const [key, value] of hits) {
      if (now - value.start > WINDOW_MS) hits.delete(key);
    }
  }
  return false;
}

function telegramConfig(env) {
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (!token || !chatId) return null;
  return { token, chatId };
}

async function recipientChatIds(env, deps, repo) {
  const admin = String(env.TELEGRAM_CHAT_ID || "").trim();
  let extra = [];
  let adminPaused = false;
  try {
    if (deps.subscribers) extra = await deps.subscribers();
    else if (repo?.configured && repo.read) {
      const data = await repo.read();
      extra = data ? subscriberChatIds(data) : [];
      adminPaused = Boolean(data?.adminPaused);
    }
  } catch {
    extra = [];
  }
  const ids = [];
  if (admin && !adminPaused) ids.push(admin);
  for (const id of extra) {
    const value = String(id || "").trim();
    if (value && !ids.includes(value)) ids.push(value);
  }
  return ids;
}

async function sendWeb3Forms(fetchImpl, record, text) {
  const payload = {
    access_key: WEB3FORMS_KEY,
    subject: `Anfrage theWAY Berlin: ${record.name}`,
    from_name: record.name,
    name: record.name,
    message: text,
    phone: record.phone,
    botcheck: "",
  };
  if (record.email) {
    payload.email = record.email;
    payload.replyto = record.email;
  }
  const res = await fetchImpl(WEB3FORMS_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) return false;
  const data = await res.json().catch(() => null);
  return data?.success === true;
}

export async function handleInquiry(request, deps = {}) {
  const now = deps.now ? deps.now() : new Date();
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;

  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return json({ ok: false, error: "bad_request" }, 400, request);
  }
  if (raw.length > MAX_BODY) {
    return json({ ok: false, error: "too_large" }, 413, request);
  }

  let body;
  try {
    body = JSON.parse(raw);
  } catch {
    return json({ ok: false, error: "bad_request" }, 400, request);
  }

  if (rateLimit(clientIp(request), now.getTime())) {
    return json({ ok: false, error: "rate_limited" }, 429, request);
  }

  const parsed = normalizeInquiry(body, now);
  if (!parsed.ok) return json({ ok: false, error: parsed.error }, 400, request);
  if (parsed.honeypot) return json({ ok: true }, 200, request);

  const repo = deps.repo || createNeonRepo(env);
  let inquiryId = null;
  let record = parsed.record;
  if (repo.configured && repo.createInquiry) {
    try {
      inquiryId = await repo.createInquiry(record, now.toISOString());
    } catch {
      inquiryId = null;
    }
  }
  if (inquiryId && repo.getInquiry) {
    try {
      const saved = await repo.getInquiry(inquiryId);
      if (saved?.visitNo > 1) record = { ...record, visitNo: saved.visitNo };
    } catch {
      // The message still goes out if the visit number cannot be read.
    }
  }

  const rendered = renderInquiry(record, now);
  const telegram = telegramConfig(env);
  if (telegram) {
    const chatIds = await recipientChatIds(env, deps, repo);
    const origin = requestOrigin(request, env);
    const secret = linkSecret(env);
    let adminOk = false;
    let delivered = false;
    for (const chatId of chatIds) {
      const markup = inquiryId
        ? inquiryKeyboard({
            origin,
            secret,
            inquiryId,
            record: parsed.record,
            chatId,
          })
        : undefined;
      const sent = await sendTelegramHtml(
        fetchImpl,
        telegram.token,
        chatId,
        rendered,
        markup,
      );
      if (sent.ok) delivered = true;
      if (sent.ok && chatId === telegram.chatId) adminOk = true;
      if (sent.ok && sent.messageId && inquiryId && repo.saveMessage) {
        try {
          await repo.saveMessage(inquiryId, chatId, sent.messageId);
        } catch {
          // The message was delivered even if we cannot edit it later.
        }
      }
    }
    const adminTargeted = chatIds.includes(telegram.chatId);
    if (adminOk || (!adminTargeted && delivered)) {
      return json({ ok: true }, 200, request);
    }
  }

  try {
    const sent = await sendWeb3Forms(fetchImpl, parsed.record, rendered.text);
    if (sent) return json({ ok: true }, 200, request);
  } catch {
    return json({ ok: false, error: "send_failed" }, 502, request);
  }
  return json({ ok: false, error: "send_failed" }, 502, request);
}

export function OPTIONS(request) {
  return withCors(new Response(null, { status: 204 }), request);
}

export function POST(request) {
  return handleInquiry(request);
}
