/* eslint-env node */
import { createNeonRepo } from "../server/repo.js";
import { canonicalStatus } from "../server/statuses.js";
import { resolveAccess, verifyInitData } from "../server/webappAuth.js";

const MAX_BODY = 20000;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}

async function accessFor(request, deps) {
  const env = deps.env || process.env;
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  const initData = request.headers.get("x-telegram-init-data") || "";
  const now = deps.now ? deps.now() : Date.now();
  const verified = verifyInitData(initData, token, now);
  if (!verified.ok) {
    return { error: json({ ok: false, error: verified.reason }, 403) };
  }
  const repo = deps.repo || createNeonRepo(env);
  let users = {};
  if (repo.read) {
    const data = await repo.read();
    users = data?.users || {};
  }
  const access = resolveAccess({
    user: verified.user,
    chat: verified.chat,
    adminChatId: String(env.TELEGRAM_CHAT_ID || "").trim(),
    users,
  });
  if (!access.ok)
    return { error: json({ ok: false, error: "forbidden" }, 403) };
  return { access, repo, env };
}

function sortOf(value) {
  if (value === "inquiries" || value === "booked" || value === "last")
    return value;
  return "last";
}

export async function handleAdmin(request, deps = {}) {
  const url = new URL(request.url);
  let opened;
  try {
    opened = await accessFor(request, deps);
  } catch {
    return json({ ok: false, error: "store" }, 503);
  }
  if (opened.error) return opened.error;
  const { access, repo } = opened;
  const at = new Date(deps.now ? deps.now() : Date.now()).toISOString();

  if (request.method === "GET") {
    const action = url.searchParams.get("action") || "list";
    if (action === "session") {
      return json({
        ok: true,
        role: access.role,
        canDelete: access.canDelete,
        canMerge: access.canMerge,
        actor: access.actor,
      });
    }
    if (action === "list") {
      if (!repo.listClients) return json({ ok: false, error: "store" }, 503);
      const clients = await repo.listClients({
        q: url.searchParams.get("q") || "",
        sort: sortOf(url.searchParams.get("sort")),
        dir: url.searchParams.get("dir") === "asc" ? "asc" : "desc",
      });
      return json({
        ok: true,
        canDelete: access.canDelete,
        canMerge: access.canMerge,
        clients,
      });
    }
    if (action === "client") {
      if (!repo.clientDetail) return json({ ok: false, error: "store" }, 503);
      const detail = await repo.clientDetail(url.searchParams.get("id") || "");
      if (!detail) return json({ ok: false, error: "missing" }, 404);
      return json({
        ok: true,
        canDelete: access.canDelete,
        canMerge: access.canMerge,
        ...detail,
      });
    }
    return json({ ok: false, error: "unknown" }, 400);
  }

  if (request.method !== "POST")
    return json({ ok: false, error: "method" }, 405);
  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return json({ ok: false, error: "bad_request" }, 400);
  }
  if (raw.length > MAX_BODY)
    return json({ ok: false, error: "too_large" }, 413);
  let body;
  try {
    body = JSON.parse(raw || "{}");
  } catch {
    return json({ ok: false, error: "bad_request" }, 400);
  }
  const action = String(body.action || "");

  if (action === "status") {
    const status = canonicalStatus(body.status);
    if (!status || !repo.setStatus)
      return json({ ok: false, error: "bad_request" }, 400);
    const saved = await repo.setStatus(
      String(body.inquiryId || ""),
      status,
      access.actor,
      at,
    );
    if (!saved) return json({ ok: false, error: "missing" }, 404);
    return json({ ok: true, inquiryId: saved, status });
  }

  if (
    action === "merge" ||
    action === "split" ||
    action === "delete" ||
    action === "clear"
  ) {
    if (!access.canDelete) return json({ ok: false, error: "forbidden" }, 403);
  } else {
    return json({ ok: false, error: "unknown" }, 400);
  }

  if (action === "merge") {
    if (!repo.mergeClients) return json({ ok: false, error: "store" }, 503);
    const result = await repo.mergeClients(
      String(body.sourceId || ""),
      String(body.targetId || ""),
      access.actor,
      at,
    );
    if (!result?.ok)
      return json({ ok: false, error: result?.error || "missing" }, 400);
    return json(result);
  }

  if (action === "split") {
    if (!repo.splitClient) return json({ ok: false, error: "store" }, 503);
    const ids = Array.isArray(body.inquiryIds)
      ? body.inquiryIds.map(String)
      : [];
    const result = await repo.splitClient(
      String(body.clientId || ""),
      ids,
      access.actor,
      at,
    );
    if (!result?.ok)
      return json({ ok: false, error: result?.error || "missing" }, 400);
    return json(result);
  }

  if (action === "delete") {
    if (!repo.eraseClient) return json({ ok: false, error: "store" }, 503);
    const result = await repo.eraseClient(
      String(body.clientId || ""),
      access.actor,
      at,
    );
    if (!result) return json({ ok: false, error: "missing" }, 404);
    return json({ ok: true, clientId: result.clientId });
  }

  if (!repo.clearInquiry) return json({ ok: false, error: "store" }, 503);
  const result = await repo.clearInquiry(
    String(body.inquiryId || ""),
    access.actor,
    at,
  );
  if (!result) return json({ ok: false, error: "missing" }, 404);
  return json({ ok: true, inquiryId: result.inquiryId });
}

export function GET(request) {
  return handleAdmin(request);
}

export function POST(request) {
  return handleAdmin(request);
}
