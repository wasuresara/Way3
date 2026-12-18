import { t } from "../src/i18n.js";
import {
  HAIR_LENGTHS,
  formatMoney,
  offerings,
  present,
} from "../src/components/Inquiry/inquiryCatalog.js";

const CONTACT = {
  de: { flag: "🇩🇪", name: "Deutsch" },
  en: { flag: "🇬🇧", name: "English" },
  uk: { flag: "🇺🇦", name: "Українська" },
  ru: { flag: "🇷🇺", name: "Русский" },
};

const SHORT_LENGTH = {
  short: "короткие",
  medium: "средние",
  long: "длинные",
  extra: "очень длинные",
};

const CATALOG_LANGS = ["de", "en", "uk", "ru", "pl"];

export function contactLanguageLine(code) {
  const item = CONTACT[code] || CONTACT.de;
  return `${item.flag} ${item.name}`;
}

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function dialablePhone(phone) {
  const compact = String(phone ?? "")
    .trim()
    .replace(/[\s()./-]/g, "");
  const withPlus = compact.startsWith("00") ? `+${compact.slice(2)}` : compact;
  if (/^\+\d{6,20}$/.test(withPlus) || /^\d{6,20}$/.test(withPlus)) {
    return withPlus;
  }
  return "";
}

function berlinStamp(date) {
  const formatted = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(date);
  return `${formatted} Uhr`;
}

function wishDay(isoDate) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const noon = new Date(Date.UTC(year, month - 1, day, 10, 0, 0));
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(noon);
}

function contactCodeOf(record) {
  if (CONTACT[record.contactLanguage]) return record.contactLanguage;
  if (record.language === "pl") return "de";
  if (CONTACT[record.language]) return record.language;
  return "de";
}

function joinParts(parts) {
  return parts.filter(Boolean).join(" · ");
}

function lengthChoices(offering) {
  if (Array.isArray(offering.lengths) && offering.lengths.length) {
    return offering.lengths;
  }
  if (offering.variants) return Object.keys(offering.variants);
  return [""];
}

let byName = null;

function catalogByName() {
  if (byName) return byName;
  byName = new Map();
  for (const offering of offerings) {
    for (const lengthId of lengthChoices(offering)) {
      for (const lang of CATALOG_LANGS) {
        const line = present(offering.id, lengthId, lang);
        if (!line?.available || line.pending || !line.name) continue;
        const key = line.name.trim().toLowerCase();
        const hit = { id: offering.id, lengthId };
        if (!byName.has(key)) byName.set(key, hit);
        const category = String(line.category || "")
          .trim()
          .toLowerCase();
        if (category) byName.set(`${category}|${key}`, hit);
      }
    }
  }
  return byName;
}

const lengthNameKeys = new Set(
  HAIR_LENGTHS.flatMap((item) =>
    Object.values(item.label).map((text) => text.trim().toLowerCase()),
  ),
);

function lengthFromLabel(label) {
  const key = String(label || "")
    .trim()
    .toLowerCase();
  if (!key) return "";
  for (const item of HAIR_LENGTHS) {
    for (const text of Object.values(item.label)) {
      if (text.trim().toLowerCase() === key) return item.id;
    }
  }
  return "";
}

function offeringById(id) {
  return offerings.find((item) => item.id === id) || null;
}

function isPureLength(offering) {
  if (!offering || offering.kind !== "length") return false;
  const lengthId = offering.lengths?.[0] || "";
  const de = present(offering.id, lengthId, "de");
  return Boolean(de?.name && lengthNameKeys.has(de.name.trim().toLowerCase()));
}

function mentionsLength(name, lengthId) {
  const text = String(name || "").toLowerCase();
  if (lengthId === "extra") return text.includes("очень длинн");
  if (lengthId === "long") {
    return text.includes("длинн") && !text.includes("очень длинн");
  }
  if (lengthId === "medium") return text.includes("средн");
  if (lengthId === "short") return text.includes("коротк");
  return false;
}

function resolveRussian(line, record) {
  const nameKey = String(line?.name || "")
    .trim()
    .toLowerCase();
  const categoryKey = String(line?.category || "")
    .trim()
    .toLowerCase();
  const found = nameKey
    ? catalogByName().get(
        categoryKey ? `${categoryKey}|${nameKey}` : nameKey,
      ) || catalogByName().get(nameKey)
    : null;
  const id = line?.id || found?.id || "";
  const lengthId =
    line?.lengthId ||
    record.hairLength ||
    lengthFromLabel(record.hairLengthLabel) ||
    lengthFromLabel(line?.lengthLabel) ||
    found?.lengthId ||
    "";
  if (!id) return null;
  const ru = present(id, lengthId, "ru");
  if (!ru?.available || ru.pending) return null;
  return { ...ru, lengthId, offering: offeringById(id) };
}

function serviceText(ru) {
  const offering = ru.offering;
  const short =
    ru.requiresLength && ru.lengthId ? SHORT_LENGTH[ru.lengthId] : "";
  let name = ru.name;
  if (offering?.label) name = t("ru", offering.label);
  else if (isPureLength(offering)) name = ru.category;
  if (short && !mentionsLength(name, ru.lengthId)) name = `${name} · ${short}`;
  return `✂️ ${name} — ${ru.priceText || "—"}`;
}

function fallbackService(line) {
  const name = line?.name || "—";
  const price = line?.priceText || "—";
  return `✂️ ${name} — ${price}`;
}

function totalText(resolved) {
  let cents = 0;
  let priced = 0;
  let from = false;
  let open = 0;
  for (const line of resolved) {
    if (line.cents == null || line.open) {
      open += 1;
      continue;
    }
    cents += line.cents;
    priced += 1;
    if (line.from) from = true;
  }
  if (!priced && open) return "💶 итого от · цену уточним";
  if (!priced) return "";
  const label = formatMoney(cents, "ru", from || open ? "from" : "about");
  return `💶 итого ${label}`;
}

export function renderInquiry(record, receivedAt = new Date()) {
  const phoneShown = dialablePhone(record.phone) || record.phone;
  const phoneHref = dialablePhone(record.phone);
  const when = `${wishDay(record.date)}, ${record.time} Uhr`;
  const stamp = `${berlinStamp(receivedAt)} (Europe/Berlin)`;
  const clientLines = record.shownLines?.length
    ? record.shownLines
    : record.lines || [];
  const resolved = [];
  const services = clientLines.map((line) => {
    const ru = resolveRussian(line, record);
    if (!ru) return fallbackService(line);
    resolved.push(ru);
    return serviceText(ru);
  });
  const total = totalText(resolved);
  const visit =
    record.visitNo > 1
      ? `🔁 Bekannter Gast, Anfrage ${Number(record.visitNo)}`
      : "";
  const status = record.statusLabel
    ? joinParts([
        record.statusLabel,
        record.statusActor || "—",
        record.statusWhen || "—",
      ])
    : "";
  const flag = (CONTACT[contactCodeOf(record)] || CONTACT.de).flag;
  const name = record.name || "";

  const contactText = joinParts([
    record.phone ? `📞 ${phoneShown}` : "",
    record.email ? `✉️ ${record.email}` : "",
  ]);
  const contactHtml = joinParts([
    record.phone ? `📞 ${esc(phoneShown)}` : "",
    record.email ? `✉️ ${esc(record.email)}` : "",
  ]);
  const contactHtmlTel = joinParts([
    record.phone
      ? phoneHref
        ? `📞 <a href="tel:${phoneHref}">${esc(phoneShown)}</a>`
        : `📞 ${esc(phoneShown)}`
      : "",
    record.email ? `✉️ ${esc(record.email)}` : "",
  ]);

  const rows = [
    name
      ? { text: `${flag} ${name}`, html: `${flag} <b>${esc(name)}</b>` }
      : { text: flag, html: flag },
    ...services.map((line) => ({ text: line, html: esc(line) })),
    total ? { text: total, html: esc(total) } : null,
    contactText
      ? { text: contactText, html: contactHtml, htmlTel: contactHtmlTel }
      : null,
    visit ? { text: visit, html: esc(visit) } : null,
    { text: `📅 ${when}`, html: `📅 ${esc(when)}` },
    status ? { text: status, html: esc(status) } : null,
    { text: `📥 ${stamp}`, html: `📥 ${esc(stamp)}` },
  ].filter(Boolean);

  const text = rows.map((row) => row.text).join("\n");
  const html = rows.map((row) => row.html).join("\n");
  const htmlTel = rows.map((row) => row.htmlTel || row.html).join("\n");

  return { text, html, htmlTel };
}
