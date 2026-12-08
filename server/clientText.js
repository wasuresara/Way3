import { statusLabel } from "./statuses.js";

function berlinStamp(iso) {
  if (!iso) return "";
  const formatted = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
  return `${formatted} Uhr`;
}

function wishLabel(inquiry) {
  const [year, month, day] = String(inquiry.date || "").split("-");
  if (!year || !month || !day) return "";
  const time = inquiry.time ? `, ${inquiry.time} Uhr` : "";
  return `Wunsch: ${day}.${month}.${year}${time}`;
}

function serviceLine(line) {
  const length =
    line.lengthLabel && !String(line.name || "").includes(line.lengthLabel)
      ? ` — ${line.lengthLabel}`
      : "";
  const price = line.open ? "ab (kein Preis)" : line.priceText || "";
  const category = line.category ? `${line.category}: ` : "";
  return `• ${category}${line.name || "Leistung"}${length}${price ? ` — ${price}` : ""}`;
}

function inquiryBlock(inquiry, index) {
  const when = berlinStamp(inquiry.createdAt);
  if (inquiry.anonymised) {
    return `${index}. ${inquiry.id} — ${when} — Inhalt gelöscht`;
  }
  const label = statusLabel(inquiry.status);
  const lines = [
    `${index}. ${inquiry.id} — ${when}${label ? ` — ${label}` : ""}`,
  ];
  const services = inquiry.lines?.length ? inquiry.lines : inquiry.shownLines;
  for (const line of services || []) lines.push(serviceLine(line));
  if (inquiry.hairLengthLabel)
    lines.push(`Haarlänge: ${inquiry.hairLengthLabel}`);
  const wish = wishLabel(inquiry);
  if (wish) lines.push(wish);
  if (inquiry.estimate) lines.push(`Notiz: ${inquiry.estimate}`);
  return lines.join("\n");
}

export function clientList(clients) {
  const lines = ["Mehrere Kunden. Bitte genauer suchen:"];
  for (const client of clients.slice(0, 8)) {
    const contact = client.phone || client.email || client.id;
    lines.push(`• ${client.name || "Ohne Name"} — ${contact}`);
  }
  if (clients.length >= 8) {
    lines.push("Und vielleicht noch mehr. Bitte Telefon oder die Id.");
  }
  return lines.join("\n");
}

export function clientCard({ client, inquiries }) {
  const altNames = (client.aliases || [])
    .filter((alias) => alias.kind === "name" && alias.key !== client.nameKey)
    .map((alias) => alias.value);
  const lines = [
    client.name || "Ohne Name",
    altNames.length ? `Auch: ${altNames.join(", ")}` : null,
    client.phone ? `Telefon: ${client.phone}` : null,
    client.email ? `E-Mail: ${client.email}` : null,
    `Anfragen: ${inquiries.length}`,
    "",
  ];
  inquiries.forEach((inquiry, index) => {
    lines.push(inquiryBlock(inquiry, index + 1));
    lines.push("");
  });
  let text = lines
    .filter((line) => line !== null)
    .join("\n")
    .trim();
  if (text.length > 3500) {
    text = `${text.slice(0, 3400).trim()}\n…`;
  }
  return text;
}

export function deletionPrompt(client, inquiryCount) {
  return [
    `Kunde löschen: ${client.name || "Ohne Name"}`,
    client.phone ? `Telefon: ${client.phone}` : null,
    client.email ? `E-Mail: ${client.email}` : null,
    `Anfragen: ${inquiryCount}`,
    "",
    "Name, Telefon, E-Mail und der Inhalt der Anfragen werden gelöscht.",
    "Die Prüf-Kette behält den Hash und den Vermerk „gelöscht von …“.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function clearPrompt(inquiry) {
  return [
    `Anfrage ${inquiry.id} leeren?`,
    inquiry.name ? `Name: ${inquiry.name}` : null,
    "",
    "Der Inhalt dieser Anfrage wird gelöscht. Der Kunde bleibt.",
  ]
    .filter(Boolean)
    .join("\n");
}

export function statsText(period, report) {
  return [
    `Zahlen, ${period.label} (Europe/Berlin)`,
    "",
    `Kunden: ${report.clients}`,
    `Anfragen im Zeitraum: ${report.inquiries}`,
    `🟢 Записан: ${report.booked}`,
    `🟡 В обработке: ${report.progress}`,
    `🔴 Отклонён: ${report.declined}`,
    `Wiederkommende Kunden: ${report.repeat}`,
  ].join("\n");
}
