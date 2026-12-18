// Telegram's command menu (setMyCommands).
//
// The webhook (api/telegram-webhook.js) is already protected by
// TELEGRAM_WEBHOOK_SECRET. A cold process registers the menu after it
// has answered the update, and skips Telegram when the stored whitelist
// snapshot is unchanged. /add, /remove, /grant, /revoke, /start and /stop
// change the snapshot, so that request registers again. setMyCommands
// replaces one scope's list, so repeating it is safe.
// No extra file under /api.

const HELP_GROUPS = [
  {
    id: "clients",
    title: "Kundenarbeit",
    note: "Knöpfe an der Anfrage: 🟢 Записан (Termin steht), 🟡 В обработке (in Arbeit), 🔴 Отклонён (abgesagt).",
  },
  { id: "stats", title: "Statistik" },
  { id: "team", title: "Team und Whitelist" },
  { id: "plus", title: "Löschrecht (+)" },
  { id: "dev", title: "Entwickler" },
];

export const COMMANDS = [
  {
    name: "help",
    group: "intro",
    audience: "public",
    menu: "Alle Befehle anzeigen",
    summary: "Diese Liste.",
  },
  {
    name: "admin",
    group: "clients",
    audience: "team",
    menu: "Таблица клиентов",
    summary: "Открывает таблицу клиентов. Кнопка 📒 Клиенты под /help.",
  },
  {
    name: "client",
    group: "clients",
    audience: "team",
    usage: "<Telefon oder Name>",
    menu: "Kunde und Anfragen suchen",
    summary:
      "Zeigt den Kunden und alle Anfragen: Leistungen, Wunsch, Notiz, Status, Datum.",
  },
  {
    name: "delete",
    group: "clients",
    audience: "plus",
    usage: "<Telefon oder Name>",
    menu: "Kunde vollständig löschen",
    summary:
      "Löscht den Kunden und die personenbezogenen Daten. Es kommt eine Bestätigung.",
  },
  {
    name: "clear",
    group: "clients",
    audience: "plus",
    usage: "<id>",
    menu: "Eine Anfrage anonymisieren",
    summary:
      "Löscht den Inhalt einer Anfrage. Der Kunde bleibt. Es kommt eine Bestätigung.",
  },
  {
    name: "stats",
    group: "stats",
    audience: "team",
    usage: "[Zeitraum]",
    menu: "Zahlen: Kunden und Anfragen",
    summary:
      "Kunden, Anfragen im Zeitraum, gebucht, abgelehnt, in Arbeit, wiederkommende Kunden. Ohne Angabe: dieser Monat. Auch: heute, woche, jahr, alles, 30d.",
  },
  {
    name: "add",
    group: "team",
    audience: "plus",
    usage: "@username",
    menu: "Person freischalten",
    summary: "Schaltet jemanden frei. Die Person schickt danach /start.",
  },
  {
    name: "remove",
    group: "team",
    audience: "admin",
    usage: "@username",
    menu: "Person von der Liste nehmen",
    summary: "Nimmt die Person von der Whitelist.",
  },
  {
    name: "list",
    group: "team",
    audience: "admin",
    menu: "Whitelist anzeigen",
    summary: "Zeigt die Whitelist. + bedeutet Löschrecht.",
  },
  {
    name: "message",
    group: "team",
    audience: "admin",
    usage: "<Text>",
    menu: "Nachricht: Message",
    summary: "Schickt „Message: …“ an alle, die gerade Anfragen empfangen.",
  },
  {
    name: "info",
    group: "team",
    audience: "admin",
    usage: "<Text>",
    menu: "Nachricht: Info",
    summary: "Schickt „Info: …“ an alle, die gerade Anfragen empfangen.",
  },
  {
    name: "start",
    group: "team",
    audience: "public",
    menu: "Anfragen empfangen",
    summary: "Diesen Chat für Anfragen einschalten.",
  },
  {
    name: "stop",
    group: "team",
    audience: "team",
    menu: "Anfragen pausieren",
    summary: "Keine Anfragen mehr an diesen Chat, bis /start.",
  },
  {
    name: "grant",
    group: "plus",
    audience: "admin",
    usage: "@username",
    menu: "Löschrecht + geben",
    summary:
      "Gibt das Löschrecht +. Die Person muss schon auf der Liste stehen.",
  },
  {
    name: "revoke",
    group: "plus",
    audience: "admin",
    usage: "@username",
    menu: "Löschrecht + entziehen",
    summary: "Nimmt das Löschrecht weg. Die Person bleibt auf der Liste.",
  },
  {
    name: "history",
    group: "dev",
    audience: "team",
    usage: "<id>",
    menu: "Verlauf einer Anfrage",
    summary:
      "Wer den Status geändert hat und wann. Die Id hat acht Zeichen und steht in der Anfrage.",
  },
  {
    name: "verify",
    group: "dev",
    audience: "admin",
    menu: "Hash-Kette prüfen",
    summary:
      "Prüft die Hash-Kette. Nach einer Löschung bleibt der Hash, der Text ist weg.",
  },
  {
    name: "purge",
    group: "dev",
    audience: "admin",
    menu: "Очистить базу клиентов",
    summary:
      "Удаляет всех клиентов, заявки и журнал. Белый список и права + остаются. Нужно подтверждение.",
    access: "Только администратор.",
  },
];

const PUBLIC_HELP = [
  "theWAY Berlin",
  "",
  "/start — Anfragen empfangen, wenn du freigeschaltet bist.",
  "/help — diese Hilfe.",
  "",
  "Die übrigen Befehle sind für das Team.",
].join("\n");

function accessNote(command) {
  if (command.access) return ` ${command.access}`;
  if (command.audience === "admin") return " Nur der Admin-Chat.";
  if (command.audience === "plus") return " Nur mit +.";
  return "";
}

function commandLine(command) {
  const usage = command.usage ? ` ${command.usage}` : "";
  return `/${command.name}${usage} — ${command.summary}${accessNote(command)}`;
}

export function helpText({ role } = {}) {
  if (role !== "admin" && role !== "staff") return PUBLIC_HELP;
  const intro = COMMANDS.find((command) => command.name === "help");
  const lines = ["theWAY Berlin", "", commandLine(intro)];
  for (const group of HELP_GROUPS) {
    lines.push("", group.title);
    if (group.note) lines.push(group.note);
    for (const command of COMMANDS) {
      if (command.group === group.id) lines.push(commandLine(command));
    }
  }
  return lines.join("\n");
}

export function unknownCommandText() {
  return "Не знаю такую команду. /help покажет список.";
}

export const ADMIN_APP_URL = "https://www.theway.berlin/admin";

export function canonicalAdminUrl(value) {
  const raw = String(value || "").trim();
  if (!raw) return ADMIN_APP_URL;
  let url;
  try {
    url = new URL(raw);
  } catch {
    return ADMIN_APP_URL;
  }
  if (url.protocol !== "https:") return ADMIN_APP_URL;
  const host = url.hostname.toLowerCase();
  if (host === "theway.berlin" || host === "www.theway.berlin") {
    return ADMIN_APP_URL;
  }
  const path = url.pathname.replace(/\/+$/, "") || "/admin";
  return `https://${url.host}${path}`;
}

export function adminAppUrl(env) {
  const raw = String(env?.ADMIN_WEBAPP_URL || ADMIN_APP_URL).trim();
  return canonicalAdminUrl(raw);
}

export function clientsKeyboard(url) {
  if (!url) return undefined;
  const target = canonicalAdminUrl(url);
  return {
    inline_keyboard: [[{ text: "📒 Клиенты", web_app: { url: target } }]],
  };
}

function menuVisible(command, role, canDelete) {
  if (role === "admin") return true;
  if (command.audience === "public") return true;
  if (role !== "staff") return false;
  if (command.audience === "team") return true;
  if (command.audience === "plus") return Boolean(canDelete);
  return false;
}

export function menuCommands({ role, canDelete } = {}) {
  const rank = (name) => (name === "start" ? 0 : name === "help" ? 1 : 2);
  return COMMANDS.filter((command) => menuVisible(command, role, canDelete))
    .map((command) => ({
      command: command.name,
      description: command.menu,
    }))
    .sort((a, b) => rank(a.command) - rank(b.command));
}

function chatScope(chatId) {
  const text = String(chatId);
  const asNumber = Number(text);
  const id = Number.isSafeInteger(asNumber) ? asNumber : text;
  return { type: "chat", chat_id: id };
}

function chatIdValue(chatId) {
  const text = String(chatId);
  const asNumber = Number(text);
  return Number.isSafeInteger(asNumber) ? asNumber : text;
}

async function setMenuButton(fetchImpl, token, chatId, url) {
  const menu_button = url
    ? { type: "web_app", text: "Клиенты", web_app: { url } }
    : { type: "default" };
  const body = { menu_button };
  if (chatId) body.chat_id = chatIdValue(chatId);
  await telegram(fetchImpl, token, "setChatMenuButton", body);
}

async function telegram(fetchImpl, token, method, body) {
  const response = await fetchImpl(
    `https://api.telegram.org/bot${token}/${method}`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) throw new Error("telegram_commands");
  const data = await response.json().catch(() => null);
  if (data && data.ok === false) throw new Error("telegram_commands");
}

export async function syncBotCommands({
  fetchImpl,
  token,
  adminChatId,
  users,
  adminUrl = ADMIN_APP_URL,
}) {
  if (!token || !fetchImpl) return;
  const url = canonicalAdminUrl(adminUrl);
  await telegram(fetchImpl, token, "setMyCommands", {
    commands: menuCommands({ role: "public" }),
    scope: { type: "default" },
  });
  await telegram(fetchImpl, token, "setChatMenuButton", {
    menu_button: { type: "commands" },
  });
  const seen = new Set();
  if (adminChatId) {
    seen.add(String(adminChatId));
    await telegram(fetchImpl, token, "setMyCommands", {
      commands: menuCommands({ role: "admin" }),
      scope: chatScope(adminChatId),
    });
    await setMenuButton(fetchImpl, token, adminChatId, url);
  }
  for (const user of Object.values(users || {})) {
    if (!user?.chatId) continue;
    const chatId = String(user.chatId);
    if (seen.has(chatId)) continue;
    seen.add(chatId);
    if (!user.subscribed) {
      await telegram(fetchImpl, token, "deleteMyCommands", {
        scope: chatScope(chatId),
      });
      await setMenuButton(fetchImpl, token, chatId, "");
      continue;
    }
    await telegram(fetchImpl, token, "setMyCommands", {
      commands: menuCommands({ role: "staff", canDelete: user.canDelete }),
      scope: chatScope(chatId),
    });
    await setMenuButton(fetchImpl, token, chatId, url);
  }
}

export async function clearChatCommands({ fetchImpl, token, chatId }) {
  if (!token || !chatId || !fetchImpl) return;
  await telegram(fetchImpl, token, "deleteMyCommands", {
    scope: chatScope(chatId),
  });
  await setMenuButton(fetchImpl, token, chatId, "");
}

let cacheKey = "";
let inflight = null;
let inflightKey = "";

export function invalidateBotCommands() {
  cacheKey = "";
}

export function menuCacheWarm() {
  return cacheKey !== "";
}

export function commandSnapshot(adminChatId, users, adminUrl = ADMIN_APP_URL) {
  const staff = Object.values(users || {})
    .map((user) => ({
      chatId: user?.chatId ? String(user.chatId) : "",
      subscribed: Boolean(user?.subscribed),
      canDelete: Boolean(user?.canDelete),
    }))
    .sort((a, b) => a.chatId.localeCompare(b.chatId));
  return JSON.stringify({
    v: 4,
    adminUrl: canonicalAdminUrl(adminUrl),
    adminChatId: String(adminChatId || ""),
    staff,
  });
}

export async function ensureBotCommands(opts) {
  const adminUrl = canonicalAdminUrl(opts.adminUrl || ADMIN_APP_URL);
  const key = commandSnapshot(opts.adminChatId, opts.users, adminUrl);
  if (key === cacheKey) return;
  if (opts.storedKey && opts.storedKey === key) {
    cacheKey = key;
    return;
  }
  if (inflight && inflightKey === key) {
    await inflight;
    return;
  }
  inflightKey = key;
  inflight = (async () => {
    await syncBotCommands({ ...opts, adminUrl });
    cacheKey = key;
    if (typeof opts.remember === "function") await opts.remember(key);
  })().finally(() => {
    inflight = null;
    inflightKey = "";
  });
  await inflight;
}

export async function syncMenuFromStore({ fetchImpl, env, store }) {
  const token = String(env?.TELEGRAM_BOT_TOKEN || "").trim();
  if (!token || !store?.read) return;
  let users = null;
  let storedKey = "";
  if (typeof store.readMenuState === "function") {
    const state = await store.readMenuState();
    users = state?.users;
    storedKey = String(state?.menuSnapshot || "");
  } else {
    const data = await store.read();
    users = data?.users;
    if (typeof store.meta === "function") {
      try {
        storedKey = String((await store.meta("menu_snapshot")) || "");
      } catch {
        storedKey = "";
      }
    }
  }
  if (!users) return;
  await ensureBotCommands({
    fetchImpl,
    token,
    adminChatId: String(env.TELEGRAM_CHAT_ID || "").trim(),
    users,
    adminUrl: adminAppUrl(env),
    storedKey,
    remember: async (key) => {
      if (typeof store.setMeta !== "function") return;
      try {
        await store.setMeta("menu_snapshot", key);
      } catch {
        // The menu is already registered. A later cold start can try again.
      }
    },
  });
}
