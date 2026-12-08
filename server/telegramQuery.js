// Pure helpers for Telegram Mini App launch data. Safe to import from the
// browser bundle: no Node APIs. The HMAC check lives in webappAuth.js.

function decodePart(value) {
  const text = String(value).replace(/\+/g, "%20");
  try {
    return decodeURIComponent(text);
  } catch {
    return String(value);
  }
}

export function parseQuery(raw) {
  let text = String(raw ?? "");
  if (text.startsWith("#")) text = text.slice(1);
  if (text.startsWith("?")) text = text.slice(1);
  const question = text.indexOf("?");
  if (question >= 0 && !text.slice(0, question).includes("=")) {
    text = text.slice(question + 1);
  }
  const pairs = [];
  if (!text) return pairs;
  for (const part of text.split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    const key = decodePart(eq < 0 ? part : part.slice(0, eq));
    const value = eq < 0 ? "" : decodePart(part.slice(eq + 1));
    if (key) pairs.push([key, value]);
  }
  return pairs;
}

function fieldValue(raw, key) {
  for (const [name, value] of parseQuery(raw)) {
    if (name === key) return value;
  }
  return "";
}

function unwrapInitData(value) {
  let text = String(value || "").trim();
  for (let i = 0; i < 2; i += 1) {
    if (text.includes("hash=") && text.includes("&")) return text;
    if (!/%[0-9a-fA-F]{2}/.test(text)) break;
    try {
      const next = decodeURIComponent(text.replace(/\+/g, "%20"));
      if (next === text) break;
      text = next;
    } catch {
      break;
    }
  }
  return text.includes("hash=") ? text : "";
}

export function initDataFromLocation(raw) {
  const named = unwrapInitData(fieldValue(raw, "tgWebAppData"));
  if (named) return named;
  const pairs = parseQuery(raw);
  const keys = new Set(pairs.map(([key]) => key));
  if (
    keys.has("hash") &&
    keys.has("auth_date") &&
    !keys.has("tgWebAppData") &&
    !keys.has("tgWebAppVersion")
  ) {
    return pairs
      .map(
        ([key, value]) =>
          `${encodeURIComponent(key)}=${encodeURIComponent(value)}`,
      )
      .join("&");
  }
  return "";
}

// HMAC data-check-string: every field except hash, sorted. The newer
// `signature` field stays in the string. Telegram's separate Ed25519 check
// excludes signature; this HMAC check does not.
// https://core.telegram.org/bots/webapps#validating-data-received-via-the-mini-app
export function dataCheckString(initData) {
  const map = new Map();
  for (const [key, value] of parseQuery(initData)) {
    if (key === "hash") continue;
    map.set(key, value);
  }
  return [...map.keys()]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
    .map((key) => `${key}=${map.get(key)}`)
    .join("\n");
}

export function readInitData(sources = {}) {
  const direct = String(sources.webAppInitData || "").trim();
  if (direct) return direct;
  for (const value of [sources.hash, sources.liveHash]) {
    const found = initDataFromLocation(value);
    if (found) return found;
  }
  for (const value of [sources.search, sources.liveSearch]) {
    const found = initDataFromLocation(value);
    if (found) return found;
  }
  return String(sources.storedInitData || "").trim();
}

const THEME_KEYS = [
  "bg_color",
  "secondary_bg_color",
  "text_color",
  "hint_color",
  "link_color",
  "button_color",
  "button_text_color",
  "header_bg_color",
  "accent_text_color",
  "section_bg_color",
  "subtitle_text_color",
  "destructive_text_color",
];

export function safeThemeColor(value) {
  const text = String(value || "").trim();
  return /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(text)
    ? text
    : "";
}

function themeObject(value) {
  let text = String(value || "").trim();
  if (!text) return {};
  for (let i = 0; i < 2; i += 1) {
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === "object") return parsed;
    } catch {
      /* try one more decode */
    }
    try {
      const next = decodeURIComponent(text.replace(/\+/g, "%20"));
      if (next === text) break;
      text = next;
    } catch {
      break;
    }
  }
  return {};
}

export function themeFromLocation(raw) {
  const parsed = themeObject(fieldValue(raw, "tgWebAppThemeParams"));
  const theme = {};
  for (const key of THEME_KEYS) {
    const color = safeThemeColor(parsed[key]);
    if (color) theme[key] = color;
  }
  return theme;
}

const LEGACY_VARS = {
  bg_color: "--tg-bg",
  text_color: "--tg-text",
  hint_color: "--tg-hint",
  button_color: "--tg-button",
  button_text_color: "--tg-button-text",
  secondary_bg_color: "--tg-secondary",
};

export function cssVarsForTheme(theme) {
  const vars = {};
  for (const [key, value] of Object.entries(theme || {})) {
    const color = safeThemeColor(value);
    if (!color) continue;
    vars[`--tg-theme-${key.split("_").join("-")}`] = color;
    if (LEGACY_VARS[key]) vars[LEGACY_VARS[key]] = color;
  }
  return vars;
}

export function readLaunchTheme(sources = {}) {
  const theme = {
    ...themeFromLocation(sources.hash),
    ...themeFromLocation(sources.liveHash),
    ...themeFromLocation(sources.search),
    ...themeFromLocation(sources.liveSearch),
  };
  for (const [key, value] of Object.entries(sources.themeParams || {})) {
    const color = safeThemeColor(value);
    if (color) theme[key] = color;
  }
  return theme;
}

function schemeFromBg(color) {
  const hex = safeThemeColor(color);
  if (!hex) return "";
  const full =
    hex.length === 4
      ? `#${hex[1]}${hex[1]}${hex[2]}${hex[2]}${hex[3]}${hex[3]}`
      : hex;
  const red = Number.parseInt(full.slice(1, 3), 16);
  const green = Number.parseInt(full.slice(3, 5), 16);
  const blue = Number.parseInt(full.slice(5, 7), 16);
  const luma = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255;
  return luma < 0.6 ? "dark" : "light";
}

export function browserLaunchSources() {
  const launch = globalThis.__tgLaunch || {};
  let stored = "";
  try {
    const raw = globalThis.sessionStorage?.getItem("__telegram__initParams");
    if (raw) stored = JSON.parse(raw)?.tgWebAppData || "";
  } catch {
    stored = "";
  }
  const webApp = globalThis.Telegram?.WebApp;
  return {
    webAppInitData: webApp?.initData || "",
    hash: launch.hash || "",
    search: launch.search || "",
    liveHash: globalThis.location?.hash || "",
    liveSearch: globalThis.location?.search || "",
    storedInitData: stored,
    themeParams: webApp?.themeParams || null,
    colorScheme: webApp?.colorScheme || "",
  };
}

export function readLaunchInitData(sources = browserLaunchSources()) {
  return readInitData(sources);
}

export function applyLaunchTheme(root, sources = browserLaunchSources()) {
  if (!root?.style) return;
  const theme = readLaunchTheme(sources);
  for (const [name, value] of Object.entries(cssVarsForTheme(theme))) {
    root.style.setProperty(name, value);
  }
  const scheme =
    sources.colorScheme === "dark" || sources.colorScheme === "light"
      ? sources.colorScheme
      : schemeFromBg(theme.bg_color);
  if (scheme) root.style.colorScheme = scheme;
}

export function waitForInitData(read, timeoutMs = 1600) {
  return new Promise((resolve) => {
    let settled = false;
    const finish = (value) => {
      if (settled) return;
      settled = true;
      resolve(String(value || ""));
    };
    const found = read() || "";
    if (found) {
      finish(found);
      return;
    }
    const started = Date.now();
    const timer = setInterval(() => {
      const next = read() || "";
      if (next || Date.now() - started >= timeoutMs) {
        clearInterval(timer);
        finish(next);
      }
    }, 50);
  });
}
