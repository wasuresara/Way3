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
  return `🗣 Язык клиента: ${item.flag} ${item.name}`;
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
  return `• ${category}${line.name}${length} — ${price}`;
}

export function renderInquiry(record, receivedAt = new Date()) {
  const phoneShown = dialablePhone(record.phone) || record.phone;
  const phoneHref = dialablePhone(record.phone);
  const language = LANGUAGES[record.language] || record.language;
  const contactCode = CONTACT[record.contactLanguage]
    ? record.contactLanguage
    : record.language === "pl"
      ? "de"
      : CONTACT[record.language]
        ? record.language
        : "de";
  const when = `${wishDay(record.date)}, ${record.time} Uhr`;
  const stamp = `${berlinStamp(receivedAt)} (Europe/Berlin)`;
  const clientLines = record.shownLines?.length
    ? record.shownLines
    : record.lines;
  const services = clientLines.map(servicePlain);
  const estimate = record.shownEstimate || record.estimate || "—";
  const openNote = record.open
    ? "Mindestens eine Leistung hat in der Preisliste noch keinen Preis."
    : "";
  const statusText = record.statusLabel
    ? [
        `Статус: ${record.statusLabel}`,
        `Изменил: ${record.statusActor || "—"}`,
        `Когда: ${record.statusWhen || "—"}`,
      ].join("\n")
    : null;

  const text = [
    "Neue Anfrage — theWAY Berlin",
    "",
    contactLanguageLine(contactCode),
    "",
    "Leistungen:",
    ...services,
    `Haarlänge: ${record.hairLengthLabel || "—"}`,
    `Schätzung: ${estimate}`,
    openNote || null,
    "",
    record.name ? `Name: ${record.name}` : null,
    record.phone ? `Telefon: ${phoneShown}` : null,
    record.email ? `E-Mail: ${record.email}` : null,
    record.visitNo > 1 ? `Bekannter Gast, Anfrage ${record.visitNo}` : null,
    `Sprache der Seite: ${language}`,
    `Kategorie: ${(record.categories || []).join(", ")}`,
    "",
    `Wunschtermin: ${when}`,
    "Wunsch, keine verbindliche Buchung.",
    "",
    statusText,
    `Eingang: ${stamp}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const html = [
    "<b>Neue Anfrage — theWAY Berlin</b>",
    "",
    `<b>${esc(contactLanguageLine(contactCode))}</b>`,
    "",
    "<b>Leistungen:</b>",
    services.map((line) => esc(line)).join("\n"),
    `<b>Haarlänge:</b> ${esc(record.hairLengthLabel || "—")}`,
    `<b>Schätzung:</b> ${esc(estimate)}`,
    openNote ? esc(openNote) : null,
    "",
    record.name ? `<b>Name:</b> ${esc(record.name)}` : null,
    record.phone ? `<b>Telefon:</b> ${esc(phoneShown)}` : null,
    record.email ? `<b>E-Mail:</b> ${esc(record.email)}` : null,
    record.visitNo > 1
      ? `Bekannter Gast, Anfrage ${Number(record.visitNo)}`
      : null,
    `<b>Sprache der Seite:</b> ${esc(language)}`,
    `<b>Kategorie:</b> ${esc((record.categories || []).join(", "))}`,
    "",
    `<b>Wunschtermin:</b> ${esc(when)}`,
    "<i>Wunsch, keine verbindliche Buchung.</i>",
    "",
    statusText
      ? statusText
          .split("\n")
          .map(
            (line) =>
              `<b>${esc(line.split(": ")[0])}:</b> ${esc(line.split(": ").slice(1).join(": "))}`,
          )
          .join("\n")
      : null,
    `<b>Eingang:</b> ${esc(stamp)}`,
  ]
    .filter((line) => line !== null)
    .join("\n");

  const htmlTel =
    phoneHref && record.phone
      ? html.replace(
          `<b>Telefon:</b> ${esc(phoneShown)}`,
          `<b>Telefon:</b> <a href="tel:${phoneHref}">${esc(phoneShown)}</a>`,
        )
      : html;

  return { text, html, htmlTel };
}
