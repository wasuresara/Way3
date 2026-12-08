import { statusLabel } from "./statuses.js";

function berlin(iso) {
  return new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
}

function describe(event) {
  if (event.redacted) return "содержимое удалено";
  if (event.type === "erased") return "удалено";
  if (event.type === "status") {
    const label = statusLabel(event.payload?.status);
    return `статус: ${label || event.payload?.status || "—"}`;
  }
  if (event.type === "contact") return `контакт: ${event.payload?.kind || "—"}`;
  if (event.type === "anonymised") return "анонимизировано";
  if (event.type === "created") return "создана";
  if (event.type === "merged") {
    return `объединение с ${event.payload?.fromClientId || "—"}`;
  }
  if (event.type === "split") {
    return `выделено в ${event.payload?.intoClientId || "—"}`;
  }
  return event.type;
}

export function historyEntries(events) {
  return (events || []).map((event, index) => ({
    n: index + 1,
    seq: event.seq,
    at: event.at,
    actor: event.actor,
    type: event.type,
    label: describe(event),
  }));
}

export function historyText(inquiryId, events) {
  if (!events?.length) return `История ${inquiryId}\nПока пусто.`;
  const lines = [`История ${inquiryId}`];
  for (const entry of historyEntries(events)) {
    lines.push(
      `${entry.n}. ${berlin(entry.at)} — ${entry.label} — ${entry.actor}`,
    );
  }
  return lines.join("\n");
}

export function historyUsageText() {
  return "Так: /history или /history <id>";
}

export function recentInquiriesText(rows) {
  if (!rows?.length) return "Заявок пока нет.";
  return "Последние заявки. Нажмите id, чтобы открыть историю.";
}

export function recentInquiriesKeyboard(rows) {
  return {
    inline_keyboard: (rows || []).slice(0, 8).map((row) => [
      {
        text: `${row.id} · ${String(row.name || "без имени").slice(0, 28)}`,
        callback_data: `hi:${row.id}`,
      },
    ]),
  };
}
