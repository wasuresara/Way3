export async function sendTelegramText(
  fetchImpl,
  token,
  chatId,
  text,
  extra = {},
) {
  try {
    const res = await fetchImpl(
      `https://api.telegram.org/bot${token}/sendMessage`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: true,
          ...extra,
        }),
      },
    );
    if (!res.ok) return { ok: false, messageId: null };
    const data = await res.json().catch(() => null);
    return {
      ok: data?.ok === true,
      messageId: data?.result?.message_id ?? null,
    };
  } catch {
    return { ok: false, messageId: null };
  }
}

export async function sendTelegramHtml(
  fetchImpl,
  token,
  chatId,
  rendered,
  replyMarkup,
) {
  const extra = { parse_mode: "HTML" };
  if (replyMarkup) extra.reply_markup = replyMarkup;
  const first = await sendTelegramText(
    fetchImpl,
    token,
    chatId,
    rendered.htmlTel,
    extra,
  );
  if (first.ok) return first;
  if (rendered.htmlTel === rendered.html) return first;
  return sendTelegramText(fetchImpl, token, chatId, rendered.html, extra);
}
