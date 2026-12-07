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
  let redacted = 0;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (event.seq !== index + 1 || event.prevHash !== prev) {
      return {
        ok: false,
        brokenSeq: event.seq,
        count: events.length,
        redacted,
      };
    }
    if (event.redacted) {
      // The payload was wiped for a deletion request. The stored hash
      // still links this event to the next one.
      if (!/^[a-f0-9]{64}$/.test(String(event.eventHash || ""))) {
        return {
          ok: false,
          brokenSeq: event.seq,
          count: events.length,
          redacted,
        };
      }
      redacted += 1;
    } else if (event.eventHash !== hashEvent(event)) {
      return {
        ok: false,
        brokenSeq: event.seq,
        count: events.length,
        redacted,
      };
    }
    prev = event.eventHash;
  }
  return { ok: true, count: events.length, brokenSeq: null, redacted };
}
