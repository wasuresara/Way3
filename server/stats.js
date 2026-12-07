import { canonicalStatus } from "./statuses.js";

function berlinParts(date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Berlin",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type) => parts.find((part) => part.type === type)?.value;
  return {
    year: Number(get("year")),
    month: Number(get("month")),
    day: Number(get("day")),
    hour: Number(get("hour")),
    weekday: get("weekday"),
  };
}

export function berlinMidnight(year, month, day) {
  const utc = Date.UTC(year, month - 1, day, 0, 0, 0);
  for (const offset of [1, 2]) {
    const instant = new Date(utc - offset * 3600 * 1000);
    const parts = berlinParts(instant);
    if (
      parts.year === year &&
      parts.month === month &&
      parts.day === day &&
      parts.hour === 0
    ) {
      return instant;
    }
  }
  return new Date(utc - 3600 * 1000);
}

function addMonths(year, month, delta) {
  const index = year * 12 + (month - 1) + delta;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function dayLabel(date) {
  return new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

const WEEKDAY_OFFSET = {
  Mon: 0,
  Tue: 1,
  Wed: 2,
  Thu: 3,
  Fri: 4,
  Sat: 5,
  Sun: 6,
};

export function parsePeriod(arg, now = new Date()) {
  const key = String(arg || "")
    .trim()
    .toLowerCase();
  const rolling = /^(\d{1,3})d$/.exec(key);
  const parts = berlinParts(now);
  if (!key || key === "monat" || key === "month") {
    const from = berlinMidnight(parts.year, parts.month, 1);
    const next = addMonths(parts.year, parts.month, 1);
    const to = berlinMidnight(next.year, next.month, 1);
    return {
      from,
      to,
      label: `dieser Monat (${dayLabel(from)}–${dayLabel(now)})`,
    };
  }
  if (key === "heute" || key === "today") {
    const from = berlinMidnight(parts.year, parts.month, parts.day);
    return { from, to: null, label: `heute (${dayLabel(now)})` };
  }
  if (key === "woche" || key === "week") {
    const fromToday = berlinMidnight(parts.year, parts.month, parts.day);
    const back = WEEKDAY_OFFSET[parts.weekday] ?? 0;
    const from = new Date(fromToday.getTime() - back * 86400000);
    return { from, to: null, label: `diese Woche (ab ${dayLabel(from)})` };
  }
  if (key === "jahr" || key === "year") {
    const from = berlinMidnight(parts.year, 1, 1);
    return { from, to: null, label: `dieses Jahr (${parts.year})` };
  }
  if (key === "alles" || key === "all") {
    return { from: null, to: null, label: "alles" };
  }
  if (rolling) {
    const days = Number(rolling[1]);
    if (days < 1 || days > 366) return null;
    return {
      from: new Date(now.getTime() - days * 86400000),
      to: null,
      label: `${days} Tage`,
    };
  }
  return null;
}

function inWindow(iso, from, to) {
  const time = new Date(iso).getTime();
  if (Number.isNaN(time)) return false;
  if (from != null && time < from) return false;
  if (to != null && time >= to) return false;
  return true;
}

export function summarise({ clientCount, inquiries, from, to }) {
  const rows = inquiries || [];
  const ranged = rows.filter((row) => inWindow(row.createdAt, from, to));
  const countStatus = (status) =>
    ranged.filter(
      (row) => !row.anonymised && canonicalStatus(row.status) === status,
    ).length;
  const byClient = new Map();
  for (const row of rows) {
    if (!row.clientId || row.clientDeleted) continue;
    const entry = byClient.get(row.clientId) || { n: 0, inRange: false };
    entry.n += 1;
    if (inWindow(row.createdAt, from, to)) entry.inRange = true;
    byClient.set(row.clientId, entry);
  }
  let repeat = 0;
  for (const entry of byClient.values()) {
    if (entry.n >= 2 && (from == null || entry.inRange)) repeat += 1;
  }
  return {
    clients: clientCount,
    inquiries: ranged.length,
    booked: countStatus("booked"),
    progress: countStatus("progress"),
    declined: countStatus("declined"),
    repeat,
  };
}
