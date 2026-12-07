// Status buttons on an inquiry. Labels stay in the bot's existing
// Russian, with the icon Ed asked for. "missed" was the old
// "not booked" button and is kept only so old messages still work.

export const STATUS_LABEL = {
  booked: "🟢 Записан",
  progress: "🟡 В обработке",
  declined: "🔴 Отклонён",
};

const LEGACY_STATUS = {
  missed: "progress",
};

export function canonicalStatus(value) {
  const raw = String(value || "").trim();
  if (LEGACY_STATUS[raw]) return LEGACY_STATUS[raw];
  if (Object.prototype.hasOwnProperty.call(STATUS_LABEL, raw)) return raw;
  return "";
}

export function statusLabel(value) {
  const key = canonicalStatus(value);
  return key ? STATUS_LABEL[key] : "";
}
