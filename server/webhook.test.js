import assert from "node:assert/strict";
import test from "node:test";
import { handleWebhook } from "../api/telegram-webhook.js";
import { emptyWhitelist } from "./whitelist.js";

const ENV = {
  TELEGRAM_WEBHOOK_SECRET: "sekret",
  TELEGRAM_BOT_TOKEN: "token",
  TELEGRAM_CHAT_ID: "111",
};

function memoryStore(initial) {
  let data = initial;
  return {
    read: async () => data,
    update: async (mutator) => {
      if (data == null) return null;
      data = mutator(data);
      return data;
    },
    snapshot: () => data,
  };
}

function request(body, secret = "sekret") {
  return new Request("http://localhost/api/telegram-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-telegram-bot-api-secret-token": secret,
    },
    body: JSON.stringify(body),
  });
}

function message(chatId, text, username) {
  return {
    message: {
      text,
      chat: { id: chatId, type: "private" },
      from: { id: chatId, username },
    },
  };
}

test("webhook rejects a missing or wrong secret", async () => {
  let called = 0;
  const response = await handleWebhook(request(message(111, "/list"), "nope"), {
    env: ENV,
    fetch: async () => {
      called += 1;
      return Response.json({ ok: true });
    },
    store: memoryStore(emptyWhitelist()),
  });
  assert.equal(response.status, 401);
  assert.equal(called, 0);
});

test("admin can add, a member can start and stop, strangers stay out", async () => {
  const store = memoryStore(emptyWhitelist());
  const replies = [];
  const fetchImpl = async (_url, options) => {
    replies.push(JSON.parse(options.body).text);
    return Response.json({ ok: true });
  };
  const run = (body) =>
    handleWebhook(request(body), { env: ENV, fetch: fetchImpl, store });

  assert.equal((await run(message(999, "/add @Annab"))).status, 200);
  assert.equal(replies.length, 0);
  assert.deepEqual(store.snapshot().users, {});

  await run(message(111, "/add @Annab"));
  assert.equal(store.snapshot().users.annab.subscribed, false);
  assert.match(replies.at(-1), /@annab ist freigeschaltet/);

  await run(message(222, "/start", "other"));
  assert.match(replies.at(-1), /geschlossen/);
  assert.equal(store.snapshot().users.other, undefined);

  await run(message(333, "Hallo", "annab"));
  assert.equal(replies.length, 2);

  await run(message(333, "/start", "Annab"));
  assert.equal(store.snapshot().users.annab.chatId, "333");
  assert.equal(store.snapshot().users.annab.subscribed, true);
  assert.match(replies.at(-1), /ab jetzt/);

  await run(message(111, "/list"));
  assert.match(replies.at(-1), /@annab — empfängt/);

  await run(message(333, "/stop", "annab"));
  assert.equal(store.snapshot().users.annab.subscribed, false);
  assert.equal(store.snapshot().users.annab.chatId, "333");
  assert.match(replies.at(-1), /keine Anfragen mehr/);

  await run(message(111, "/remove annab"));
  assert.equal(store.snapshot().users.annab, undefined);
});

test("non-whitelisted messages and a down store stay quiet or explain", async () => {
  const replies = [];
  const fetchImpl = async (_url, options) => {
    replies.push(JSON.parse(options.body).text);
    return Response.json({ ok: true });
  };
  await handleWebhook(request(message(333, "/stop", "annab")), {
    env: ENV,
    fetch: fetchImpl,
    store: memoryStore(null),
  });
  assert.equal(replies.length, 0);

  await handleWebhook(request(message(111, "/add @annab")), {
    env: ENV,
    fetch: fetchImpl,
    store: memoryStore(null),
  });
  assert.match(replies.at(-1), /DATABASE_URL/);
});
