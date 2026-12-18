const LANGUAGES = {
  de: "Deutsch",
  en: "English",
  uk: "Українська",
  ru: "Русский",
  pl: "Polski",
};

const CONTACT = {
  de: { flag: "🇩🇪", name: "Deutsch" },
  en: { flag: "🇬🇧", name: "English" },
  uk: { flag: "🇺🇦", name: "Українська" },
  ru: { flag: "🇷🇺", name: "Русский" },
};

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

function servicePlain(line) {
  const length =
    line.lengthLabel && !String(line.name || "").includes(line.lengthLabel)
      ? ` — ${line.lengthLabel}`
      : "";
  const price = line.open ? "ab (kein Preis in der Liste)" : line.priceText;
  const category = line.category ? `${line.category}: ` : "";
  return `✂️ ${category}${line.name}${length} — ${price}`;
}

function contactCodeOf(record) {
  if (CONTACT[record.contactLanguage]) return record.contactLanguage;
  if (record.language === "pl") return "de";
  if (CONTACT[record.language]) return record.language;
  return "de";
}

function languageLine(record) {
  const contactCode = contactCodeOf(record);
  const contact = contactLanguageLine(contactCode);
  if (contactCode === record.language) return contact;
  const site = LANGUAGES[record.language] || record.language || "—";
  return `${contact} · Seite: ${site}`;
}

function joinParts(parts) {
  return parts.filter(Boolean).join(" · ");
}

export function renderInquiry(record, receivedAt = new Date()) {
  const phoneShown = dialablePhone(record.phone) || record.phone;
  const phoneHref = dialablePhone(record.phone);
  const when = `${wishDay(record.date)}, ${record.time} Uhr`;
  const stamp = `${berlinStamp(receivedAt)} (Europe/Berlin)`;
  const clientLines = record.shownLines?.length
    ? record.shownLines
    : record.lines;
  const services = (clientLines || []).map(servicePlain);
  const estimate = record.shownEstimate || record.estimate || "—";
  const openNote = record.open
    ? "⚠️ Mindestens eine Leistung hat in der Preisliste noch keinen Preis."
    : "";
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
    record.name
      ? { text: record.name, html: `<b>${esc(record.name)}</b>` }
      : null,
    {
      text: languageLine(record),
      html: esc(languageLine(record)),
    },
    ...services.map((line) => ({ text: line, html: esc(line) })),
    {
      text: `📏 ${record.hairLengthLabel || "—"} · 💶 ${estimate}`,
      html: `📏 ${esc(record.hairLengthLabel || "—")} · 💶 ${esc(estimate)}`,
    },
    openNote ? { text: openNote, html: esc(openNote) } : null,
    contactText
      ? { text: contactText, html: contactHtml, htmlTel: contactHtmlTel }
      : null,
    visit ? { text: visit, html: esc(visit) } : null,
    {
      text: `🏷 ${(record.categories || []).join(", ") || "—"}`,
      html: `🏷 ${esc((record.categories || []).join(", ") || "—")}`,
    },
    {
      text: `📅 ${when} · Wunsch, keine verbindliche Buchung.`,
      html: `📅 ${esc(when)} · Wunsch, keine verbindliche Buchung.`,
    },
    status ? { text: status, html: esc(status) } : null,
    {
      text: `📥 ${stamp}`,
      html: `📥 ${esc(stamp)}`,
    },
  ].filter(Boolean);

  const text = rows.map((row) => row.text).join("\n");
  const html = rows.map((row) => row.html).join("\n");
  const htmlTel = rows.map((row) => row.htmlTel || row.html).join("\n");

  return { text, html, htmlTel };
}
