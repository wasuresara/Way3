import assert from "node:assert/strict";
import test from "node:test";
import { handleInquiry, resetInquiryLimits } from "../api/inquiry.js";
import { dialablePhone, renderInquiry } from "./inquiryFormat.js";

const NOW = () => new Date("2026-12-07T08:00:00Z");

function payload(overrides = {}) {
  return {
    name: "Anna",
    email: "anna@example.com",
    phone: "+49 170 1112233",
    language: "de",
    hairLength: "long",
    services: [{ id: "cut:5" }, { id: "colour:8" }],
    date: "2026-12-08",
    time: "11:00",
    ...overrides,
  };
}

function request(body, ip = "203.0.113.10") {
  return new Request("http://localhost/api/inquiry", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": ip,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("dialable phones become a tel link, and the message stays readable", () => {
  assert.equal(dialablePhone("+49 170 1112233"), "+491701112233");
  assert.equal(dialablePhone("0049 170 1112233"), "+491701112233");
  const rendered = renderInquiry(
    {
      name: "Anna <b>",
      email: "anna@example.com",
      phone: "+49 170 1112233",
      language: "en",
      hairLengthLabel: "Lang (bis zum Schulterblatt)",
      date: "2026-12-08",
      time: "11:00",
      categories: ["Haarschnitt & Styling"],
      lines: [
        {
          category: "Haarschnitt & Styling",
          name: "Lang (bis zum Schulterblatt)",
          lengthLabel: "Lang (bis zum Schulterblatt)",
          priceText: "ab 63 €",
          open: false,
        },
      ],
      estimate: "ab 63 €",
      open: 0,
    },
    new Date("2026-12-07T08:30:00Z"),
  );
  const lines = rendered.text.split("\n");
  assert.equal(lines[0], "Anna <b>");
  assert.equal(lines[1], "🇬🇧 English");
  assert.equal(rendered.text.includes("\n\n"), false);
  assert.match(rendered.text, /📞 \+491701112233 · ✉️ anna@example.com/);
  assert.match(rendered.text, /🏷 Haarschnitt & Styling/);
  assert.match(rendered.text, /📏 Lang \(bis zum Schulterblatt\) · 💶 ab 63 €/);
  assert.match(
    rendered.text,
    /📅 .+11:00 Uhr · Wunsch, keine verbindliche Buchung\./,
  );
  assert.doesNotMatch(rendered.text, /Treatwell/i);
  assert.doesNotMatch(rendered.html, /Treatwell/i);
  assert.match(rendered.text, /📥 .+Europe\/Berlin/);
  assert.match(rendered.htmlTel, /href="tel:\+491701112233"/);
  assert.doesNotMatch(rendered.html, /href="tel:/);
  assert.match(rendered.html, /<b>Anna &lt;b&gt;<\/b>/);
  assert.doesNotMatch(rendered.html, /Anna <b>/);
});

test("the contact language leads when it differs from the site language", () => {
  const rendered = renderInquiry(
    {
      name: "Anna",
      email: "anna@example.com",
      phone: "",
      language: "pl",
      contactLanguage: "uk",
      hairLengthLabel: "",
      date: "2026-12-08",
      time: "11:00",
      categories: [],
      lines: [],
      estimate: "—",
      visitNo: 3,
      statusLabel: "🟢 Записан",
      statusActor: "@annab",
      statusWhen: "07.12.2026, 11:04 Uhr (Europe/Berlin)",
    },
    new Date("2026-12-07T08:30:00Z"),
  );
  const lines = rendered.text.split("\n");
  assert.equal(lines[0], "Anna");
  assert.equal(lines[1], "🇺🇦 Українська · Seite: Polski");
  assert.match(rendered.text, /🔁 Bekannter Gast, Anfrage 3/);
  assert.match(
    rendered.text,
    /🟢 Записан · @annab · 07\.12\.2026, 11:04 Uhr \(Europe\/Berlin\)/,
  );
  assert.equal(rendered.text.includes("\n\n"), false);
});

test("inquiries go to the admin and subscribed chats", async () => {
  resetInquiryLimits();
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return Response.json({ ok: true, success: true });
  };
  const response = await handleInquiry(request(payload()), {
    now: NOW,
    env: { TELEGRAM_BOT_TOKEN: "token", TELEGRAM_CHAT_ID: "111" },
    fetch: fetchImpl,
    subscribers: async () => ["222", "111"],
  });
  assert.equal(response.status, 200);
  assert.deepEqual(
    calls.map((call) => call.body.chat_id),
    ["111", "222"],
  );
  assert.match(calls[0].url, /api\.telegram\.org\/bottoken\/sendMessage/);
  assert.match(calls[0].body.text, /<b>Anna<\/b>\n🇩🇪 Deutsch\n/);
  assert.match(calls[0].body.text, /💶 ab 279 €/);
  assert.equal(
    calls.some((call) => String(call.url).includes("web3forms")),
    false,
  );
});

test("missing Telegram env falls back to Web3Forms", async () => {
  resetInquiryLimits();
  const calls = [];
  const fetchImpl = async (url, options) => {
    calls.push({ url, body: JSON.parse(options.body) });
    return Response.json({ success: true });
  };
  const response = await handleInquiry(request(payload(), "203.0.113.11"), {
    now: NOW,
    env: {},
    fetch: fetchImpl,
    subscribers: async () => {
      throw new Error("should not read subscribers");
    },
  });
  assert.equal(response.status, 200);
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /web3forms/);
  assert.match(calls[0].body.message, /📏/);
  assert.match(calls[0].body.message, /Anna/);
  assert.equal(calls[0].body.access_key.includes("token"), false);
});

test("a failed admin send falls back to Web3Forms", async () => {
  resetInquiryLimits();
  const calls = [];
  const fetchImpl = async (url) => {
    calls.push(url);
    if (String(url).includes("telegram")) {
      return Response.json({ ok: false }, { status: 400 });
    }
    return Response.json({ success: true });
  };
  const response = await handleInquiry(request(payload(), "203.0.113.12"), {
    now: NOW,
    env: { TELEGRAM_BOT_TOKEN: "token", TELEGRAM_CHAT_ID: "111" },
    fetch: fetchImpl,
    subscribers: async () => [],
  });
  assert.equal(response.status, 200);
  assert.equal(
    calls.some((url) => String(url).includes("web3forms")),
    true,
  );
});

test("honeypot and rate limit do not deliver", async () => {
  resetInquiryLimits();
  let called = 0;
  const fetchImpl = async () => {
    called += 1;
    return Response.json({ ok: true });
  };
  const env = { TELEGRAM_BOT_TOKEN: "token", TELEGRAM_CHAT_ID: "111" };
  const honeypot = await handleInquiry(
    request(payload({ hp_field: "https://spam.example" }), "203.0.113.13"),
    { now: NOW, env, fetch: fetchImpl, subscribers: async () => [] },
  );
  assert.equal(honeypot.status, 200);
  assert.equal(called, 0);

  for (let i = 0; i < 5; i += 1) {
    await handleInquiry(request(payload(), "203.0.113.14"), {
      now: NOW,
      env,
      fetch: fetchImpl,
      subscribers: async () => [],
    });
  }
  const limited = await handleInquiry(request(payload(), "203.0.113.14"), {
    now: NOW,
    env,
    fetch: fetchImpl,
    subscribers: async () => [],
  });
  assert.equal(limited.status, 429);
});
