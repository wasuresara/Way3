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
  assert.match(rendered.text, /Name: Anna <b>/);
  assert.match(rendered.text, /Telefon: \+491701112233/);
  assert.match(rendered.text, /🗣 Язык клиента: 🇬🇧 English\n\nLeistungen:/);
  assert.ok(
    rendered.text.indexOf("Язык клиента") < rendered.text.indexOf("Name:"),
  );
  assert.match(rendered.text, /Sprache der Seite: English/);
  assert.match(rendered.text, /Kategorie: Haarschnitt & Styling/);
  assert.match(rendered.text, /Haarlänge: Lang/);
  assert.match(rendered.text, /Wunschtermin:/);
  assert.doesNotMatch(rendered.text, /Treatwell/i);
  assert.doesNotMatch(rendered.html, /Treatwell/i);
  assert.match(rendered.text, /11:00 Uhr/);
  assert.match(rendered.text, /Schätzung: ab 63 €/);
  assert.match(rendered.text, /Europe\/Berlin/);
  assert.match(rendered.htmlTel, /href="tel:\+491701112233"/);
  assert.match(rendered.html, /Anna &lt;b&gt;/);
  assert.doesNotMatch(rendered.html, /Anna <b>/);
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
  assert.match(calls[0].body.text, /Schätzung:<\/b> ab 279 €/);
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
  assert.match(calls[0].body.message, /Haarlänge/);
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
