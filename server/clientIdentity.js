import { GENESIS, sealEvent } from "./chain.js";
import { contactKeys } from "./clients.js";
import { foldAliases } from "./clients.js";

function byCreated(a, b) {
  const time = String(a.createdAt || "").localeCompare(
    String(b.createdAt || ""),
  );
  if (time) return time;
  return String(a.id).localeCompare(String(b.id));
}

export function assignVisitNumbers(inquiries) {
  const groups = new Map();
  for (const inquiry of inquiries) {
    if (!inquiry.clientId) continue;
    const list = groups.get(inquiry.clientId) || [];
    list.push(inquiry);
    groups.set(inquiry.clientId, list);
  }
  for (const list of groups.values()) {
    list.sort(byCreated);
    list.forEach((inquiry, index) => {
      inquiry.visitNo = index + 1;
    });
  }
  return inquiries;
}

export function profileFromInquiries(inquiries) {
  const rows = [];
  for (const inquiry of inquiries || []) {
    if (inquiry.anonymised) continue;
    const at = inquiry.createdAt || "";
    const keys = contactKeys(inquiry);
    if (keys.nameKey && keys.name) {
      rows.push({
        kind: "name",
        key: keys.nameKey,
        value: keys.name,
        seenAt: at,
      });
    }
    if (keys.phoneKey && keys.phone) {
      rows.push({
        kind: "phone",
        key: keys.phoneKey,
        value: keys.phone,
        seenAt: at,
      });
    }
    if (keys.emailKey && keys.email) {
      rows.push({
        kind: "email",
        key: keys.emailKey,
        value: keys.email,
        seenAt: at,
      });
    }
  }
  const aliases = foldAliases([], rows);
  const earliest = (kind) =>
    aliases
      .filter((alias) => alias.kind === kind)
      .sort((a, b) =>
        String(a.firstSeen).localeCompare(String(b.firstSeen)),
      )[0];
  const name = earliest("name");
  const phone = earliest("phone");
  const email = earliest("email");
  return {
    name: name?.value || "",
    phone: phone?.value || "",
    email: email?.value || "",
    phoneKey: phone?.key || "",
    emailKey: email?.key || "",
    nameKey: name?.key || "",
    aliases,
  };
}

function thirdPartyKeys(clients, sourceId, targetId) {
  const owned = new Map();
  for (const client of clients) {
    if (!client || client.deletedAt) continue;
    if (client.id === sourceId || client.id === targetId) continue;
    const claim = (kind, key) => {
      if (!key) return;
      const id = `${kind}:${key}`;
      if (!owned.has(id)) owned.set(id, client.id);
    };
    claim("phone", client.phoneKey);
    claim("email", client.emailKey);
    for (const alias of client.aliases || []) {
      if (alias.kind === "phone" || alias.kind === "email") {
        claim(alias.kind, alias.key);
      }
    }
  }
  return owned;
}

function dropOwned(profile, owned) {
  const skipped = [];
  const aliases = (profile.aliases || []).filter((alias) => {
    if (alias.kind !== "phone" && alias.kind !== "email") return true;
    const owner = owned.get(`${alias.kind}:${alias.key}`);
    if (!owner) return true;
    skipped.push({ kind: alias.kind, key: alias.key, owner });
    return false;
  });
  const phone = aliases.find(
    (alias) => alias.kind === "phone" && alias.key === profile.phoneKey,
  )
    ? profile
    : null;
  const email = aliases.find(
    (alias) => alias.kind === "email" && alias.key === profile.emailKey,
  )
    ? profile
    : null;
  const nextPhone = phone
    ? { phone: profile.phone, phoneKey: profile.phoneKey }
    : aliases.find((alias) => alias.kind === "phone") || { value: "", key: "" };
  const nextEmail = email
    ? { email: profile.email, emailKey: profile.emailKey }
    : aliases.find((alias) => alias.kind === "email") || { value: "", key: "" };
  return {
    profile: {
      ...profile,
      phone: phone ? profile.phone : nextPhone.value || "",
      phoneKey: phone ? profile.phoneKey : nextPhone.key || "",
      email: email ? profile.email : nextEmail.value || "",
      emailKey: email ? profile.emailKey : nextEmail.key || "",
      aliases,
    },
    skipped,
  };
}

function blankClient(client, at) {
  return {
    ...client,
    name: "",
    phone: "",
    email: "",
    phoneKey: "",
    emailKey: "",
    nameKey: "",
    aliases: [],
    deletedAt: at,
  };
}

export function planMerge(state, { sourceId, targetId, at }) {
  if (!sourceId || !targetId || sourceId === targetId) {
    return { ok: false, error: "same" };
  }
  const source = (state.clients || []).find(
    (client) => client.id === sourceId && !client.deletedAt,
  );
  const target = (state.clients || []).find(
    (client) => client.id === targetId && !client.deletedAt,
  );
  if (!source || !target) return { ok: false, error: "missing" };

  const inquiries = (state.inquiries || []).map((inquiry) => ({ ...inquiry }));
  const moved = [];
  for (const inquiry of inquiries) {
    if (inquiry.clientId === sourceId) {
      inquiry.clientId = targetId;
      moved.push(inquiry.id);
    }
  }
  assignVisitNumbers(inquiries);

  const owned = thirdPartyKeys(state.clients, sourceId, targetId);
  const built = profileFromInquiries(
    inquiries.filter((inquiry) => inquiry.clientId === targetId),
  );
  const { profile, skipped } = dropOwned(built, owned);
  const clients = (state.clients || []).map((client) => {
    if (client.id === targetId) return { ...client, ...profile, deletedAt: "" };
    if (client.id === sourceId) return blankClient(client, at);
    return client;
  });
  const logs = moved.map((inquiryId) => ({
    inquiryId,
    type: "merged",
    payload: { fromClientId: sourceId, intoClientId: targetId },
  }));
  return { ok: true, clients, inquiries, logs, skipped };
}

export function planSplit(state, { clientId, inquiryIds, newClientId, at }) {
  const ids = [...new Set((inquiryIds || []).filter(Boolean))];
  if (!newClientId || newClientId === clientId) {
    return { ok: false, error: "same" };
  }
  if (!ids.length) return { ok: false, error: "empty" };
  const client = (state.clients || []).find(
    (row) => row.id === clientId && !row.deletedAt,
  );
  if (!client) return { ok: false, error: "missing" };
  const owned = (state.inquiries || []).filter(
    (inquiry) => inquiry.clientId === clientId,
  );
  if (!ids.every((id) => owned.some((inquiry) => inquiry.id === id))) {
    return { ok: false, error: "foreign" };
  }
  if (ids.length >= owned.length) return { ok: false, error: "keep_one" };

  const inquiries = (state.inquiries || []).map((inquiry) => ({ ...inquiry }));
  for (const inquiry of inquiries) {
    if (ids.includes(inquiry.id)) inquiry.clientId = newClientId;
  }
  assignVisitNumbers(inquiries);
  const stay = profileFromInquiries(
    inquiries.filter((inquiry) => inquiry.clientId === clientId),
  );
  const next = profileFromInquiries(
    inquiries.filter((inquiry) => inquiry.clientId === newClientId),
  );
  const clients = (state.clients || []).map((row) =>
    row.id === clientId ? { ...row, ...stay, deletedAt: "" } : row,
  );
  clients.push({
    id: newClientId,
    createdAt: at,
    deletedAt: "",
    ...next,
  });
  const logs = ids.map((inquiryId) => ({
    inquiryId,
    type: "split",
    payload: { fromClientId: clientId, intoClientId: newClientId },
  }));
  return { ok: true, clients, inquiries, logs };
}

export function sealIdentityLogs(events, logs, actor, at) {
  const next = (events || []).map((event) => ({ ...event }));
  let prev = next.length ? next[next.length - 1].eventHash : GENESIS;
  let seq = next.length ? Number(next[next.length - 1].seq) : 0;
  for (const log of logs || []) {
    seq += 1;
    const sealed = sealEvent(prev || GENESIS, seq, {
      inquiryId: log.inquiryId,
      type: log.type,
      actor,
      at,
      payload: log.payload,
    });
    next.push(sealed);
    prev = sealed.eventHash;
  }
  return next;
}
