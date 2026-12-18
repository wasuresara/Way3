const USERNAME = /^[a-z0-9_]{5,32}$/;

export function emptyWhitelist() {
  return { version: 1, users: {}, adminPaused: false };
}

export function normalizeUsername(value) {
  const name = String(value ?? "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
  if (!USERNAME.test(name)) return "";
  return name;
}

export function parseWhitelist(text) {
  try {
    const parsed = JSON.parse(text);
    const source =
      parsed?.users && typeof parsed.users === "object" ? parsed.users : {};
    const users = {};
    for (const [key, value] of Object.entries(source)) {
      const name = normalizeUsername(key);
      if (!name || !value || typeof value !== "object") continue;
      const chatId = value.chatId ? String(value.chatId) : null;
      users[name] = {
        chatId,
        subscribed: Boolean(value.subscribed && chatId),
        canDelete: Boolean(value.canDelete),
      };
    }
    return { version: 1, users, adminPaused: Boolean(parsed?.adminPaused) };
  } catch {
    return emptyWhitelist();
  }
}

const COMMAND_NAMES =
  "start|stop|add|remove|list|message|info|history|verify|help|client|stats|grant|revoke|delete|clear|admin|purge";

export function parseCommand(text) {
  const match = new RegExp(
    `^/(${COMMAND_NAMES})(?:@[a-zA-Z0-9_]+)?(?:\\s+([\\s\\S]+))?$`,
    "i",
  ).exec(String(text ?? "").trim());
  if (!match) return null;
  return { name: match[1].toLowerCase(), arg: (match[2] || "").trim() };
}

export function addUser(data, rawName) {
  const name = normalizeUsername(rawName);
  if (!name) return { data, status: "invalid" };
  if (data.users[name]) return { data, status: "exists", name };
  return {
    status: "added",
    name,
    data: {
      ...data,
      users: {
        ...data.users,
        [name]: { chatId: null, subscribed: false, canDelete: false },
      },
    },
  };
}

export function removeUser(data, rawName) {
  const name = normalizeUsername(rawName);
  if (!name) return { data, status: "invalid" };
  if (!data.users[name]) return { data, status: "missing", name };
  const users = { ...data.users };
  delete users[name];
  return { status: "removed", name, data: { ...data, users } };
}

export function grantDelete(data, rawName) {
  const name = normalizeUsername(rawName);
  if (!name) return { data, status: "invalid" };
  const current = data.users[name];
  if (!current) return { data, status: "missing", name };
  if (current.canDelete) return { data, status: "exists", name };
  return {
    status: "granted",
    name,
    data: {
      ...data,
      users: {
        ...data.users,
        [name]: { ...current, canDelete: true },
      },
    },
  };
}

export function revokeDelete(data, rawName) {
  const name = normalizeUsername(rawName);
  if (!name) return { data, status: "invalid" };
  const current = data.users[name];
  if (!current) return { data, status: "missing", name };
  if (!current.canDelete) return { data, status: "absent", name };
  return {
    status: "revoked",
    name,
    data: {
      ...data,
      users: {
        ...data.users,
        [name]: { ...current, canDelete: false },
      },
    },
  };
}

export function subscribe(data, rawName, chatId) {
  const name = normalizeUsername(rawName);
  const current = name ? data.users[name] : null;
  if (!current) return { data, status: "closed" };
  return {
    status: "subscribed",
    name,
    data: {
      ...data,
      users: {
        ...data.users,
        [name]: { chatId: String(chatId), subscribed: true },
      },
    },
  };
}

export function unsubscribe(data, rawName) {
  const name = normalizeUsername(rawName);
  const current = name ? data.users[name] : null;
  if (!current) return { data, status: "closed" };
  if (!current.subscribed) return { data, status: "already", name };
  return {
    status: "stopped",
    name,
    data: {
      ...data,
      users: {
        ...data.users,
        [name]: { ...current, subscribed: false },
      },
    },
  };
}

export function setAdminDelivery(data, paused) {
  const next = Boolean(paused);
  if (Boolean(data?.adminPaused) === next) {
    return { data, status: next ? "already-paused" : "running" };
  }
  return {
    status: next ? "paused" : "resumed",
    data: { ...data, adminPaused: next },
  };
}

export function subscriberChatIds(data) {
  const ids = [];
  for (const user of Object.values(data?.users || {})) {
    if (!user?.subscribed || !user.chatId) continue;
    const id = String(user.chatId);
    if (!ids.includes(id)) ids.push(id);
  }
  return ids;
}

export function listText(data) {
  const admin = data?.adminPaused ? "Admin: pausiert" : "Admin: empfängt";
  const names = Object.keys(data?.users || {}).sort();
  if (!names.length) {
    return `${admin}\nDie Liste ist leer.\n/add @username schaltet jemanden frei.`;
  }
  const lines = names.map((name) => {
    const user = data.users[name];
    const state =
      user.subscribed && user.chatId ? "empfängt" : "wartet auf /start";
    const mark = user.canDelete ? " — +" : "";
    return `• @${name} — ${state}${mark}`;
  });
  return [admin, "Whitelist:", ...lines].join("\n");
}
