import { historyText } from "./historyText.js";

async function readResult(response) {
  if (!response) return { ok: false };
  const data = await response.json().catch(() => null);
  if (response.ok && data?.ok !== false) {
    return { ok: true, messageId: data?.result?.message_id ?? null };
  }
  const description = String(data?.description || "");
  if (/message is not modified/i.test(description)) {
    return { ok: true, messageId: null, notModified: true };
  }
  return { ok: false, description };
}

async function callTelegram(fetchImpl, token, method, body) {
  try {
    const response = await fetchImpl(
      `https://api.telegram.org/bot${token}/${method}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
    );
    return readResult(response);
  } catch {
    return { ok: false };
  }
}

export async function deliverHistory({
  fetchImpl,
  token,
  chatId,
  inquiryId,
  events,
  repo,
}) {
  if (!token || !fetchImpl || !chatId) return { ok: false };
  const text = historyText(inquiryId, events);
  const existing = repo?.historyMessage
    ? await repo.historyMessage(inquiryId, chatId)
    : 0;
  if (existing) {
    const edited = await callTelegram(fetchImpl, token, "editMessageText", {
      chat_id: chatId,
      message_id: existing,
      text,
      disable_web_page_preview: true,
    });
    if (edited.ok) return { ok: true, edited: true, messageId: existing };
  }
  const sent = await callTelegram(fetchImpl, token, "sendMessage", {
    chat_id: chatId,
    text,
    disable_web_page_preview: true,
  });
  if (sent.ok && sent.messageId && repo?.saveHistoryMessage) {
    await repo.saveHistoryMessage(inquiryId, chatId, sent.messageId);
  }
  return { ok: sent.ok, edited: false, messageId: sent.messageId || 0 };
}
