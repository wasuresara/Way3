import assert from "node:assert/strict";
import test from "node:test";
import { createHmac } from "node:crypto";
import { handleAdmin } from "../api/admin.js";
import { handleWebhook } from "../api/telegram-webhook.js";
import { adminAppUrl, syncBotCommands } from "./botCommands.js";
import { dataCheckString } from "./telegramQuery.js";
import { deliverHistory } from "./historyDelivery.js";
import { handleStaffCommand } from "./staffCommands.js";
import {
  INIT_DATA_MAX_AGE_SEC,
  resolveAccess,
  signInitData,
  verifyInitData,
} from "./webappAuth.js";

const TOKEN = "123456:ABC-DEF";
const NOW = Date.parse("2026-12-07T12:00:00.000Z");

function initData(user, authDate = Math.floor(NOW / 1000)) {
  return signInitData(
    {
      auth_date: String(authDate),
      query_id: "AAE",
      user: JSON.stringify(user),
    },
    TOKEN,
  );
}

function users() {
  return {
    annab: { chatId: "333", subscribed: true, canDelete: false },
    plus: { chatId: "444", subscribed: true, canDelete: true },
  };
}

test("initData must be signed, fresh, and from the admin or the whitelist", () => {
  const fresh = initData({ id: 111, username: "ed" });
  const ok = verifyInitData(fresh, TOKEN, NOW);
  assert.equal(ok.ok, true);
  assert.equal(ok.user.username, "ed");

  assert.equal(verifyInitData(fresh, "other-token", NOW).reason, "hash");
  assert.equal(
    verifyInitData(fresh.replace("ed", "eve"), TOKEN, NOW).ok,
    false,
  );
  assert.equal(verifyInitData("", TOKEN, NOW).reason, "missing");

  const stale = initData(
    { id: 111, username: "ed" },
    Math.floor(NOW / 1000) - INIT_DATA_MAX_AGE_SEC - 5,
  );
  assert.equal(verifyInitData(stale, TOKEN, NOW).reason, "stale");

  const admin = resolveAccess({
    user: { id: 111, username: "ed" },
    adminChatId: "111",
    users: users(),
  });
  assert.equal(admin.role, "admin");
  assert.equal(admin.canMerge, true);

  const staff = resolveAccess({
    user: { id: 333, username: "annab" },
    adminChatId: "111",
    users: users(),
  });
  assert.equal(staff.ok, true);
  assert.equal(staff.canDelete, false);
  assert.equal(staff.canMerge, false);

  const plus = resolveAccess({
    user: { id: 444, username: "plus" },
    adminChatId: "111",
    users: users(),
  });
  assert.equal(plus.canDelete, true);

  const stranger = resolveAccess({
    user: { id: 999, username: "nobody" },
    adminChatId: "111",
    users: users(),
  });
  assert.equal(stranger.ok, false);

  const privateOwner = resolveAccess({
    user: { id: "111" },
    chat: { id: 111, type: "private" },
    adminChatId: "111",
    users: {},
  });
  assert.equal(privateOwner.role, "admin");
  assert.equal(privateOwner.userId, "111");

  const otherPerson = resolveAccess({
    user: { id: 222 },
    chat: { id: 111, type: "private" },
    adminChatId: "111",
    users: {},
  });
  assert.equal(otherPerson.ok, false);
});

test("the HMAC check keeps signature and rejects a bad auth_date", () => {
  const authDate = String(Math.floor(NOW / 1000));
  const fields = {
    auth_date: authDate,
    query_id: "AAE",
    signature: "sig-value_12",
    user: '{"id":111,"username":"ed"}',
  };
  const signed = signInitData(fields, TOKEN);
  const check = dataCheckString(signed);
  assert.equal(
    check,
    [
      `auth_date=${authDate}`,
      "query_id=AAE",
      "signature=sig-value_12",
      'user={"id":111,"username":"ed"}',
    ].join("\n"),
  );
  assert.equal(check.includes("hash="), false);
  const secret = createHmac("sha256", "WebAppData").update(TOKEN).digest();
  const expected = createHmac("sha256", secret).update(check).digest("hex");
  assert.match(signed, new RegExp(`hash=${expected}$`));
  const verified = verifyInitData(signed, TOKEN, NOW);
  assert.equal(verified.ok, true);
  assert.equal(verified.user.id, 111);

  const tampered = signed.replace("sig-value_12", "sig-value_13");
  assert.equal(verifyInitData(tampered, TOKEN, NOW).reason, "hash");
  assert.equal(verifyInitData(signed, "", NOW).reason, "unavailable");

  const future = signInitData(
    {
      auth_date: String(Math.floor(NOW / 1000) + 120),
      user: '{"id":111}',
    },
    TOKEN,
  );
  assert.equal(verifyInitData(future, TOKEN, NOW).reason, "auth_date");

  const edge = signInitData(
    {
      auth_date: String(Math.floor(NOW / 1000) - INIT_DATA_MAX_AGE_SEC),
      user: '{"id":111}',
    },
    TOKEN,
  );
  assert.equal(verifyInitData(edge, TOKEN, NOW).ok, true);
});

function request(method, url, initDataValue, body) {
  return new Request(url, {
    method,
    headers: {
      "content-type": "application/json",
      "x-telegram-init-data": initDataValue || "",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

function repoFor() {
  const calls = [];
  return {
    calls,
    read: async () => ({ users: users() }),
    listClients: async (query) => {
      calls.push(["list", query]);
      return [{ id: "a", name: "Anna" }];
    },
    clientDetail: async (id) => {
      calls.push(["detail", id]);
      return id === "a" ? { client: { id: "a" }, inquiries: [] } : null;
    },
    setStatus: async (id, status, actor) => {
      calls.push(["status", id, status, actor]);
      return id;
    },
    mergeClients: async (sourceId, targetId, actor) => {
      calls.push(["merge", sourceId, targetId, actor]);
      return { ok: true, sourceId, targetId };
    },
    eraseClient: async () => {
      throw new Error("staff must not delete");
    },
  };
}

test("the admin api lets staff read and change status, and only + may merge", async () => {
  const env = { TELEGRAM_BOT_TOKEN: TOKEN, TELEGRAM_CHAT_ID: "111" };
  const denied = await handleAdmin(
    request("GET", "https://www.theway.berlin/api/admin?action=list"),
    { env, now: () => NOW, repo: repoFor() },
  );
  assert.equal(denied.status, 403);
  assert.equal((await denied.json()).error, "missing");

  const stranger = await handleAdmin(
    request(
      "GET",
      "https://www.theway.berlin/api/admin?action=list",
      initData({ id: 999, username: "nobody" }),
    ),
    { env, now: () => NOW, repo: repoFor() },
  );
  assert.equal(stranger.status, 403);
  assert.equal((await stranger.json()).error, "forbidden");

  const badHash = "ab".repeat(32);
  const forged = await handleAdmin(
    request(
      "GET",
      "https://www.theway.berlin/api/admin?action=list",
      `auth_date=${Math.floor(NOW / 1000)}&user=${encodeURIComponent(
        '{"id":111}',
      )}&hash=${badHash}`,
    ),
    { env, now: () => NOW, repo: repoFor() },
  );
  assert.equal(forged.status, 403);
  assert.equal((await forged.json()).error, "hash");

  const repo = repoFor();
  const listed = await handleAdmin(
    request(
      "GET",
      "https://www.theway.berlin/api/admin?action=list&sort=booked",
      initData({ id: 333, username: "annab" }),
    ),
    { env, now: () => NOW, repo },
  );
  assert.equal(listed.status, 200);
  const body = await listed.json();
  assert.equal(body.clients[0].name, "Anna");
  assert.equal(body.canMerge, false);
  assert.deepEqual(repo.calls[0][1], { q: "", sort: "booked", dir: "desc" });

  const status = await handleAdmin(
    request(
      "POST",
      "https://www.theway.berlin/api/admin",
      initData({ id: 333, username: "annab" }),
      { action: "status", inquiryId: "abcd1234", status: "booked" },
    ),
    { env, now: () => NOW, repo },
  );
  assert.equal(status.status, 200);
  assert.equal(repo.calls.at(-1)[0], "status");
  assert.equal(repo.calls.at(-1)[3], "@annab");

  const blocked = await handleAdmin(
    request(
      "POST",
      "https://www.theway.berlin/api/admin",
      initData({ id: 333, username: "annab" }),
      { action: "merge", sourceId: "b", targetId: "a" },
    ),
    { env, now: () => NOW, repo },
  );
  assert.equal(blocked.status, 403);
  assert.equal(
    repo.calls.some((call) => call[0] === "merge"),
    false,
  );

  const merged = await handleAdmin(
    request(
      "POST",
      "https://www.theway.berlin/api/admin",
      initData({ id: 444, username: "plus" }),
      { action: "merge", sourceId: "b", targetId: "a" },
    ),
    { env, now: () => NOW, repo: repoFor() },
  );
  assert.equal(merged.status, 200);
});

test("help and /admin open the mini app for the team only", async () => {
  const help = await handleStaffCommand({
    command: { name: "help", arg: "" },
    isAdmin: true,
    staff: true,
    adminUrl: "https://www.theway.berlin/admin",
  });
  assert.equal(help.markup.inline_keyboard[0][0].text, "📒 Клиенты");
  assert.equal(
    help.markup.inline_keyboard[0][0].web_app.url,
    "https://www.theway.berlin/admin",
  );
  assert.equal(adminAppUrl({}), "https://www.theway.berlin/admin");
  assert.equal(
    adminAppUrl({ ADMIN_WEBAPP_URL: "https://theway.berlin/admin/" }),
    "https://www.theway.berlin/admin",
  );
  assert.equal(
    adminAppUrl({
      ADMIN_WEBAPP_URL: "https://wayberlin3-git-preview.vercel.app/admin/",
    }),
    "https://wayberlin3-git-preview.vercel.app/admin",
  );
  const apex = await handleStaffCommand({
    command: { name: "help", arg: "" },
    isAdmin: true,
    staff: true,
    adminUrl: "https://theway.berlin/admin/",
  });
  assert.equal(
    apex.markup.inline_keyboard[0][0].web_app.url,
    "https://www.theway.berlin/admin",
  );
  const closed = await handleStaffCommand({
    command: { name: "admin", arg: "" },
    isAdmin: false,
    staff: false,
  });
  assert.equal(closed.silent, true);
});

test("the chat menu button points at www without a trailing slash", async () => {
  const calls = [];
  await syncBotCommands({
    fetchImpl: async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) });
      return Response.json({ ok: true });
    },
    token: "token",
    adminChatId: "111",
    users: {},
    adminUrl: "https://theway.berlin/admin/",
  });
  const menu = calls.find((call) => call.body.menu_button?.type === "web_app");
  assert.match(menu.url, /setChatMenuButton$/);
  assert.equal(menu.body.chat_id, 111);
  assert.equal(menu.body.menu_button.text, "Клиенты");
  assert.equal(
    menu.body.menu_button.web_app.url,
    "https://www.theway.berlin/admin",
  );
});

test("history without an id lists inquiries, and a second press edits", async () => {
  const replies = [];
  await handleWebhook(
    new Request("http://localhost/api/telegram-webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-bot-api-secret-token": "sekret",
      },
      body: JSON.stringify({
        message: {
          text: "/history",
          chat: { id: 111, type: "private" },
          from: { id: 111, username: "ed" },
        },
      }),
    }),
    {
      env: {
        TELEGRAM_WEBHOOK_SECRET: "sekret",
        TELEGRAM_BOT_TOKEN: "token",
        TELEGRAM_CHAT_ID: "111",
      },
      fetch: async (_url, options) => {
        replies.push(JSON.parse(options.body));
        return Response.json({ ok: true });
      },
      store: { read: async () => ({ users: {} }) },
      repo: {
        recentInquiries: async () => [{ id: "abcd1234", name: "Anna Berger" }],
      },
      syncCommands: false,
    },
  );
  assert.match(replies.at(-1).text, /Последние заявки/);
  assert.equal(
    replies.at(-1).reply_markup.inline_keyboard[0][0].callback_data,
    "hi:abcd1234",
  );

  const bad = [];
  await handleWebhook(
    new Request("http://localhost/api/telegram-webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-telegram-bot-api-secret-token": "sekret",
      },
      body: JSON.stringify({
        message: {
          text: "/history nope",
          chat: { id: 111, type: "private" },
          from: { id: 111, username: "ed" },
        },
      }),
    }),
    {
      env: {
        TELEGRAM_WEBHOOK_SECRET: "sekret",
        TELEGRAM_BOT_TOKEN: "token",
        TELEGRAM_CHAT_ID: "111",
      },
      fetch: async (_url, options) => {
        bad.push(JSON.parse(options.body));
        return Response.json({ ok: true });
      },
      store: { read: async () => ({ users: {} }) },
      repo: { recentInquiries: async () => [] },
      syncCommands: false,
    },
  );
  assert.match(bad.at(-1).text, /Так: \/history/);
  assert.doesNotMatch(bad.at(-1).text, /So geht/);

  let stored = 0;
  const calls = [];
  const events = [
    {
      seq: 17,
      at: "2026-12-01T09:00:00.000Z",
      type: "created",
      actor: "client",
      payload: {},
    },
    {
      seq: 19,
      at: "2026-12-01T10:00:00.000Z",
      type: "status",
      actor: "@ed",
      payload: { status: "booked" },
    },
  ];
  const fetchImpl = async (url, options) => {
    const body = JSON.parse(options.body);
    calls.push({ url: String(url), body });
    if (String(url).includes("sendMessage")) {
      return Response.json({ ok: true, result: { message_id: 42 } });
    }
    return Response.json({ ok: true, result: { message_id: body.message_id } });
  };
  const repo = {
    historyMessage: async () => stored,
    saveHistoryMessage: async (_id, _chat, messageId) => {
      stored = messageId;
    },
  };
  await deliverHistory({
    fetchImpl,
    token: "t",
    chatId: 111,
    inquiryId: "abcd1234",
    events,
    repo,
  });
  await deliverHistory({
    fetchImpl,
    token: "t",
    chatId: 111,
    inquiryId: "abcd1234",
    events,
    repo,
  });
  assert.match(calls[0].url, /sendMessage/);
  assert.match(calls[0].body.text, /^1\. /m);
  assert.match(calls[0].body.text, /^2\. /m);
  assert.doesNotMatch(calls[0].body.text, /\b17\./);
  assert.match(calls[1].url, /editMessageText/);
  assert.equal(calls[1].body.message_id, 42);
});
