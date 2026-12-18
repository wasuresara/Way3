import assert from "node:assert/strict";
import test from "node:test";
import { handleWebhook } from "../api/telegram-webhook.js";
import { invalidateBotCommands } from "./botCommands.js";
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
    handleWebhook(request(body), {
      env: ENV,
      fetch: fetchImpl,
      store,
      syncCommands: false,
    });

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
    syncCommands: false,
  });
  assert.equal(replies.length, 0);

  await handleWebhook(request(message(111, "/add @annab")), {
    env: ENV,
    fetch: fetchImpl,
    store: memoryStore(null),
    syncCommands: false,
  });
  assert.match(replies.at(-1), /DATABASE_URL/);
});

test("an unknown command points at /help, and help follows who is asking", async () => {
  const store = memoryStore(emptyWhitelist());
  const replies = [];
  const fetchImpl = async (url, options) => {
    if (String(url).includes("sendMessage")) {
      replies.push(JSON.parse(options.body).text);
    }
    return Response.json({ ok: true });
  };
  const run = (body) =>
    handleWebhook(request(body), {
      env: ENV,
      fetch: fetchImpl,
      store,
      syncCommands: false,
    });

  await run(message(111, "/nope"));
  assert.match(replies.at(-1), /\/help/);
  await run(message(111, "Hallo"));
  assert.equal(replies.length, 1);
  await run(message(111, "/help"));
  assert.match(replies.at(-1), /Kundenarbeit/);
  assert.match(replies.at(-1), /Entwickler/);
  assert.match(replies.at(-1), /\/verify/);
  await run(message(999, "/help", "stranger"));
  assert.match(replies.at(-1), /für das Team/);
  assert.doesNotMatch(replies.at(-1), /\/grant/);

  await run(message(111, "/add @annab"));
  await run(message(111, "/grant @annab"));
  assert.match(replies.at(-1), /darf jetzt löschen/);
  await run(message(111, "/list"));
  assert.match(replies.at(-1), /@annab — wartet auf \/start — \+/);
  const before = replies.length;
  await run(message(999, "/delete Anna Berger", "annab"));
  assert.equal(replies.length, before);
});

test("help is answered before the command menu touches the database", async () => {
  invalidateBotCommands();
  const events = [];
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  let background = Promise.resolve();
  const store = {
    read: async () => {
      events.push("read");
      await gate;
      return emptyWhitelist();
    },
    update: async (mutator) => mutator(emptyWhitelist()),
  };
  const pending = handleWebhook(request(message(111, "/help")), {
    env: ENV,
    fetch: async (url) => {
      if (String(url).includes("sendMessage")) events.push("send");
      return Response.json({ ok: true });
    },
    store,
    waitUntil(promise) {
      events.push("scheduled");
      background = promise;
    },
  });
  const response = await Promise.race([
    pending,
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error("reply waited on the menu")), 300),
    ),
  ]);
  assert.equal(response.status, 200);
  assert.equal(events[0], "send");
  assert.ok(events.indexOf("send") < events.indexOf("read"));
  release();
  await background;
  invalidateBotCommands();
});

test("only the admin or someone with + can add to the whitelist", async () => {
  const store = memoryStore({
    version: 1,
    adminPaused: false,
    users: {
      lena: { chatId: "222", subscribed: true, canDelete: false },
      ed: { chatId: "333", subscribed: false, canDelete: true },
    },
  });
  const replies = [];
  const run = (body) =>
    handleWebhook(request(body), {
      env: ENV,
      fetch: async (_url, options) => {
        replies.push(JSON.parse(options.body).text);
        return Response.json({ ok: true });
      },
      store,
      syncCommands: false,
    });

  await run(message(222, "/add @marta", "lena"));
  assert.match(replies.at(-1), /mit \+/);
  assert.equal(store.snapshot().users.marta, undefined);

  await run(message(444, "/add @marta", "stranger"));
  assert.equal(store.snapshot().users.marta, undefined);
  assert.equal(replies.length, 1);

  await run(message(333, "/add @marta", "ed"));
  assert.equal(store.snapshot().users.marta.canDelete, false);
  assert.match(replies.at(-1), /@marta ist freigeschaltet/);

  await run(message(222, "/remove @marta", "lena"));
  assert.ok(store.snapshot().users.marta);
  await run(message(333, "/grant @marta", "ed"));
  assert.equal(store.snapshot().users.marta.canDelete, false);
});

test("admin /stop pauses inquiry delivery and /start resumes it", async () => {
  const store = memoryStore(emptyWhitelist());
  const replies = [];
  const run = (body) =>
    handleWebhook(request(body), {
      env: ENV,
      fetch: async (_url, options) => {
        replies.push(JSON.parse(options.body).text);
        return Response.json({ ok: true });
      },
      store,
      syncCommands: false,
    });

  await run(message(111, "/stop"));
  assert.equal(store.snapshot().adminPaused, true);
  assert.match(replies.at(-1), /Pausiert/);
  assert.match(replies.at(-1), /Befehle bleiben verfügbar/);

  await run(message(111, "/list"));
  assert.match(replies.at(-1), /Admin: pausiert/);

  await run(message(111, "/add @annab"));
  assert.equal(store.snapshot().users.annab.subscribed, false);
  assert.equal(store.snapshot().adminPaused, true);

  await run(message(111, "/stop"));
  assert.match(replies.at(-1), /schon pausiert/);

  await run(message(111, "/start"));
  assert.equal(store.snapshot().adminPaused, false);
  assert.match(replies.at(-1), /Fortgesetzt/);
  await run(message(111, "/list"));
  assert.match(replies.at(-1), /Admin: empfängt/);
  await run(message(111, "/start"));
  assert.match(replies.at(-1), /schon jede Anfrage/);
});

test("/message and /info broadcast only from the admin", async () => {
  const store = memoryStore({
    version: 1,
    adminPaused: true,
    users: {
      lena: { chatId: "222", subscribed: true, canDelete: false },
      ed: { chatId: "333", subscribed: false, canDelete: true },
      idle: { chatId: null, subscribed: false, canDelete: false },
      boss: { chatId: "111", subscribed: true, canDelete: true },
    },
  });
  const sent = [];
  const run = (body) =>
    handleWebhook(request(body), {
      env: ENV,
      fetch: async (url, options) => {
        const payload = JSON.parse(options.body);
        sent.push({ url: String(url), ...payload });
        return Response.json({ ok: true });
      },
      store,
      syncCommands: false,
    });

  const before = sent.length;
  await run(message(222, "/message Hallo", "lena"));
  await run(message(222, "/Info Hallo", "lena"));
  assert.equal(sent.length, before);

  await run(message(111, "/message"));
  assert.equal(sent.at(-1).text, "Так: /message Text");
  await run(message(111, "/info"));
  assert.equal(sent.at(-1).text, "Так: /info Text");

  await run(message(111, "/Message Bitte <b>heute</b> & morgen"));
  const messages = sent.filter(
    (item) =>
      item.parse_mode === "HTML" &&
      String(item.text || "").startsWith("Message:"),
  );
  assert.deepEqual(messages.map((item) => String(item.chat_id)).sort(), [
    "111",
    "222",
  ]);
  assert.equal(
    messages[0].text,
    "Message: Bitte &lt;b&gt;heute&lt;/b&gt; &amp; morgen",
  );
  assert.equal(messages[0].text, messages[1].text);
  assert.doesNotMatch(messages[0].text, /Сообщение от администратора/);
  assert.equal(sent.at(-1).chat_id, 111);
  assert.match(sent.at(-1).text, /Gesendet an 2 Personen/);

  await run(message(111, "/Info Morgen geschlossen"));
  const infos = sent.filter((item) =>
    String(item.text || "").startsWith("Info:"),
  );
  assert.deepEqual(infos.map((item) => String(item.chat_id)).sort(), [
    "111",
    "222",
  ]);
  assert.equal(infos[0].text, "Info: Morgen geschlossen");
  assert.match(sent.at(-1).text, /Gesendet an 2 Personen/);
});

test("the admin still receives a broadcast while inquiries are paused", async () => {
  const store = memoryStore({
    version: 1,
    adminPaused: true,
    users: {
      lena: { chatId: "222", subscribed: true, canDelete: false },
    },
  });
  const sent = [];
  await handleWebhook(request(message(111, "/message Hallo")), {
    env: ENV,
    fetch: async (_url, options) => {
      sent.push(JSON.parse(options.body));
      return Response.json({ ok: true });
    },
    store,
    syncCommands: false,
  });
  const copies = sent.filter((item) => item.text === "Message: Hallo");
  assert.deepEqual(copies.map((item) => String(item.chat_id)).sort(), [
    "111",
    "222",
  ]);
  assert.match(sent.at(-1).text, /Gesendet an 2 Personen/);
});
