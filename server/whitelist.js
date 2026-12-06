const USERNAME = /^[a-z0-9_]{5,32}$/;

export function emptyWhitelist() {
  return { version: 1, users: {} };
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
      };
    }
    return { version: 1, users };
  } catch {
    return emptyWhitelist();
  }
}

export function parseCommand(text) {
  const match =
    /^\/(start|stop|add|remove|list|history|verify)(?:@[a-zA-Z0-9_]+)?(?:\s+(\S+))?/i.exec(
      String(text ?? "").trim(),
    );
  if (!match) return null;
  return { name: match[1].toLowerCase(), arg: match[2] || "" };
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
        [name]: { chatId: null, subscribed: false },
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
  const names = Object.keys(data.users).sort();
  if (!names.length) {
    return "Die Liste ist leer.\n/add @username schaltet jemanden frei.";
  }
  const lines = names.map((name) => {
    const user = data.users[name];
    const state =
      user.subscribed && user.chatId ? "empfängt" : "wartet auf /start";
    return `• @${name} — ${state}`;
  });
  return ["Whitelist:", ...lines].join("\n");
}
