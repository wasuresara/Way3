import { historyText } from "./historyText.js";
import { inquiryKeyboard, STATUS_LABEL } from "./keyboard.js";
import { renderInquiry } from "./inquiryFormat.js";
import { linkSecret, requestOrigin } from "./links.js";
import { normalizeUsername } from "./whitelist.js";

function actorName(from) {
  const name = normalizeUsername(from?.username);
  return name ? `@${name}` : `chat ${from?.id ?? "?"}`;
}

async function answer(fetchImpl, token, id, text) {
  if (!token) return;
  await fetchImpl(`https://api.telegram.org/bot${token}/answerCallbackQuery`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ callback_query_id: id, text: text || "" }),
  }).catch(() => {});
}

async function editMessage(fetchImpl, token, chatId, messageId, text, markup) {
  await fetchImpl(`https://api.telegram.org/bot${token}/editMessageText`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      message_id: messageId,
      text,
      parse_mode: "HTML",
      disable_web_page_preview: true,
      reply_markup: markup,
    }),
  }).catch(() => {});
}

async function allowed(chatId, env, repo) {
  const admin = String(env.TELEGRAM_CHAT_ID || "").trim();
  if (admin && String(chatId) === admin) return true;
  if (!repo?.allowedChat) return false;
  return repo.allowedChat(chatId);
}

function statusRecord(inquiry, status, actor, at) {
  return {
    ...inquiry,
    statusLabel: STATUS_LABEL[status] || status,
    statusActor: actor,
    statusWhen:
      new Intl.DateTimeFormat("de-DE", {
        timeZone: "Europe/Berlin",
        day: "2-digit",
        month: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
        hourCycle: "h23",
      }).format(new Date(at)) + " Uhr (Europe/Berlin)",
  };
}

export async function handleCallback(callback, deps) {
  const { env, fetchImpl, repo } = deps;
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  const data = String(callback.data || "");
  const chatId = callback.message?.chat?.id;
  const permitted = await allowed(chatId, env, repo);
  if (!permitted) {
    await answer(fetchImpl, token, callback.id, "Доступ закрыт.");
    return;
  }
  if (!repo?.getInquiry) {
    await answer(fetchImpl, token, callback.id, "База ещё не подключена.");
    return;
  }

  const history = /^hi:([a-f0-9]{8})$/.exec(data);
  if (history) {
    const events = await repo.history(history[1]);
    const text = historyText(history[1], events);
    if (token) {
      await fetchImpl(`https://api.telegram.org/bot${token}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chat_id: chatId,
          text,
          disable_web_page_preview: true,
        }),
      }).catch(() => {});
    }
    await answer(fetchImpl, token, callback.id, "");
    return;
  }

  const status = /^st:([a-f0-9]{8}):(booked|missed|declined)$/.exec(data);
  if (!status) {
    await answer(fetchImpl, token, callback.id, "");
    return;
  }
  const inquiryId = status[1];
  const next = status[2];
  const at = new Date().toISOString();
  const actor = actorName(callback.from);
  const saved = await repo.setStatus(inquiryId, next, actor, at);
  if (!saved) {
    await answer(fetchImpl, token, callback.id, "Не удалось обновить.");
    return;
  }
  const inquiry = await repo.getInquiry(inquiryId);
  const rendered = renderInquiry(
    statusRecord(inquiry, next, actor, at),
    new Date(inquiry.createdAt),
  );
  const secret = linkSecret(env);
  const origin = requestOrigin(deps.request, env);
  const messages = await repo.listMessages(inquiryId);
  for (const message of messages) {
    const markup = inquiryKeyboard({
      origin,
      secret,
      inquiryId,
      record: inquiry,
      chatId: message.chatId,
    });
    await editMessage(
      fetchImpl,
      token,
      message.chatId,
      message.messageId,
      rendered.html,
      markup,
    );
  }
  await answer(fetchImpl, token, callback.id, STATUS_LABEL[next]);
}
