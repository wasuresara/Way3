import { decideDeletion, erasedNotice, mayErase } from "./erasure.js";
import { deliverHistory } from "./historyDelivery.js";
import { inquiryKeyboard } from "./keyboard.js";
import { renderInquiry } from "./inquiryFormat.js";
import { linkSecret, requestOrigin } from "./links.js";
import { isPurgeCallback, resolvePurgeCallback } from "./purge.js";
import { canonicalStatus, statusLabel } from "./statuses.js";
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
    statusLabel: statusLabel(status) || status,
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

async function presentPurge(callback, deps) {
  const { env, fetchImpl, repo } = deps;
  const bot = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = callback.message?.chat?.id;
  const messageId = callback.message?.message_id;
  const data = String(callback.data || "");
  const chatType = callback.message?.chat?.type;
  let outcome = null;
  try {
    outcome = await resolvePurgeCallback({
      data,
      chatId,
      fromId: callback.from?.id,
      chatType,
      env,
      repo,
      now: deps.now,
    });
  } catch {
    outcome = null;
  }
  if (!outcome) {
    await answer(
      fetchImpl,
      bot,
      callback.id,
      "Не получилось очистить базу. Данные не изменены.",
    );
    return;
  }
  const ack = answer(fetchImpl, bot, callback.id, outcome.answer || "");
  if (outcome.editText && messageId != null) {
    await editMessage(fetchImpl, bot, chatId, messageId, outcome.editText, {
      inline_keyboard: [],
    });
  }
  await ack;
}

export async function handleCallback(callback, deps) {
  const { env, fetchImpl, repo } = deps;
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  const data = String(callback.data || "");
  if (isPurgeCallback(data)) {
    await presentPurge(callback, deps);
    return;
  }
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

  const decision = /^(dy|dn):([a-f0-9]{8})$/.exec(data);
  if (decision) {
    await handleDecision(
      callback,
      deps,
      decision[1] === "dy" ? "confirm" : "cancel",
      decision[2],
    );
    return;
  }

  const history = /^hi:([a-f0-9]{8})$/.exec(data);
  if (history) {
    const ack = answer(fetchImpl, token, callback.id, "");
    const events = await repo.history(history[1]);
    await deliverHistory({
      fetchImpl,
      token,
      chatId,
      inquiryId: history[1],
      events,
      repo,
    });
    await ack;
    return;
  }

  const status = /^st:([a-f0-9]{8}):(booked|progress|declined|missed)$/.exec(
    data,
  );
  if (!status) {
    await answer(fetchImpl, token, callback.id, "");
    return;
  }
  const inquiryId = status[1];
  const next = canonicalStatus(status[2]);
  if (!next) {
    await answer(fetchImpl, token, callback.id, "");
    return;
  }
  const at = new Date().toISOString();
  const actor = actorName(callback.from);
  const ack = answer(fetchImpl, token, callback.id, statusLabel(next));
  const saved = await repo.setStatus(inquiryId, next, actor, at);
  if (!saved) {
    await ack;
    await answer(fetchImpl, token, callback.id, "Не удалось обновить.");
    return;
  }
  const [inquiry, messages] = await Promise.all([
    repo.getInquiry(inquiryId),
    repo.listMessages(inquiryId),
  ]);
  const rendered = renderInquiry(
    statusRecord(inquiry, next, actor, at),
    new Date(inquiry.createdAt),
  );
  const secret = linkSecret(env);
  const origin = requestOrigin(deps.request, env);
  await Promise.all(
    messages.map((message) => {
      const markup = inquiryKeyboard({
        origin,
        secret,
        inquiryId,
        record: inquiry,
        chatId: message.chatId,
      });
      return editMessage(
        fetchImpl,
        token,
        message.chatId,
        message.messageId,
        rendered.html,
        markup,
      );
    }),
  );
  await ack;
}

async function eraseAllowed(chatId, env, repo) {
  const admin = String(env.TELEGRAM_CHAT_ID || "").trim();
  const isAdmin = Boolean(admin) && String(chatId) === admin;
  const canDelete = repo?.canDeleteChat
    ? await repo.canDeleteChat(chatId)
    : false;
  return mayErase({ isAdmin, canDelete });
}

async function handleDecision(callback, deps, action, token) {
  const { env, fetchImpl, repo } = deps;
  const bot = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  const chatId = callback.message?.chat?.id;
  const allowed = await eraseAllowed(chatId, env, repo);
  if (!allowed) {
    await answer(fetchImpl, bot, callback.id, "Nur mit +.");
    return;
  }
  if (!repo?.takePending) {
    await answer(fetchImpl, bot, callback.id, "База ещё не подключена.");
    return;
  }
  const pending = await repo.takePending(token, chatId);
  const decision = decideDeletion({ allowed: true, pending, action });
  const promptId = callback.message?.message_id;
  if (!decision.ok) {
    const note =
      decision.reason === "cancelled" ? "Abgebrochen." : "Nicht mehr gültig.";
    const ack = answer(fetchImpl, bot, callback.id, note);
    if (decision.reason === "cancelled" && promptId) {
      await editMessage(fetchImpl, bot, chatId, promptId, "Abgebrochen.", {
        inline_keyboard: [],
      });
    }
    await ack;
    return;
  }
  const at = new Date().toISOString();
  const actor = actorName(callback.from);
  let result = null;
  try {
    result =
      decision.kind === "clear"
        ? await repo.clearInquiry(decision.targetId, actor, at)
        : await repo.eraseClient(decision.targetId, actor, at);
  } catch {
    result = null;
  }
  if (!result) {
    await answer(fetchImpl, bot, callback.id, "Nicht gelöscht.");
    return;
  }
  const ack = answer(fetchImpl, bot, callback.id, "Gelöscht.");
  const notice = erasedNotice(actor, at);
  const edits = [];
  for (const message of result.messages || []) {
    edits.push(
      editMessage(
        fetchImpl,
        bot,
        message.chatId,
        message.messageId,
        notice.html,
        { inline_keyboard: [] },
      ),
    );
  }
  if (promptId) {
    edits.push(
      editMessage(
        fetchImpl,
        bot,
        chatId,
        promptId,
        decision.kind === "clear" ? "Anfrage geleert." : "Kunde gelöscht.",
        { inline_keyboard: [] },
      ),
    );
  }
  await Promise.all(edits);
  await ack;
}
