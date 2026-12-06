import { createHash } from "node:crypto";

export const GENESIS = "0".repeat(64);

function stable(value) {
  if (Array.isArray(value)) return value.map(stable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, stable(value[key])]),
    );
  }
  return value;
}

export function canonicalEvent(event) {
  return JSON.stringify(
    stable({
      actor: event.actor,
      at: event.at,
      inquiryId: event.inquiryId,
      payload: event.payload ?? {},
      prevHash: event.prevHash,
      seq: event.seq,
      type: event.type,
    }),
  );
}

export function hashEvent(event) {
  return createHash("sha256").update(canonicalEvent(event)).digest("hex");
}

export function sealEvent(prevHash, seq, fields) {
  const event = {
    actor: fields.actor,
    at: fields.at,
    inquiryId: fields.inquiryId,
    payload: fields.payload ?? {},
    prevHash,
    seq,
    type: fields.type,
  };
  event.eventHash = hashEvent(event);
  return event;
}

export function verifyEvents(events) {
  let prev = GENESIS;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (event.seq !== index + 1 || event.prevHash !== prev) {
      return { ok: false, brokenSeq: event.seq, count: events.length };
    }
    if (event.eventHash !== hashEvent(event)) {
      return { ok: false, brokenSeq: event.seq, count: events.length };
    }
    prev = event.eventHash;
  }
  return { ok: true, count: events.length, brokenSeq: null };
}
