import assert from "node:assert/strict";
import test from "node:test";
import {
  CONSENT_MAX_AGE_MS,
  parseConsent,
  serializeConsent,
} from "./consent.js";

const NOW = Date.parse("2026-12-08T12:00:00.000Z");

test("a fresh choice round-trips and keeps marketing off unless set", () => {
  const raw = serializeConsent(
    { statistics: true, marketing: false },
    new Date(NOW),
  );
  const parsed = parseConsent(raw, NOW);
  assert.equal(parsed.necessary, true);
  assert.equal(parsed.statistics, true);
  assert.equal(parsed.marketing, false);
});

test("marketing stays false when the stored flag is not exactly true", () => {
  const raw = JSON.stringify({
    v: 1,
    necessary: true,
    statistics: "yes",
    marketing: "granted",
    updatedAt: new Date(NOW).toISOString(),
  });
  const parsed = parseConsent(raw, NOW);
  assert.equal(parsed.statistics, false);
  assert.equal(parsed.marketing, false);
});

test("consent older than a year is treated as missing", () => {
  const raw = serializeConsent(
    { statistics: false, marketing: true },
    new Date(NOW - CONSENT_MAX_AGE_MS - 1000),
  );
  assert.equal(parseConsent(raw, NOW), null);
});

test("garbage and the wrong version are ignored", () => {
  assert.equal(parseConsent("nope", NOW), null);
  assert.equal(parseConsent("", NOW), null);
  assert.equal(
    parseConsent(
      JSON.stringify({
        v: 2,
        statistics: true,
        marketing: true,
        updatedAt: new Date(NOW).toISOString(),
      }),
      NOW,
    ),
    null,
  );
});
