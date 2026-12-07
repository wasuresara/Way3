import { sealEvent } from "./chain.js";

function esc(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function berlinStamp(iso) {
  const formatted = new Intl.DateTimeFormat("de-DE", {
    timeZone: "Europe/Berlin",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));
  return `${formatted} Uhr (Europe/Berlin)`;
}

export function mayErase({ isAdmin, canDelete }) {
  return Boolean(isAdmin || canDelete);
}

export function decideDeletion({ allowed, pending, action }) {
  if (!allowed) return { ok: false, reason: "forbidden" };
  if (action === "cancel") return { ok: false, reason: "cancelled" };
  if (!pending) return { ok: false, reason: "expired" };
  if (action !== "confirm") return { ok: false, reason: "cancelled" };
  return { ok: true, kind: pending.kind, targetId: pending.targetId };
}

export function confirmKeyboard(token, kind) {
  const yes = kind === "clear" ? "Leeren bestätigen" : "Löschen bestätigen";
  return {
    inline_keyboard: [
      [
        { text: yes, callback_data: `dy:${token}` },
        { text: "Abbrechen", callback_data: `dn:${token}` },
      ],
    ],
  };
}

export function erasedNotice(actor, at) {
  const who = String(actor || "—");
  const stamp = berlinStamp(at);
  const text = [
    "Anfrage gelöscht — theWAY Berlin",
    "Personenbezogene Daten gelöscht.",
    `Gelöscht von ${who}`,
    stamp,
  ].join("\n");
  const html = [
    "<b>Anfrage gelöscht — theWAY Berlin</b>",
    "Personenbezogene Daten gelöscht.",
    `<b>Gelöscht von:</b> ${esc(who)}`,
    esc(stamp),
  ].join("\n");
  return { text, html };
}

function blankInquiry(inquiry, at) {
  return {
    ...inquiry,
    name: "",
    phone: "",
    email: "",
    categories: [],
    lines: [],
    shownLines: [],
    hairLengthLabel: "",
    date: "",
    time: "",
    estimate: "",
    shownEstimate: "",
    status: "",
    statusActor: "",
    statusAt: "",
    anonymised: true,
    anonymisedAt: at,
  };
}

function redactEvent(event) {
  if (event.redacted || event.type === "erased") return event;
  return {
    ...event,
    payload: { erased: true },
    redacted: true,
  };
}

// Wipes personal fields and appends one "erased" event per inquiry.
// Old event hashes stay, so the chain still links. The readable payload
// of those old events becomes { erased: true }.
export function eraseRecords(state, { scope, clientId, inquiryId, actor, at }) {
  const targetIds =
    scope === "client"
      ? state.inquiries
          .filter((inquiry) => inquiry.clientId === clientId)
          .map((inquiry) => inquiry.id)
      : [inquiryId];
  const idSet = new Set(targetIds.filter(Boolean));
  const inquiries = state.inquiries.map((inquiry) =>
    idSet.has(inquiry.id) ? blankInquiry(inquiry, at) : inquiry,
  );
  const events = state.events.map((event) =>
    idSet.has(event.inquiryId) ? redactEvent(event) : event,
  );
  let prev = events.length ? events[events.length - 1].eventHash : undefined;
  let seq = events.length;
  for (const id of targetIds) {
    if (!id) continue;
    seq += 1;
    const sealed = sealEvent(prev, seq, {
      inquiryId: id,
      type: "erased",
      actor,
      at,
      payload: { scope, clientId: clientId || "" },
    });
    events.push(sealed);
    prev = sealed.eventHash;
  }
  const wipeClient = scope === "client";
  const client = wipeClient
    ? {
        ...state.client,
        name: "",
        phone: "",
        email: "",
        phoneKey: "",
        emailKey: "",
        nameKey: "",
        deletedAt: at,
      }
    : state.client;
  return { client, inquiries, events };
}
