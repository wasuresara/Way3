/* eslint-env node */
import {
  contactTarget,
  linkSecret,
  validGoSignature,
} from "../server/links.js";
import { createNeonRepo } from "../server/repo.js";

export const maxDuration = 15;

function text(body, status) {
  return new Response(body, {
    status,
    headers: {
      "Content-Type": "text/plain; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}

export async function handleGo(request, deps = {}) {
  const env = deps.env || process.env;
  const url = new URL(request.url);
  const inquiryId = url.searchParams.get("i") || "";
  const kind = url.searchParams.get("k") || "";
  const chatId = url.searchParams.get("c") || "";
  const signature = url.searchParams.get("s") || "";
  const secret = linkSecret(env);
  if (!validGoSignature(secret, inquiryId, kind, chatId, signature)) {
    return text("Not found", 404);
  }

  const repo = deps.repo || createNeonRepo(env);
  const record = repo.getInquiry ? await repo.getInquiry(inquiryId) : null;
  const target = contactTarget(kind, record);
  if (!target) return text("Not found", 404);

  try {
    const username = repo.usernameForChat
      ? await repo.usernameForChat(chatId)
      : "";
    const actor = username ? `@${username}` : `chat ${chatId}`;
    if (repo.logContact) {
      await repo.logContact(inquiryId, kind, actor, new Date().toISOString());
    }
  } catch {
    // The call still goes through if the log write fails.
  }

  return new Response(null, {
    status: 302,
    headers: { Location: target, "Cache-Control": "no-store" },
  });
}

export function GET(request) {
  return handleGo(request);
}
