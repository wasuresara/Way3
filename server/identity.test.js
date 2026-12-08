import assert from "node:assert/strict";
import test from "node:test";
import { verifyEvents, GENESIS, sealEvent } from "./chain.js";
import {
  contactKeys,
  foldAliases,
  matchClient,
  planAlternates,
} from "./clients.js";
import { planMerge, planSplit, sealIdentityLogs } from "./clientIdentity.js";
import { historyText } from "./historyText.js";

function client(overrides = {}) {
  const phone = overrides.phone ?? "+49 170 1112233";
  const email = overrides.email ?? "anna@example.com";
  const name = overrides.name ?? "Anna Berger";
  const keys = contactKeys({ name, phone, email });
  return {
    id: "a",
    createdAt: "2026-01-01T00:00:00.000Z",
    deletedAt: "",
    name,
    phone,
    email,
    ...keys,
    aliases: overrides.aliases || [],
    ...overrides,
    phoneKey: overrides.phoneKey ?? keys.phoneKey,
    emailKey: overrides.emailKey ?? keys.emailKey,
    nameKey: overrides.nameKey ?? keys.nameKey,
  };
}

function inquiry(overrides = {}) {
  return {
    id: "aaaa1111",
    clientId: "a",
    name: "Anna Berger",
    phone: "+49 170 1112233",
    email: "anna@example.com",
    createdAt: "2026-03-01T10:00:00.000Z",
    anonymised: false,
    status: "",
    ...overrides,
  };
}

test("a phone or email match joins even when the name differs", () => {
  const anna = client();
  const byPhone = matchClient(
    [anna],
    contactKeys({
      name: "Аня",
      phone: "0170 1112233",
      email: "new@example.com",
    }),
  );
  assert.equal(byPhone.via, "phone");
  assert.equal(byPhone.client.id, "a");
  assert.equal(byPhone.flag, undefined);

  const byEmail = matchClient(
    [client({ phone: "+49 151 0000000", email: "anna@example.com" })],
    contactKeys({
      name: "Other Person",
      phone: "",
      email: "Anna@Example.com",
    }),
  );
  assert.equal(byEmail.via, "email");

  const alternates = planAlternates(
    anna,
    contactKeys({
      name: "Аня Бергер",
      phone: "+49 170 1112233",
      email: "studio@example.com",
    }),
    "2026-06-01T00:00:00.000Z",
  );
  const names = alternates.filter((row) => row.kind === "name");
  assert.equal(names.length, 2);
  assert.ok(names.some((row) => row.value === "Аня Бергер"));
  assert.ok(names.some((row) => row.key === anna.nameKey));
  const addedMail = alternates.find((row) => row.key === "studio@example.com");
  assert.equal(addedMail.firstSeen, "2026-06-01T00:00:00.000Z");
  assert.equal(addedMail.lastSeen, "2026-06-01T00:00:00.000Z");
});

test("phone wins when email belongs to another client, and they are not merged", () => {
  const anna = client({
    id: "a",
    phone: "+49 170 1112233",
    email: "anna@example.com",
  });
  const marta = client({
    id: "b",
    name: "Marta Nowak",
    phone: "+49 160 2223344",
    email: "marta@example.com",
    createdAt: "2026-02-01T00:00:00.000Z",
  });
  const hit = matchClient(
    [marta, anna],
    contactKeys({
      name: "Anya",
      phone: "01701112233",
      email: "marta@example.com",
    }),
  );
  assert.equal(hit.client.id, "a");
  assert.equal(hit.via, "phone");
  assert.deepEqual(hit.flag, {
    code: "phone_over_email",
    otherClientId: "b",
  });

  const planned = planAlternates(
    anna,
    contactKeys({
      name: "Anya",
      phone: "+491701112233",
      email: "marta@example.com",
    }),
    "2026-07-01T00:00:00.000Z",
    { skipEmail: true },
  );
  assert.equal(
    planned.some((row) => row.key === "marta@example.com"),
    false,
  );
  assert.ok(planned.some((row) => row.kind === "name" && row.value === "Anya"));

  const again = matchClient(
    [
      {
        ...anna,
        aliases: planned.filter((row) => row.kind === "name"),
      },
      marta,
    ],
    contactKeys({ name: "Anya", phone: "+491701112233", email: "" }),
  );
  assert.equal(again.client.id, "a");
  assert.equal(marta.id, "b");
});

test("an alternate phone matches, and a shared inbox without one name does not", () => {
  const anna = client({
    aliases: [
      {
        kind: "phone",
        key: "491511112233",
        value: "+49 151 1112233",
      },
    ],
  });
  assert.equal(
    matchClient(
      [anna],
      contactKeys({ name: "Lisa", phone: "+49 151 1112233", email: "" }),
    ).client.id,
    "a",
  );

  const familyA = client({
    id: "a",
    name: "Anna Berger",
    phone: "+491111111111",
    email: "family@example.com",
  });
  const familyB = client({
    id: "b",
    name: "Lisa Berger",
    phone: "+492222222222",
    email: "family@example.com",
  });
  assert.equal(
    matchClient(
      [familyA, familyB],
      contactKeys({ name: "Guest", phone: "", email: "family@example.com" }),
    ),
    null,
  );
});

test("folding alternates is idempotent and keeps first and last seen", () => {
  const rows = [
    {
      kind: "name",
      key: "anna berger",
      value: "Anna Berger",
      seenAt: "2026-01-01T00:00:00.000Z",
    },
    {
      kind: "name",
      key: "anya",
      value: "Anya",
      seenAt: "2026-04-01T00:00:00.000Z",
    },
    {
      kind: "phone",
      key: "491701112233",
      value: "+49 170 1112233",
      seenAt: "2026-01-01T00:00:00.000Z",
    },
    {
      kind: "phone",
      key: "491701112233",
      value: "0170 1112233",
      seenAt: "2026-08-01T00:00:00.000Z",
    },
  ];
  const once = foldAliases([], rows);
  const twice = foldAliases(once, rows);
  assert.deepEqual(twice, once);
  const phone = once.find((row) => row.kind === "phone");
  assert.equal(phone.firstSeen, "2026-01-01T00:00:00.000Z");
  assert.equal(phone.lastSeen, "2026-08-01T00:00:00.000Z");
  assert.equal(phone.value, "0170 1112233");
  assert.equal(once.filter((row) => row.kind === "name").length, 2);
});

test("merge moves inquiries, logs the chain, and does not absorb a third client", () => {
  const created = sealEvent(GENESIS, 1, {
    inquiryId: "bbbb2222",
    type: "created",
    actor: "client",
    at: "2026-05-01T00:00:00.000Z",
    payload: {},
  });
  const state = {
    clients: [
      client({ id: "a" }),
      client({
        id: "b",
        name: "Marta Nowak",
        phone: "+49 160 2223344",
        email: "marta@example.com",
      }),
      client({
        id: "c",
        name: "Other Guest",
        phone: "+49 151 9998877",
        email: "other@example.com",
      }),
    ],
    inquiries: [
      inquiry({ id: "aaaa1111", clientId: "a" }),
      inquiry({
        id: "bbbb2222",
        clientId: "b",
        name: "Marta Nowak",
        phone: "+49 160 2223344",
        email: "marta@example.com",
        createdAt: "2026-05-02T00:00:00.000Z",
      }),
      inquiry({
        id: "cccc3333",
        clientId: "c",
        name: "Other Guest",
        phone: "+49 151 9998877",
        email: "other@example.com",
        createdAt: "2026-05-03T00:00:00.000Z",
      }),
    ],
    events: [created],
  };
  const plan = planMerge(state, {
    sourceId: "b",
    targetId: "a",
    at: "2026-06-01T00:00:00.000Z",
  });
  assert.equal(plan.ok, true);
  assert.equal(
    plan.inquiries.find((row) => row.id === "bbbb2222").clientId,
    "a",
  );
  assert.equal(
    plan.inquiries.find((row) => row.id === "cccc3333").clientId,
    "c",
  );
  const source = plan.clients.find((row) => row.id === "b");
  assert.equal(source.deletedAt, "2026-06-01T00:00:00.000Z");
  assert.equal(source.phoneKey, "");
  assert.deepEqual(source.aliases, []);
  const target = plan.clients.find((row) => row.id === "a");
  assert.ok(target.aliases.some((row) => row.value === "Marta Nowak"));
  assert.equal(
    target.aliases.some((row) => row.key === "491519998877"),
    false,
  );
  assert.equal(plan.logs[0].type, "merged");
  assert.equal(plan.logs[0].payload.fromClientId, "b");
  const events = sealIdentityLogs(
    state.events,
    plan.logs,
    "@ed",
    "2026-06-01T00:00:00.000Z",
  );
  assert.equal(verifyEvents(events).ok, true);
  assert.equal(events.at(-1).type, "merged");
  assert.equal(planMerge(state, { sourceId: "a", targetId: "a" }).ok, false);
});

test("split peels inquiries into a new client and refuses to take every inquiry", () => {
  const state = {
    clients: [client({ id: "a" })],
    inquiries: [
      inquiry({ id: "aaaa1111", createdAt: "2026-03-01T00:00:00.000Z" }),
      inquiry({
        id: "bbbb2222",
        name: "Аня",
        phone: "+49 151 1112233",
        email: "anya@example.com",
        createdAt: "2026-04-01T00:00:00.000Z",
      }),
    ],
    events: [],
  };
  const refused = planSplit(state, {
    clientId: "a",
    inquiryIds: ["aaaa1111", "bbbb2222"],
    newClientId: "n1",
    at: "2026-06-01T00:00:00.000Z",
  });
  assert.equal(refused.error, "keep_one");

  const plan = planSplit(state, {
    clientId: "a",
    inquiryIds: ["bbbb2222"],
    newClientId: "n1",
    at: "2026-06-01T00:00:00.000Z",
  });
  assert.equal(plan.ok, true);
  assert.equal(
    plan.inquiries.find((row) => row.id === "bbbb2222").clientId,
    "n1",
  );
  assert.equal(
    plan.inquiries.find((row) => row.id === "aaaa1111").clientId,
    "a",
  );
  const created = plan.clients.find((row) => row.id === "n1");
  assert.equal(created.name, "Аня");
  assert.equal(created.phoneKey, "491511112233");
  const stay = plan.clients.find((row) => row.id === "a");
  assert.equal(stay.emailKey, "anna@example.com");
  assert.equal(
    stay.aliases.some((row) => row.key === "491511112233"),
    false,
  );
  const events = sealIdentityLogs(
    [],
    plan.logs,
    "@ed",
    "2026-06-01T00:00:00.000Z",
  );
  assert.equal(verifyEvents(events).ok, true);
  assert.equal(events[0].type, "split");
  assert.equal(events[0].seq, 1);
});

test("history numbers steps inside one inquiry, not the global sequence", () => {
  const text = historyText("abcd1234", [
    {
      seq: 17,
      at: "2026-12-01T09:00:00.000Z",
      type: "created",
      actor: "client",
      payload: {},
    },
    {
      seq: 18,
      at: "2026-12-01T10:00:00.000Z",
      type: "status",
      actor: "@ed",
      payload: { status: "booked" },
    },
    {
      seq: 19,
      at: "2026-12-01T11:00:00.000Z",
      type: "status",
      actor: "@ed",
      payload: { status: "progress" },
    },
  ]);
  assert.match(text, /^1\. /m);
  assert.match(text, /^2\. /m);
  assert.match(text, /^3\. /m);
  assert.doesNotMatch(text, /\b17\./);
  assert.match(text, /🟢 Записан/);
});
