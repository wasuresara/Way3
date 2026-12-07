import assert from "node:assert/strict";
import test from "node:test";
import { GENESIS, sealEvent, verifyEvents } from "./chain.js";
import { signGo, validGoSignature, whatsAppDigits } from "./links.js";
import { handleGo } from "../api/go.js";

test("the event log detects a changed payload", () => {
  const first = sealEvent(GENESIS, 1, {
    inquiryId: "abcd1234",
    type: "created",
    actor: "client",
    at: "2026-12-07T09:00:00.000Z",
    payload: { estimate: "ab 63 €" },
  });
  const second = sealEvent(first.eventHash, 2, {
    inquiryId: "abcd1234",
    type: "status",
    actor: "@annab",
    at: "2026-12-07T10:00:00.000Z",
    payload: { status: "booked" },
  });
  assert.deepEqual(verifyEvents([first, second]), {
    ok: true,
    count: 2,
    brokenSeq: null,
    redacted: 0,
  });
  const tampered = { ...second, payload: { status: "declined" } };
  assert.equal(verifyEvents([first, tampered]).ok, false);
});

test("go links are signed and are not an open redirect", async () => {
  assert.equal(whatsAppDigits("0170 1112233"), "491701112233");
  const secret = "sekret";
  const signature = signGo(secret, "abcd1234", "wa", "333");
  assert.equal(
    validGoSignature(secret, "abcd1234", "wa", "333", signature),
    true,
  );
  assert.equal(
    validGoSignature(secret, "abcd1234", "wa", "333", "f".repeat(32)),
    false,
  );
  const repo = {
    getInquiry: async () => ({
      phone: "0170 1112233",
      email: "anna@example.com",
      anonymised: false,
    }),
    usernameForChat: async () => "annab",
    logContact: async () => {},
  };
  const env = { TELEGRAM_WEBHOOK_SECRET: secret };
  const ok = await handleGo(
    new Request(
      `http://localhost/api/go?i=abcd1234&k=wa&c=333&s=${signature}&url=https://evil.example`,
    ),
    { env, repo },
  );
  assert.equal(ok.status, 302);
  assert.equal(ok.headers.get("location"), "https://wa.me/491701112233");
  const denied = await handleGo(
    new Request(`http://localhost/api/go?i=abcd1234&k=wa&c=333&s=nope`),
    { env, repo },
  );
  assert.equal(denied.status, 404);
});
