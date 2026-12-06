import { STATUS_LABEL } from "./keyboard.js";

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
  if (event.type === "status") {
    return `статус: ${STATUS_LABEL[event.payload?.status] || event.payload?.status || "—"}`;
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
