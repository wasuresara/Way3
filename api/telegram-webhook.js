/* eslint-env node */
import { waitUntil } from "@vercel/functions";
import {
  adminAppUrl,
  clearChatCommands,
  invalidateBotCommands,
  menuCacheWarm,
  syncMenuFromStore,
  unknownCommandText,
} from "../server/botCommands.js";
import { deliverHistory } from "../server/historyDelivery.js";
import {
  historyUsageText,
  recentInquiriesKeyboard,
  recentInquiriesText,
} from "../server/historyText.js";
import { handlePurgeCommand } from "../server/purge.js";
import { createNeonRepo } from "../server/repo.js";
import { actorFrom, handleStaffCommand } from "../server/staffCommands.js";
import { handleCallback } from "../server/telegramActions.js";
import { sendTelegramText } from "../server/telegramSend.js";
import {
  addUser,
  listText,
  setAdminDelivery,
  normalizeUsername,
  parseCommand,
  removeUser,
  subscribe,
  subscriberChatIds,
  unsubscribe,
} from "../server/whitelist.js";

export const maxDuration = 15;

const MAX_BODY = 32000;

const COPY = {
  welcome: "Du erhältst ab jetzt die Anfragen von theWAY.",
  closed:
    "Der Zugang ist geschlossen. Nur freigeschaltete Personen erhalten Anfragen.",
  closedName:
    "Der Zugang ist geschlossen. Für eine Freischaltung braucht dieses Konto einen öffentlichen @username.",
  notReady:
    "Der Bot ist gerade nicht erreichbar. Bitte später noch einmal /start senden.",
  adminStart: "Fortgesetzt. Dieser Chat erhält wieder jede Anfrage.",
  adminAlreadyOn: "Dieser Chat erhält schon jede Anfrage.",
  adminStop:
    "Pausiert. Dieser Chat erhält keine Anfragen, bis /start. Alle Befehle bleiben verfügbar.",
  adminAlreadyPaused:
    "Dieser Chat ist schon pausiert und erhält keine Anfragen.",
  addDenied: "Nur der Admin oder jemand mit + kann Personen freischalten.",
  messageUsage: "Так: /message Text",
  infoUsage: "Так: /info Text",
  stopped: "Du erhältst keine Anfragen mehr. Mit /start geht es wieder an.",
  already: "Du erhältst gerade keine Anfragen. Mit /start geht es wieder an.",
  store:
    "Die Liste ist noch nicht verbunden. Im Projekt fehlt DATABASE_URL (Neon Postgres).",
  addUsage: "Так: /add @username",
  removeUsage: "Так: /remove @username",
  retry: "Das hat nicht geklappt. Bitte noch einmal versuchen.",
};

function json(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    },
  });
}

function broadcastHtml(label, text) {
  const safe = String(text)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `${label}: ${safe}`;
}

function isAdmin(chatId, env) {
  const admin = String(env.TELEGRAM_CHAT_ID || "").trim();
  return Boolean(admin) && String(chatId) === admin;
}

async function mayAddWhitelist(chatId, env, store) {
  if (isAdmin(chatId, env)) return "admin";
  let data = null;
  try {
    data = store?.read ? await store.read() : null;
  } catch {
    data = null;
  }
  const id = String(chatId);
  let listed = false;
  for (const user of Object.values(data?.users || {})) {
    if (String(user?.chatId || "") !== id) continue;
    listed = true;
    if (user.canDelete) return "plus";
  }
  return listed ? "staff" : "no";
}

function defaultStore(env) {
  return createNeonRepo(env);
}

async function replyTo(fetchImpl, env, chatId, text, markup) {
  const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token || !text) return;
  const extra = markup ? { reply_markup: markup } : {};
  await sendTelegramText(fetchImpl, token, chatId, text, extra);
}

function firstToken(arg) {
  return (
    String(arg || "")
      .trim()
      .split(/\s+/)[0] || ""
  );
}

function addedText(name) {
  return `@${name} ist freigeschaltet. Die Person schickt /start an @theway_berlin_bot.`;
}

export async function handleWebhook(request, deps = {}) {
  const env = deps.env || process.env;
  const fetchImpl = deps.fetch || fetch;
  const store = deps.store || defaultStore(env);
  const repo = deps.repo || store;
  const secret = String(env.TELEGRAM_WEBHOOK_SECRET || "").trim();
  const header = request.headers.get("x-telegram-bot-api-secret-token") || "";
  if (!secret || header !== secret) return json({ ok: false }, 401);

  let raw = "";
  try {
    raw = await request.text();
  } catch {
    return json({ ok: true }, 200);
  }
  if (raw.length > MAX_BODY) return json({ ok: false }, 413);

  let update;
  try {
    update = JSON.parse(raw);
  } catch {
    return json({ ok: true }, 200);
  }

  let menuDirty = false;
  let menuScheduled = false;
  const syncMenu = async () => {
    if (deps.syncCommands === false) return;
    try {
      await syncMenuFromStore({ fetchImpl, env, store });
    } catch {
      invalidateBotCommands();
    }
  };
  const scheduleMenuSync = () => {
    if (deps.syncCommands === false || menuScheduled) return;
    menuScheduled = true;
    const pending = syncMenu();
    const keep =
      typeof deps.waitUntil === "function" ? deps.waitUntil : waitUntil;
    try {
      keep(pending);
    } catch {
      pending.catch(() => {});
    }
  };
  const done = () => {
    if (menuDirty || !menuCacheWarm()) scheduleMenuSync();
    return json({ ok: true }, 200);
  };

  if (update?.callback_query) {
    await handleCallback(update.callback_query, {
      env,
      fetchImpl,
      repo,
      request,
    });
    return done();
  }

  const message = update?.message;
  if (!message || message.chat?.type !== "private") return done();

  const command = parseCommand(message.text || "");
  const chatId = message.chat.id;
  const username = message.from?.username || "";
  const say = (text, markup) => replyTo(fetchImpl, env, chatId, text, markup);
  if (!command) {
    if (
      String(message.text || "")
        .trim()
        .startsWith("/")
    ) {
      await say(unknownCommandText());
    }
    return done();
  }

  if (command.name === "purge") {
    try {
      const result = await handlePurgeCommand({
        chatId,
        fromId: message.from?.id,
        env,
        repo,
        actor: actorFrom(message.from),
        now: deps.now,
      });
      if (result?.text) await say(result.text, result.markup);
    } catch {
      await say("Не получилось подготовить очистку. Данные не изменены.");
    }
    return done();
  }

  if (
    command.name === "help" ||
    command.name === "client" ||
    command.name === "stats" ||
    command.name === "delete" ||
    command.name === "clear" ||
    command.name === "grant" ||
    command.name === "revoke" ||
    command.name === "admin"
  ) {
    const admin = isAdmin(chatId, env);
    let staff = admin;
    let plus = admin;
    if (!admin) {
      const [allowedChat, canDelete] = await Promise.all([
        repo.allowedChat ? repo.allowedChat(chatId) : false,
        repo.canDeleteChat ? repo.canDeleteChat(chatId) : false,
      ]);
      staff = Boolean(allowedChat);
      plus = Boolean(canDelete);
    }
    try {
      const result = await handleStaffCommand({
        command,
        chatId,
        actor: actorFrom(message.from),
        isAdmin: admin,
        staff,
        plus,
        repo,
        store,
        adminUrl: adminAppUrl(env),
      });
      if (result?.text) await say(result.text, result.markup);
      if (result?.changed) menuDirty = true;
    } catch {
      await say(COPY.retry);
    }
    return done();
  }

  if (
    command.name === "add" ||
    command.name === "remove" ||
    command.name === "list"
  ) {
    if (command.name === "add") {
      const who = await mayAddWhitelist(chatId, env, store);
      if (who === "no") return done();
      if (who === "staff") {
        await say(COPY.addDenied);
        return done();
      }
    } else if (!isAdmin(chatId, env)) return done();
    try {
      if (command.name === "list") {
        const data = await store.read();
        await say(data ? listText(data) : COPY.store);
        return done();
      }
      let status = "invalid";
      let name = "";
      let removedChat = "";
      if (command.name === "remove") {
        const current = await store.read();
        const target = normalizeUsername(firstToken(command.arg));
        removedChat = current?.users?.[target]?.chatId || "";
      }
      const updated = await store.update((data) => {
        const result =
          command.name === "add"
            ? addUser(data, firstToken(command.arg))
            : removeUser(data, firstToken(command.arg));
        status = result.status;
        name = result.name || "";
        return result.data;
      });
      if (status === "added" || status === "removed") menuDirty = true;
      if (updated == null) {
        await say(COPY.store);
        return done();
      }
      if (command.name === "add") {
        if (status === "added") await say(addedText(name));
        else if (status === "exists")
          await say(`@${name} steht schon auf der Liste.`);
        else await say(COPY.addUsage);
      } else if (status === "removed") {
        await say(`@${name} ist entfernt und bekommt keine Anfragen mehr.`);
        if (
          removedChat &&
          String(removedChat) !== String(env.TELEGRAM_CHAT_ID || "").trim()
        ) {
          try {
            await clearChatCommands({
              fetchImpl,
              token: String(env.TELEGRAM_BOT_TOKEN || "").trim(),
              chatId: removedChat,
            });
            invalidateBotCommands();
          } catch {
            // The person is already off the list. The menu can be cleared later.
          }
        }
      } else if (status === "missing") {
        await say(`@${name} steht nicht auf der Liste.`);
      } else await say(COPY.removeUsage);
    } catch {
      await say(COPY.retry);
    }
    return done();
  }

  if (command.name === "history" || command.name === "verify") {
    const staff =
      isAdmin(chatId, env) ||
      (repo.allowedChat ? await repo.allowedChat(chatId) : false);
    if (!staff) return done();
    if (!repo.configured && !deps.repo) {
      await say(COPY.store);
      return done();
    }
    try {
      if (command.name === "verify") {
        if (!isAdmin(chatId, env)) return done();
        const result = await repo.verify();
        await say(
          result.ok
            ? result.redacted
              ? `Kette in Ordnung, ${result.count} Ereignisse. ${result.redacted} ohne Inhalt nach Löschung.`
              : `Kette in Ordnung, ${result.count} Ereignisse.`
            : `Kette unterbrochen bei seq ${result.brokenSeq}.`,
        );
      } else if (!firstToken(command.arg)) {
        const rows = repo.recentInquiries ? await repo.recentInquiries(8) : [];
        await say(
          recentInquiriesText(rows),
          rows.length ? recentInquiriesKeyboard(rows) : undefined,
        );
      } else if (!/^[a-f0-9]{8}$/.test(firstToken(command.arg).toLowerCase())) {
        await say(historyUsageText());
      } else {
        const inquiryId = firstToken(command.arg).toLowerCase();
        const events = await repo.history(inquiryId);
        await deliverHistory({
          fetchImpl,
          token: String(env.TELEGRAM_BOT_TOKEN || "").trim(),
          chatId,
          inquiryId,
          events,
          repo,
        });
      }
    } catch {
      await say(COPY.retry);
    }
    return done();
  }

  if (command.name === "message" || command.name === "info") {
    if (!isAdmin(chatId, env)) return done();
    const text = String(command.arg || "").trim();
    if (!text) {
      await say(command.name === "info" ? COPY.infoUsage : COPY.messageUsage);
      return done();
    }
    let data = null;
    try {
      data = store?.read ? await store.read() : null;
    } catch {
      data = null;
    }
    if (!data) {
      await say(COPY.store);
      return done();
    }
    const adminId = String(env.TELEGRAM_CHAT_ID || "").trim();
    const ids = subscriberChatIds(data);
    if (adminId && !ids.includes(adminId)) ids.push(adminId);
    const token = String(env.TELEGRAM_BOT_TOKEN || "").trim();
    const label = command.name === "info" ? "Info" : "Message";
    const body = broadcastHtml(label, text);
    let sent = 0;
    for (const id of ids) {
      const result = await sendTelegramText(fetchImpl, token, id, body, {
        parse_mode: "HTML",
      });
      if (result.ok) sent += 1;
    }
    await say(
      sent === 1 ? "Gesendet an 1 Person." : `Gesendet an ${sent} Personen.`,
    );
    return done();
  }

  if (command.name === "start") {
    if (isAdmin(chatId, env)) {
      try {
        let status = "running";
        const updated = await store.update((data) => {
          const result = setAdminDelivery(data, false);
          status = result.status;
          return result.data;
        });
        if (updated == null) await say(COPY.notReady);
        else if (status === "resumed") await say(COPY.adminStart);
        else await say(COPY.adminAlreadyOn);
      } catch {
        await say(COPY.notReady);
      }
      return done();
    }
    if (!normalizeUsername(username)) {
      await say(COPY.closedName);
      return done();
    }
    try {
      let status = "closed";
      const updated = await store.update((data) => {
        const result = subscribe(data, username, chatId);
        status = result.status;
        return result.data;
      });
      if (status === "subscribed") menuDirty = true;
      if (updated == null) await say(COPY.notReady);
      else if (status === "subscribed") await say(COPY.welcome);
      else await say(COPY.closed);
    } catch {
      await say(COPY.notReady);
    }
    return done();
  }

  if (command.name === "stop") {
    if (isAdmin(chatId, env)) {
      try {
        let status = "paused";
        const updated = await store.update((data) => {
          const result = setAdminDelivery(data, true);
          status = result.status;
          return result.data;
        });
        if (updated == null) await say(COPY.notReady);
        else if (status === "paused") await say(COPY.adminStop);
        else await say(COPY.adminAlreadyPaused);
      } catch {
        await say(COPY.notReady);
      }
      return done();
    }
    if (!normalizeUsername(username)) return done();
    try {
      let status = "closed";
      const updated = await store.update((data) => {
        const result = unsubscribe(data, username);
        status = result.status;
        return result.data;
      });
      if (status === "stopped") menuDirty = true;
      if (updated == null || status === "closed") return done();
      await say(status === "stopped" ? COPY.stopped : COPY.already);
    } catch {
      return done();
    }
  }

  return done();
}

export function POST(request) {
  return handleWebhook(request);
}
