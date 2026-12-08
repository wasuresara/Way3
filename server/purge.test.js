import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { handleWebhook } from "../api/telegram-webhook.js";
import { verifyEvents } from "./chain.js";
import { helpText, menuCommands } from "./botCommands.js";
import { purgeOperationalData } from "./crmDb.js";
import {
  KEPT_TABLES,
  PURGE_TABLES,
  PURGE_TEXT,
  handlePurgeCommand,
  issuePurgeToken,
  purgeTransactionSql,
  verifyPurgeCallback,
} from "./purge.js";
import { handleCallback } from "./telegramActions.js";
import { parseCommand } from "./whitelist.js";

const ENV = {
  TELEGRAM_WEBHOOK_SECRET: "sekret",
  TELEGRAM_BOT_TOKEN: "token",
  TELEGRAM_CHAT_ID: "111",
};
const NOW = Date.parse("2026-12-08T00:00:00.000Z");

function request(body) {
  return new Request("http://localhost/api/telegram-webhook", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-telegram-bot-api-secret-token": "sekret",
    },
    body: JSON.stringify(body),
  });
}

function privateMessage(chatId, fromId, text) {
  return {
    message: {
      text,
      chat: { id: chatId, type: "private" },
      from: { id: fromId, username: "ed" },
    },
  };
}

function mockRepo(counts) {
  const calls = { counts: 0, saved: 0, purged: 0, cancelled: 0, wiped: 0 };
  const nonces = new Map();
  const book = { ...counts };
  return {
    calls,
    nonces,
    book,
    async purgeCounts() {
      calls.counts += 1;
      return { ...book };
    },
    async savePurgeNonce({ nonce, chatId }) {
      calls.saved += 1;
      nonces.set(nonce, { chatId: String(chatId) });
      return true;
    },
    async cancelPurge(nonce, chatId) {
      calls.cancelled += 1;
      const row = nonces.get(nonce);
      if (!row || row.chatId !== String(chatId)) return false;
      nonces.delete(nonce);
      return true;
    },
    async purgeAll({ nonce, chatId }) {
      calls.purged += 1;
      const row = nonces.get(nonce);
      if (!row || row.chatId !== String(chatId)) {
        return { ok: false, reason: "expired" };
      }
      nonces.delete(nonce);
      const removed = { ...book };
      book.clients = 0;
      book.inquiries = 0;
      book.history = 0;
      calls.wiped += 1;
      return { ok: true, counts: removed };
    },
  };
}

function callback(data, { chatId = 111, fromId = 111, type = "private" } = {}) {
  return {
    id: "cb",
    data,
    from: { id: fromId },
    message: { message_id: 9, chat: { id: chatId, type } },
  };
}

async function press(data, repo, extra = {}) {
  const edits = [];
  const answers = [];
  await handleCallback(callback(data, extra), {
    env: ENV,
    now: extra.now ?? NOW,
    repo,
    fetchImpl: async (url, options) => {
      const body = JSON.parse(options.body);
      if (String(url).includes("editMessageText")) edits.push(body);
      else answers.push(body);
      return Response.json({ ok: true });
    },
  });
  return { edits, answers };
}

async function ask(repo, { chatId, fromId, now = NOW }) {
  return handlePurgeCommand({
    chatId,
    fromId,
    env: ENV,
    repo,
    actor: "@ed",
    now,
  });
}

test("every table in db/*.sql is purged or kept, never both", () => {
  const dir = new URL("../db/", import.meta.url);
  const names = new Set();
  for (const file of readdirSync(dir)) {
    if (!file.endsWith(".sql")) continue;
    const text = readFileSync(new URL(file, dir), "utf8");
    for (const match of text.matchAll(
      /CREATE TABLE IF NOT EXISTS ([a-z_]+)/g,
    )) {
      names.add(match[1]);
    }
  }
  assert.deepEqual([...names].sort(), [...PURGE_TABLES, ...KEPT_TABLES].sort());
  for (const name of PURGE_TABLES)
    assert.equal(KEPT_TABLES.includes(name), false);
  assert.equal(PURGE_TABLES.includes("whitelist_users"), false);
  assert.equal(PURGE_TABLES.includes("client_aliases"), true);
  assert.equal(PURGE_TABLES.includes("inquiry_events"), true);
  assert.ok(KEPT_TABLES.includes("whitelist_users"));
  assert.ok(KEPT_TABLES.includes("pending_actions"));
});

test("the purge statement truncates client data and restarts the chain", () => {
  const sql = purgeTransactionSql({ nonce: "abcdef012345", chatId: "111" });
  assert.match(sql, /TRUNCATE TABLE/);
  assert.match(sql, /RESTART IDENTITY CASCADE/);
  assert.match(sql, /interval '5 minutes'/);
  assert.match(sql, /RAISE EXCEPTION 'purge_expired'/);
  const truncated = sql.split("TRUNCATE TABLE")[1];
  for (const table of PURGE_TABLES) assert.match(truncated, new RegExp(table));
  for (const table of KEPT_TABLES) {
    assert.equal(truncated.includes(table), false, table);
  }
  assert.equal(purgeTransactionSql({ nonce: "drop table", chatId: "111" }), "");
  assert.equal(
    purgeTransactionSql({ nonce: "abcdef012345", chatId: "111;drop" }),
    "",
  );
  assert.deepEqual(verifyEvents([]), {
    ok: true,
    count: 0,
    brokenSeq: null,
    redacted: 0,
  });
});

test("a mock database truncates only after a fresh nonce", async () => {
  const state = {
    clients: 4,
    inquiries: 7,
    history: 9,
    aliases: 2,
    whitelist: [{ username: "ed", can_delete: true }],
    pending: [{ id: "abcdef012345", chatId: "111", at: Date.now() }],
  };
  let ran = 0;
  const sql = { state };
  sql.transaction = async (build) => {
    ran += 1;
    const txn = (strings) => ({ text: strings.join("") });
    txn.query = (text) => ({ text });
    const statement = build(txn)
      .map((query) => query.text)
      .join("\n");
    assert.match(statement, /TRUNCATE TABLE/);
    const truncated = statement.split("TRUNCATE TABLE")[1];
    assert.equal(truncated.includes("whitelist_users"), false);
    assert.match(truncated, /client_aliases/);
    const row = state.pending.find(
      (item) =>
        statement.includes(`'${item.id}'`) &&
        statement.includes(`'${item.chatId}'`),
    );
    if (!row || Date.now() - row.at > 5 * 60 * 1000) {
      throw new Error("purge_expired");
    }
    const counts = {
      clients: state.clients,
      inquiries: state.inquiries,
      history: state.history,
    };
    state.pending = [];
    state.clients = 0;
    state.inquiries = 0;
    state.history = 0;
    state.aliases = 0;
    return [[counts]];
  };

  const stale = await purgeOperationalData(sql, {
    nonce: "ffffffffffff",
    chatId: "111",
  });
  assert.deepEqual(stale, { ok: false, reason: "expired" });
  assert.equal(state.clients, 4);
  assert.equal(state.whitelist[0].can_delete, true);
  assert.equal(state.pending.length, 1);

  const bad = await purgeOperationalData(sql, {
    nonce: "not-a-nonce",
    chatId: "111",
  });
  assert.deepEqual(bad, { ok: false, reason: "invalid" });
  assert.equal(ran, 1);

  const done = await purgeOperationalData(sql, {
    nonce: "abcdef012345",
    chatId: "111",
  });
  assert.equal(done.ok, true);
  assert.deepEqual(done.counts, { clients: 4, inquiries: 7, history: 9 });
  assert.equal(state.clients, 0);
  assert.equal(state.inquiries, 0);
  assert.equal(state.history, 0);
  assert.equal(state.aliases, 0);
  assert.equal(state.whitelist.length, 1);
  assert.equal(state.whitelist[0].username, "ed");

  const again = await purgeOperationalData(sql, {
    nonce: "abcdef012345",
    chatId: "111",
  });
  assert.deepEqual(again, { ok: false, reason: "expired" });
});

test("/purge is an admin developer command and refuses everyone else", async () => {
  const help = helpText({ role: "admin" });
  assert.ok(help.indexOf("Entwickler") < help.indexOf("/purge"));
  assert.match(help, /\/purge — .*Только администратор\./);
  assert.match(helpText({ role: "staff" }), /\/purge/);
  assert.doesNotMatch(helpText({ role: "public" }), /\/purge/);
  assert.equal(parseCommand("/purge").name, "purge");
  assert.equal(parseCommand("/purge@theway_berlin_bot").name, "purge");
  const listed = (role, canDelete) =>
    menuCommands({ role, canDelete }).some(
      (command) => command.command === "purge",
    );
  assert.equal(listed("admin"), true);
  assert.equal(listed("staff", true), false);
  assert.equal(listed("staff", false), false);
  assert.equal(listed("public"), false);

  const repo = mockRepo({ clients: 2, inquiries: 3, history: 4 });
  const stranger = await ask(repo, { chatId: 333, fromId: 333 });
  assert.equal(stranger.text, PURGE_TEXT.refused);
  assert.equal(stranger.markup, undefined);
  assert.equal(repo.calls.counts, 0);

  const otherSender = await ask(repo, { chatId: 111, fromId: 222 });
  assert.equal(otherSender.text, PURGE_TEXT.refused);
  assert.equal(repo.calls.counts, 0);

  const sent = [];
  await handleWebhook(request(privateMessage(333, 333, "/purge")), {
    env: ENV,
    fetch: async (_url, options) => {
      sent.push(JSON.parse(options.body));
      return Response.json({ ok: true });
    },
    store: { read: async () => ({ users: {} }) },
    repo,
    syncCommands: false,
  });
  assert.equal(sent.at(-1).text, PURGE_TEXT.refused);
  assert.equal(sent.at(-1).reply_markup, undefined);
  assert.equal(repo.calls.purged, 0);
});

test("confirm deletes once, a stale or forged button does not", async () => {
  const repo = mockRepo({ clients: 2, inquiries: 3, history: 4 });
  const asked = await ask(repo, { chatId: 111, fromId: 111 });
  assert.match(asked.text, /Клиенты: 2/);
  assert.match(asked.text, /Заявки: 3/);
  assert.match(asked.text, /Записи истории: 4/);
  assert.match(asked.text, /Белый список/);
  const [yes, no] = asked.markup.inline_keyboard[0];
  assert.equal(yes.text, "🗑 Да, удалить всё");
  assert.equal(no.text, "Отмена");
  assert.ok(Buffer.byteLength(yes.callback_data) <= 64);
  assert.ok(Buffer.byteLength(no.callback_data) <= 64);
  assert.equal(repo.calls.purged, 0);

  const stolen = await press(yes.callback_data, repo, { fromId: 222 });
  assert.equal(stolen.answers.at(-1).text, PURGE_TEXT.refused);
  assert.equal(repo.calls.purged, 0);
  assert.equal(stolen.edits.length, 0);

  const forged = `${yes.callback_data.slice(0, -1)}A`;
  const tampered = await press(forged, repo);
  assert.equal(tampered.edits[0].text, PURGE_TEXT.invalid);
  assert.deepEqual(tampered.edits[0].reply_markup, { inline_keyboard: [] });
  assert.equal(repo.calls.purged, 0);

  const swapped = `py${yes.callback_data.slice(2)}`.replace(/^p./, "pn");
  const asCancel = `pn:${yes.callback_data.slice(3)}`;
  assert.equal(
    verifyPurgeCallback(asCancel, {
      secret: ENV.TELEGRAM_WEBHOOK_SECRET,
      chatId: 111,
      fromId: 111,
      now: NOW,
    }).ok,
    false,
  );
  assert.equal(swapped.startsWith("pn:"), true);

  const late = await press(yes.callback_data, repo, {
    now: NOW + 5 * 60 * 1000 + 1000,
  });
  assert.equal(late.edits[0].text, PURGE_TEXT.expired);
  assert.deepEqual(late.edits[0].reply_markup, { inline_keyboard: [] });
  assert.equal(repo.calls.purged, 0);
  assert.equal(repo.book.clients, 2);

  const fresh = await ask(repo, { chatId: 111, fromId: 111 });
  const confirm = fresh.markup.inline_keyboard[0][0].callback_data;
  const done = await press(confirm, repo);
  assert.equal(repo.calls.wiped, 1);
  assert.equal(done.edits[0].text.includes("База очищена."), true);
  assert.match(done.edits[0].text, /Клиенты: 2/);
  assert.match(done.edits[0].text, /Заявки: 3/);
  assert.match(done.edits[0].text, /Записи истории: 4/);
  assert.deepEqual(done.edits[0].reply_markup, { inline_keyboard: [] });
  assert.equal(done.answers.at(-1).text, PURGE_TEXT.cleared);
  assert.equal(repo.book.clients, 0);

  const replay = await press(confirm, repo);
  assert.equal(replay.edits[0].text, PURGE_TEXT.expired);
  assert.equal(repo.calls.wiped, 1);

  const issued = issuePurgeToken({
    secret: ENV.TELEGRAM_WEBHOOK_SECRET,
    chatId: 111,
    fromId: 111,
    now: NOW,
  });
  repo.nonces.set(issued.nonce, { chatId: "111" });
  const group = await press(issued.yes, repo, { type: "group" });
  assert.equal(group.answers.at(-1).text, PURGE_TEXT.refused);
  assert.equal(repo.calls.wiped, 1);

  const cancelRepo = mockRepo({ clients: 1, inquiries: 1, history: 1 });
  const prompt = await ask(cancelRepo, { chatId: "111", fromId: "111" });
  const cancelData = prompt.markup.inline_keyboard[0][1].callback_data;
  const cancelled = await press(cancelData, cancelRepo);
  assert.equal(cancelled.edits[0].text, PURGE_TEXT.cancelled);
  assert.deepEqual(cancelled.edits[0].reply_markup, { inline_keyboard: [] });
  assert.equal(cancelRepo.calls.purged, 0);
  assert.equal(cancelRepo.calls.cancelled, 1);
  assert.equal(cancelRepo.book.clients, 1);
  const afterCancel = await press(
    prompt.markup.inline_keyboard[0][0].callback_data,
    cancelRepo,
  );
  assert.equal(afterCancel.edits[0].text, PURGE_TEXT.expired);
  assert.equal(cancelRepo.calls.wiped, 0);
});
