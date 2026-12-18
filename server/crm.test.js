import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { hashEvent, verifyEvents, GENESIS, sealEvent } from "./chain.js";
import {
  contactKeys,
  emailKey,
  matchClient,
  mergedContact,
  nameKey,
  phoneKey,
} from "./clients.js";
import {
  COMMANDS,
  adminAppUrl,
  commandSnapshot,
  helpText,
  invalidateBotCommands,
  menuCacheWarm,
  menuCommands,
  syncBotCommands,
  syncMenuFromStore,
} from "./botCommands.js";
import {
  confirmKeyboard,
  decideDeletion,
  eraseRecords,
  mayErase,
} from "./erasure.js";
import { inquiryKeyboard } from "./keyboard.js";
import { renderInquiry } from "./inquiryFormat.js";
import { ALIAS_SCHEMA, CRM_SCHEMA, VISIT_SQL } from "./crmSchema.js";
import { migrateSchema, retentionMonths } from "./repo.js";
import { handleStaffCommand } from "./staffCommands.js";
import { parsePeriod, summarise } from "./stats.js";
import { canonicalStatus, STATUS_LABEL } from "./statuses.js";
import { handleCallback } from "./telegramActions.js";
import {
  emptyWhitelist,
  grantDelete,
  listText,
  parseCommand,
  revokeDelete,
} from "./whitelist.js";

function person(overrides = {}) {
  const row = {
    id: "c1",
    name: "Anna Berger",
    phone: "+49 170 1112233",
    email: "anna@example.com",
    createdAt: "2026-01-01T00:00:00.000Z",
    deletedAt: "",
    ...overrides,
  };
  return {
    ...row,
    phoneKey: overrides.phoneKey ?? phoneKey(row.phone),
    emailKey: overrides.emailKey ?? emailKey(row.email),
    nameKey: overrides.nameKey ?? nameKey(row.name),
  };
}

test("phone, email and name keys normalise without matching a bare first name", () => {
  assert.equal(phoneKey("+49 170 1112233"), "491701112233");
  assert.equal(phoneKey("0170 1112233"), "491701112233");
  assert.equal(phoneKey("0049 170 1112233"), "491701112233");
  assert.equal(phoneKey("123"), "");
  assert.equal(emailKey(" Anna@Example.com "), "anna@example.com");
  assert.equal(emailKey("not-an-email"), "");
  assert.equal(nameKey("Änna  Berger"), "aenna berger");
  assert.equal(nameKey("Anna").split(" ").length, 1);
});

test("the same person is merged by phone, then email, and never by name alone", () => {
  const anna = person();
  assert.equal(
    matchClient(
      [anna],
      contactKeys({
        name: "A. B.",
        phone: "0170 1112233",
        email: "other@x.de",
      }),
    ).via,
    "phone",
  );

  const noPhone = person({ phone: "", email: "anna@example.com" });
  assert.equal(
    matchClient(
      [noPhone],
      contactKeys({ name: "Lisa", phone: "", email: "Anna@Example.com" }),
    ).via,
    "email",
  );

  assert.equal(
    matchClient(
      [anna],
      contactKeys({
        name: "Anna Berger",
        phone: "+49 170 9998877",
        email: "anna@example.com",
      }),
    ).via,
    "email",
  );

  assert.equal(
    matchClient(
      [anna],
      contactKeys({
        name: "Anna Berger",
        phone: "",
        email: "someoneelse@example.com",
      }),
    ),
    null,
  );

  const older = person({ id: "old", createdAt: "2025-01-01T00:00:00.000Z" });
  const newer = person({ id: "new", createdAt: "2026-06-01T00:00:00.000Z" });
  assert.equal(
    matchClient(
      [newer, older],
      contactKeys({ name: "X", phone: "+491701112233", email: "" }),
    ).client.id,
    "old",
  );

  const familyA = person({
    id: "a",
    name: "Anna Berger",
    phone: "+491111111111",
    email: "family@example.com",
  });
  const familyB = person({
    id: "b",
    name: "Lisa Berger",
    phone: "+492222222222",
    email: "family@example.com",
    createdAt: "2026-02-01T00:00:00.000Z",
  });
  assert.equal(
    matchClient(
      [familyA, familyB],
      contactKeys({ name: "Guest", phone: "", email: "family@example.com" }),
    ),
    null,
  );
  assert.equal(
    matchClient(
      [familyA, familyB],
      contactKeys({
        name: "Anna Berger",
        phone: "",
        email: "family@example.com",
      }),
    ).via,
    "name-email",
  );

  const stored = person({ phone: "+491701112233" });
  assert.equal(
    matchClient(
      [stored],
      contactKeys({ name: "Anna Berger", phone: "1701112233", email: "" }),
    ).via,
    "phone",
  );
  assert.equal(
    matchClient(
      [stored],
      contactKeys({ name: "Lisa Berger", phone: "1701112233", email: "" }),
    ).via,
    "phone",
  );
  assert.equal(
    matchClient(
      [stored],
      contactKeys({ name: "Anna", phone: "1701112233", email: "" }),
    ).via,
    "phone",
  );

  const gone = person({ deletedAt: "2026-03-01T00:00:00.000Z" });
  assert.equal(
    matchClient(
      [gone],
      contactKeys({ name: "Anna", phone: "+491701112233", email: "" }),
    ),
    null,
  );
});

test("a longer phone and a fuller name fill blanks and do not overwrite a conflict", () => {
  const next = mergedContact(
    person({ name: "Anna", phone: "1701112233", email: "" }),
    contactKeys({
      name: "Anna Berger",
      phone: "+49 170 1112233",
      email: "anna@example.com",
    }),
  );
  assert.equal(next.phoneKey, "491701112233");
  assert.equal(next.name, "Anna Berger");
  assert.equal(next.email, "anna@example.com");

  const kept = mergedContact(
    person(),
    contactKeys({
      name: "Other Name",
      phone: "+491701112233",
      email: "new@example.com",
    }),
  );
  assert.equal(kept.name, "Anna Berger");
  assert.equal(kept.email, "anna@example.com");
});

test("only a granted + or the admin may delete, and only after confirm", () => {
  let data = emptyWhitelist();
  const added = {
    ...data,
    users: { annab: { chatId: "333", subscribed: true, canDelete: false } },
  };
  const granted = grantDelete(added, "@Annab");
  assert.equal(granted.status, "granted");
  assert.equal(granted.data.users.annab.canDelete, true);
  assert.match(listText(granted.data), /@annab — empfängt — \+/);
  assert.equal(grantDelete(granted.data, "annab").status, "exists");
  assert.equal(grantDelete(added, "@nobody").status, "missing");
  const revoked = revokeDelete(granted.data, "annab");
  assert.equal(revoked.status, "revoked");
  assert.equal(revoked.data.users.annab.canDelete, false);
  assert.equal(revokeDelete(revoked.data, "annab").status, "absent");
  assert.doesNotMatch(listText(revoked.data), /— \+/);

  assert.equal(mayErase({ isAdmin: true, canDelete: false }), true);
  assert.equal(mayErase({ isAdmin: false, canDelete: true }), true);
  assert.equal(mayErase({ isAdmin: false, canDelete: false }), false);
  assert.equal(
    decideDeletion({
      allowed: false,
      pending: { kind: "delete" },
      action: "confirm",
    }).reason,
    "forbidden",
  );
  assert.equal(
    decideDeletion({ allowed: true, pending: null, action: "confirm" }).reason,
    "expired",
  );
  assert.equal(
    decideDeletion({
      allowed: true,
      pending: { kind: "delete", targetId: "c1" },
      action: "cancel",
    }).reason,
    "cancelled",
  );
  assert.deepEqual(
    decideDeletion({
      allowed: true,
      pending: { kind: "clear", targetId: "abcd1234" },
      action: "confirm",
    }),
    { ok: true, kind: "clear", targetId: "abcd1234" },
  );
  assert.equal(
    confirmKeyboard("abcd1234", "delete").inline_keyboard[0][0].callback_data,
    "dy:abcd1234",
  );
});

test("deletion wipes personal data and keeps the hash chain", () => {
  const created = sealEvent(GENESIS, 1, {
    inquiryId: "abcd1234",
    type: "created",
    actor: "client",
    at: "2026-12-07T09:00:00.000Z",
    payload: { phone: "+491701112233", name: "Anna Berger" },
  });
  const state = {
    client: person({ id: "c1" }),
    inquiries: [
      {
        id: "abcd1234",
        clientId: "c1",
        name: "Anna Berger",
        phone: "+491701112233",
        email: "anna@example.com",
        lines: [{ name: "Schnitt", priceText: "ab 63 €" }],
        date: "2026-12-08",
        time: "11:00",
        estimate: "ab 63 €",
      },
    ],
    events: [created],
  };
  const next = eraseRecords(state, {
    scope: "client",
    clientId: "c1",
    actor: "@ed",
    at: "2026-12-07T12:00:00.000Z",
  });
  assert.equal(next.client.name, "");
  assert.equal(next.client.phoneKey, "");
  assert.equal(next.client.deletedAt, "2026-12-07T12:00:00.000Z");
  assert.equal(next.inquiries[0].name, "");
  assert.deepEqual(next.inquiries[0].lines, []);
  assert.equal(next.events[0].redacted, true);
  assert.equal(next.events[0].eventHash, created.eventHash);
  assert.deepEqual(next.events[0].payload, { erased: true });
  assert.notEqual(next.events[0].eventHash, hashEvent(next.events[0]));
  assert.equal(next.events[1].type, "erased");
  assert.equal(next.events[1].actor, "@ed");
  assert.deepEqual(next.events[1].payload, { scope: "client", clientId: "c1" });
  assert.deepEqual(verifyEvents(next.events), {
    ok: true,
    count: 2,
    brokenSeq: null,
    redacted: 1,
  });
  const dumped = JSON.stringify(next.events);
  assert.equal(dumped.includes("Anna"), false);
  assert.equal(dumped.includes("491701112233"), false);

  const cleared = eraseRecords(state, {
    scope: "inquiry",
    inquiryId: "abcd1234",
    clientId: "c1",
    actor: "@ed",
    at: "2026-12-07T12:00:00.000Z",
  });
  assert.equal(cleared.client.name, "Anna Berger");
  assert.equal(cleared.inquiries[0].phone, "");
  assert.equal(verifyEvents(cleared.events).ok, true);
});

test("statuses replace the old not-booked button and render with an icon", () => {
  assert.equal(canonicalStatus("missed"), "progress");
  assert.equal(canonicalStatus("booked"), "booked");
  assert.equal(STATUS_LABEL.booked, "🟢 Записан");
  assert.equal(STATUS_LABEL.progress, "🟡 В обработке");
  assert.equal(STATUS_LABEL.declined, "🔴 Отклонён");
  const base = {
    name: "Anna",
    phone: "+491701112233",
    email: "anna@example.com",
    language: "de",
    contactLanguage: "de",
    categories: ["Schnitt"],
    hairLengthLabel: "Lang",
    date: "2026-12-08",
    time: "11:00",
    lines: [
      {
        category: "Schnitt",
        name: "Lang",
        priceText: "ab 63 €",
        open: false,
      },
    ],
    estimate: "ab 63 €",
    visitNo: 2,
  };
  for (const key of ["booked", "progress", "declined"]) {
    const rendered = renderInquiry(
      {
        ...base,
        statusLabel: STATUS_LABEL[key],
        statusActor: "@annab",
        statusWhen: "07.12.2026, 11:04 Uhr (Europe/Berlin)",
      },
      new Date("2026-12-07T09:30:00Z"),
    );
    assert.match(rendered.text, new RegExp(STATUS_LABEL[key]));
    assert.match(rendered.text, /Bekannter Gast, Anfrage 2/);
    assert.doesNotMatch(rendered.text, /Treatwell/i);
  }
  const keyboard = inquiryKeyboard({
    origin: "https://theway.berlin",
    secret: "sekret",
    inquiryId: "abcd1234",
    record: base,
    chatId: "111",
  });
  const labels = keyboard.inline_keyboard.flat().map((button) => button.text);
  assert.deepEqual(labels.slice(0, 3), [
    "🟢 Записан",
    "🟡 В обработке",
    "🔴 Отклонён",
  ]);
  assert.equal(
    keyboard.inline_keyboard[1][0].callback_data,
    "st:abcd1234:progress",
  );
});

test("a legacy not-booked tap is stored as in progress", async () => {
  const seen = [];
  const repo = {
    setStatus: async (id, status, actor) => {
      seen.push({ id, status, actor });
      return id;
    },
    getInquiry: async () => ({
      id: "abcd1234",
      name: "Anna",
      phone: "+491701112233",
      email: "anna@example.com",
      language: "de",
      contactLanguage: "de",
      categories: ["Schnitt"],
      hairLengthLabel: "Lang",
      date: "2026-12-08",
      time: "11:00",
      lines: [],
      estimate: "ab 63 €",
      createdAt: "2026-12-07T08:00:00.000Z",
      anonymised: false,
      visitNo: 1,
    }),
    listMessages: async () => [{ chatId: "111", messageId: 9 }],
  };
  const bodies = [];
  const urls = [];
  await handleCallback(
    {
      id: "cb",
      data: "st:abcd1234:missed",
      from: { id: 111, username: "annab" },
      message: { chat: { id: 111 }, message_id: 9 },
    },
    {
      env: { TELEGRAM_BOT_TOKEN: "token", TELEGRAM_CHAT_ID: "111" },
      fetchImpl: async (url, options) => {
        urls.push(String(url));
        bodies.push(JSON.parse(options.body));
        return Response.json({ ok: true });
      },
      repo,
    },
  );
  assert.equal(seen[0].status, "progress");
  assert.equal(seen[0].actor, "@annab");
  assert.ok(
    bodies.some((body) => String(body.text || "").includes("🟡 В обработке")),
  );
  const answered = urls.findIndex((url) => url.includes("answerCallbackQuery"));
  const edited = urls.findIndex((url) => url.includes("editMessageText"));
  assert.ok(answered !== -1 && edited !== -1 && answered < edited);
});

test("a confirmation without + does not delete", async () => {
  let taken = 0;
  await handleCallback(
    {
      id: "cb",
      data: "dy:abcd1234",
      from: { id: 222, username: "lena" },
      message: { chat: { id: 222 }, message_id: 3 },
    },
    {
      env: { TELEGRAM_BOT_TOKEN: "token", TELEGRAM_CHAT_ID: "111" },
      fetchImpl: async () => Response.json({ ok: true }),
      repo: {
        canDeleteChat: async () => false,
        takePending: async () => {
          taken += 1;
          return { kind: "delete", targetId: "c1" };
        },
        eraseClient: async () => {
          throw new Error("should not erase");
        },
      },
    },
  );
  assert.equal(taken, 0);
});

test("delete waits for the confirmation button", async () => {
  const pending = [];
  let erased = 0;
  const profile = {
    client: person(),
    inquiries: [
      {
        id: "abcd1234",
        anonymised: false,
        lines: [],
        createdAt: "2026-12-01T00:00:00.000Z",
      },
    ],
  };
  const result = await handleStaffCommand({
    command: { name: "delete", arg: "+49 170 1112233" },
    chatId: "111",
    actor: "@ed",
    isAdmin: true,
    staff: true,
    plus: true,
    repo: {
      configured: true,
      searchClients: async () => [profile.client],
      clientProfile: async () => profile,
      createPending: async (row) => {
        pending.push(row);
        return "token123";
      },
      eraseClient: async () => {
        erased += 1;
      },
    },
  });
  assert.equal(erased, 0);
  assert.equal(pending[0].kind, "delete");
  assert.match(result.text, /Kunde löschen: Anna Berger/);
  assert.equal(
    result.markup.inline_keyboard[0][0].callback_data,
    "dy:token123",
  );

  const refused = await handleStaffCommand({
    command: { name: "clear", arg: "abcd1234" },
    chatId: "333",
    actor: "@annab",
    isAdmin: false,
    staff: true,
    plus: false,
    repo: { configured: true, searchClients: async () => [] },
  });
  assert.match(refused.text, /\/grant/);
});

test("stats count clients, a period, outcomes and repeat guests", () => {
  assert.equal(retentionMonths({ INQUIRY_RETENTION_MONTHS: "12" }), 0);
  const now = new Date("2026-12-06T22:30:00.000Z");
  const month = parsePeriod("", now);
  assert.equal(month.from.toISOString(), "2026-11-30T23:00:00.000Z");
  assert.equal(parsePeriod("gestern", now), null);
  assert.equal(parsePeriod("30d", now).label, "30 Tage");
  const report = summarise({
    clientCount: 3,
    from: month.from.getTime(),
    to: month.to.getTime(),
    inquiries: [
      {
        clientId: "a",
        createdAt: "2026-12-02T10:00:00.000Z",
        status: "booked",
        clientDeleted: false,
      },
      {
        clientId: "a",
        createdAt: "2026-11-02T10:00:00.000Z",
        status: "declined",
        clientDeleted: false,
      },
      {
        clientId: "b",
        createdAt: "2026-12-03T10:00:00.000Z",
        status: "missed",
        clientDeleted: false,
      },
      {
        clientId: "c",
        createdAt: "2026-12-04T10:00:00.000Z",
        status: "declined",
        clientDeleted: false,
      },
    ],
  });
  assert.deepEqual(report, {
    clients: 3,
    inquiries: 3,
    booked: 1,
    progress: 1,
    declined: 1,
    repeat: 1,
  });
});

test("help lists every command in groups, and the menu is scoped", async () => {
  const full = helpText({ role: "admin" });
  for (const title of [
    "Kundenarbeit",
    "Statistik",
    "Team und Whitelist",
    "Löschrecht",
    "Entwickler",
  ]) {
    assert.ok(full.includes(title), title);
  }
  for (const command of COMMANDS) {
    assert.match(full, new RegExp(`/${command.name}\\b`));
  }
  assert.ok(full.indexOf("Kundenarbeit") < full.indexOf("Statistik"));
  assert.ok(full.indexOf("Statistik") < full.indexOf("Team und Whitelist"));
  assert.ok(full.indexOf("Team und Whitelist") < full.indexOf("Löschrecht"));
  assert.ok(full.indexOf("Löschrecht") < full.indexOf("Entwickler"));
  assert.match(full, /\/verify/);
  assert.match(full, /\/history/);
  const pub = helpText({ role: "public" });
  assert.match(pub, /\/start/);
  assert.doesNotMatch(pub, /\/grant/);
  assert.equal(parseCommand("/client Anna Berger").arg, "Anna Berger");
  assert.equal(parseCommand("/nope"), null);

  const names = (role, canDelete) =>
    menuCommands({ role, canDelete }).map((command) => command.command);
  assert.deepEqual(names("public"), ["start", "help"]);
  const staff = names("staff", false);
  assert.ok(staff.includes("client"));
  assert.ok(staff.includes("stats"));
  assert.ok(staff.includes("history"));
  assert.equal(staff.includes("delete"), false);
  assert.equal(staff.includes("add"), false);
  assert.equal(staff.includes("verify"), false);
  assert.equal(staff.includes("grant"), false);
  const plus = names("staff", true);
  assert.ok(plus.includes("delete"));
  assert.ok(plus.includes("clear"));
  assert.ok(plus.includes("add"));
  assert.equal(plus.includes("remove"), false);
  assert.equal(plus.includes("verify"), false);
  const admin = names("admin");
  assert.ok(admin.includes("verify"));
  assert.ok(admin.includes("grant"));
  assert.ok(admin.includes("add"));
  assert.ok(admin.includes("purge"));
  assert.ok(admin.includes("message"));
  assert.ok(admin.includes("info"));
  assert.equal(staff.includes("message"), false);
  assert.equal(staff.includes("info"), false);
  assert.equal(plus.includes("message"), false);
  assert.equal(plus.includes("info"), false);
  assert.equal(admin.includes("all"), false);
  assert.equal(staff.includes("purge"), false);
  assert.equal(plus.includes("purge"), false);

  const calls = [];
  await syncBotCommands({
    fetchImpl: async (url, options) => {
      calls.push({ url, body: JSON.parse(options.body) });
      return Response.json({ ok: true });
    },
    token: "token",
    adminChatId: "111",
    users: {
      annab: { chatId: "333", subscribed: true, canDelete: true },
      lena: { chatId: "444", subscribed: true, canDelete: false },
      idle: { chatId: "555", subscribed: false, canDelete: false },
    },
  });
  const scopeOf = (body) =>
    body.scope?.type + ":" + (body.scope?.chat_id || "");
  const byScope = Object.fromEntries(
    calls.map((call) => [scopeOf(call.body), call]),
  );
  assert.deepEqual(
    byScope["default:"].body.commands.map((command) => command.command),
    ["start", "help"],
  );
  assert.ok(
    byScope["chat:111"].body.commands.some(
      (command) => command.command === "verify",
    ),
  );
  assert.ok(
    byScope["chat:111"].body.commands.some(
      (command) => command.command === "purge",
    ),
  );
  assert.equal(
    byScope["chat:333"].body.commands.some(
      (command) => command.command === "purge",
    ),
    false,
  );
  assert.equal(
    byScope["default:"].body.commands.some(
      (command) => command.command === "purge",
    ),
    false,
  );
  assert.ok(
    byScope["chat:333"].body.commands.some(
      (command) => command.command === "delete",
    ),
  );
  assert.equal(
    byScope["chat:444"].body.commands.some(
      (command) => command.command === "delete",
    ),
    false,
  );
  assert.match(byScope["chat:555"].url, /deleteMyCommands/);
});

test("the checked-in sql matches the migration the server runs", () => {
  const file = readFileSync(
    new URL("../db/002_clients.sql", import.meta.url),
    "utf8",
  );
  const norm = (value) => value.replace(/\s+/g, " ").trim();
  const body = norm(file);
  for (const statement of CRM_SCHEMA) {
    assert.equal(body.includes(norm(statement)), true, statement.slice(0, 60));
  }
  assert.equal(body.includes(norm(VISIT_SQL)), true);
  assert.match(file, /status = 'progress' WHERE status = 'missed'/);
  const aliases = readFileSync(
    new URL("../db/003_client_aliases.sql", import.meta.url),
    "utf8",
  );
  const aliasBody = norm(aliases);
  for (const statement of ALIAS_SCHEMA) {
    assert.equal(
      aliasBody.includes(norm(statement)),
      true,
      statement.slice(0, 60),
    );
  }
});

function migrationSql({ missing = false, version = null, pending = {} } = {}) {
  const calls = [];
  const sql = (strings) => {
    const text = strings.join("?");
    calls.push(text);
    if (text.includes("SELECT") && text.includes("FROM app_meta")) {
      if (missing) {
        const error = new Error('relation "app_meta" does not exist');
        error.code = "42P01";
        return Promise.reject(error);
      }
      return Promise.resolve(
        version == null ? [] : [{ value: String(version) }],
      );
    }
    if (text.includes("need_clients")) {
      return Promise.resolve([
        {
          need_clients: Boolean(pending.clients),
          need_aliases: Boolean(pending.aliases),
        },
      ]);
    }
    return Promise.resolve([]);
  };
  sql.query = (text) => {
    calls.push(text);
    return Promise.resolve([]);
  };
  sql.transaction = async (queries) => {
    calls.push(`batch:${queries.length}`);
    for (const query of queries) await query;
    return [];
  };
  sql.calls = calls;
  return sql;
}

test("schema setup is skipped once the version marker is current", async () => {
  const sql = migrationSql({ version: 1 });
  await migrateSchema(sql);
  assert.equal(
    sql.calls.some((call) => String(call).startsWith("batch:")),
    false,
  );
  assert.equal(
    sql.calls.some((call) => String(call).includes("need_clients")),
    false,
  );
});

test("schema setup batches DDL and skips a finished backfill", async () => {
  const sql = migrationSql({ missing: true });
  await migrateSchema(sql);
  const batch = sql.calls.find((call) => String(call).startsWith("batch:"));
  const count = Number(String(batch).slice("batch:".length));
  assert.ok(count >= 19);
  assert.equal(
    sql.calls.filter((call) => String(call).includes("app_meta")).length > 0,
    true,
  );
  assert.equal(
    sql.calls.some((call) => String(call).includes("ROW_NUMBER")),
    false,
  );
});

test("schema setup still backfills clients that were never linked", async () => {
  const sql = migrationSql({ missing: true, pending: { clients: true } });
  await migrateSchema(sql);
  assert.equal(
    sql.calls.some((call) => String(call).includes("ROW_NUMBER")),
    true,
  );
});

test("an unchanged menu snapshot does not call Telegram", async () => {
  invalidateBotCommands();
  const users = {
    annab: { chatId: "333", subscribed: true, canDelete: false },
  };
  const env = { TELEGRAM_BOT_TOKEN: "token", TELEGRAM_CHAT_ID: "111" };
  const key = commandSnapshot("111", users, adminAppUrl(env));
  let calls = 0;
  await syncMenuFromStore({
    fetchImpl: async () => {
      calls += 1;
      return Response.json({ ok: true });
    },
    env,
    store: {
      read: async () => ({ users }),
      meta: async () => key,
    },
  });
  assert.equal(calls, 0);
  assert.equal(menuCacheWarm(), true);
  invalidateBotCommands();
});
