import { statusLabel } from "./statuses.js";

function berlin(iso) {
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

function describe(event) {
  if (event.redacted) return "Inhalt gelöscht";
  if (event.type === "erased") return "gelöscht";
  if (event.type === "status") {
    const label = statusLabel(event.payload?.status);
    return `статус: ${label || event.payload?.status || "—"}`;
  }
  if (event.type === "contact") return `контакт: ${event.payload?.kind || "—"}`;
  if (event.type === "anonymised") return "анонимизировано";
  if (event.type === "created") return "создана";
  return event.type;
}

export function historyText(inquiryId, events) {
  if (!events?.length) return `История ${inquiryId}\nПока пусто.`;
  const lines = [`История ${inquiryId}`];
  for (const event of events) {
    lines.push(
      `${event.seq}. ${berlin(event.at)} — ${describe(event)} — ${event.actor}`,
    );
  }
  return lines.join("\n");
}
