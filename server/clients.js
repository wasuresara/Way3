// Matching inquiries to one client. Phone is the strong key, then email,
// then a full name plus a contact that agrees. A name on its own never merges.

export function phoneKey(value) {
  let raw = String(value ?? "").trim();
  if (!raw) return "";
  raw = raw.replace(/[^\d+]/g, "");
  if (raw.startsWith("00")) raw = `+${raw.slice(2)}`;
  const digits = (raw.startsWith("+") ? raw.slice(1) : raw).replace(/\D/g, "");
  if (!digits) return "";
  if (raw.startsWith("+")) {
    if (digits.length < 8 || digits.length > 15) return "";
    return digits;
  }
  if (digits.startsWith("0")) {
    const national = digits.replace(/^0+/, "");
    if (national.length < 7 || national.length > 15) return "";
    return `49${national}`;
  }
  if (digits.length < 8 || digits.length > 15) return "";
  return digits;
}

export function emailKey(value) {
  const email = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!email || email.length > 200) return "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "";
  return email;
}

export function nameKey(value) {
  return String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/ß/g, "ss")
    .replace(/ä/g, "ae")
    .replace(/ö/g, "oe")
    .replace(/ü/g, "ue")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function strongName(value) {
  const parts = String(value || "")
    .split(" ")
    .filter(Boolean);
  return parts.length >= 2 && parts.every((part) => part.length >= 2);
}

export function phoneSupports(left, right) {
  if (!left || !right) return false;
  if (left === right) return true;
  const [shorter, longer] =
    left.length <= right.length ? [left, right] : [right, left];
  return (
    shorter.length >= 8 &&
    longer.endsWith(shorter) &&
    longer.length - shorter.length <= 4
  );
}

export function phonesConflict(client, incoming) {
  if (!client?.phoneKey || !incoming?.phoneKey) return false;
  return !phoneSupports(client.phoneKey, incoming.phoneKey);
}

function byAge(a, b) {
  const time = String(a.createdAt || "").localeCompare(
    String(b.createdAt || ""),
  );
  if (time) return time;
  return String(a.id).localeCompare(String(b.id));
}

function sameStrongName(client, incoming) {
  return Boolean(
    incoming.nameKey &&
      client.nameKey &&
      client.nameKey === incoming.nameKey &&
      strongName(incoming.nameKey),
  );
}

export function aliasKeys(client, kind) {
  const keys = new Set();
  if (kind === "phone" && client?.phoneKey) keys.add(client.phoneKey);
  if (kind === "email" && client?.emailKey) keys.add(client.emailKey);
  if (kind === "name" && client?.nameKey) keys.add(client.nameKey);
  for (const alias of client?.aliases || []) {
    if (alias?.kind === kind && alias.key) keys.add(alias.key);
  }
  return keys;
}

function exactPhone(client, phoneKey) {
  return Boolean(phoneKey) && aliasKeys(client, "phone").has(phoneKey);
}

function suffixPhone(client, phoneKey) {
  if (!phoneKey) return false;
  for (const key of aliasKeys(client, "phone")) {
    if (phoneSupports(key, phoneKey)) return true;
  }
  return false;
}

// A phone match or an email match joins the client even when the name
// differs. If the phone points at one client and the email at another,
// the phone wins and the two clients stay separate.
export function matchClient(candidates, incoming) {
  const pool = (candidates || []).filter(
    (client) => client && !client.deletedAt,
  );

  let phoneClient = null;
  if (incoming.phoneKey) {
    const exact = pool.filter((client) =>
      exactPhone(client, incoming.phoneKey),
    );
    exact.sort(byAge);
    if (exact.length) phoneClient = exact[0];
    else {
      const suffix = pool.filter((client) =>
        suffixPhone(client, incoming.phoneKey),
      );
      if (suffix.length === 1) phoneClient = suffix[0];
    }
  }

  const emailHits = incoming.emailKey
    ? pool
        .filter((client) => aliasKeys(client, "email").has(incoming.emailKey))
        .sort(byAge)
    : [];
  let emailClient = null;
  let emailVia = "email";
  if (emailHits.length === 1) emailClient = emailHits[0];
  else if (emailHits.length > 1) {
    const named = emailHits.filter((client) =>
      sameStrongName(client, incoming),
    );
    if (named.length === 1) {
      emailClient = named[0];
      emailVia = "name-email";
    }
  }

  if (phoneClient && emailClient && phoneClient.id !== emailClient.id) {
    return {
      client: phoneClient,
      via: "phone",
      flag: { code: "phone_over_email", otherClientId: emailClient.id },
    };
  }
  if (phoneClient) return { client: phoneClient, via: "phone" };
  if (emailClient) return { client: emailClient, via: emailVia };
  return null;
}

export function contactKeys(record) {
  return {
    name: String(record?.name || "").trim(),
    phone: String(record?.phone || "").trim(),
    email: String(record?.email || "").trim(),
    phoneKey: phoneKey(record?.phone),
    emailKey: emailKey(record?.email),
    nameKey: nameKey(record?.name),
  };
}

export function preferPhoneKey(current, incoming) {
  if (!incoming) return current || "";
  if (!current) return incoming;
  if (incoming.length > current.length && phoneSupports(current, incoming)) {
    return incoming;
  }
  return current;
}

export function aliasRowsFromRecord(record, seenAt) {
  const keys = contactKeys(record);
  const at = seenAt || "";
  const rows = [];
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
  return rows;
}

function earlier(left, right) {
  if (!left) return right || "";
  if (!right) return left;
  return left < right ? left : right;
}

function later(left, right) {
  if (!left) return right || "";
  if (!right) return left;
  return left > right ? left : right;
}

// Idempotent union of contact variants. The same key keeps the earliest
// first-seen date and the latest last-seen date and spelling.
export function foldAliases(existing, rows) {
  const map = new Map();
  const put = (row) => {
    if (!row?.kind || !row?.key) return;
    const id = `${row.kind}:${row.key}`;
    const first = row.firstSeen || row.seenAt || "";
    const last = row.lastSeen || row.seenAt || first;
    const found = map.get(id);
    if (!found) {
      map.set(id, {
        kind: row.kind,
        key: row.key,
        value: row.value || "",
        firstSeen: first,
        lastSeen: last,
      });
      return;
    }
    const nextLast = later(found.lastSeen, last);
    const value =
      last && (!found.lastSeen || last >= found.lastSeen)
        ? row.value || found.value
        : found.value;
    found.firstSeen = earlier(found.firstSeen, first);
    found.lastSeen = nextLast;
    found.value = value;
  };
  for (const row of existing || []) put(row);
  for (const row of rows || []) put(row);
  return [...map.values()];
}

export function planAlternates(client, incoming, seenAt, options = {}) {
  const rows = aliasRowsFromRecord(incoming, seenAt).filter(
    (row) => !(options.skipEmail && row.kind === "email"),
  );
  const prior = [];
  if (client?.nameKey && client?.name) {
    prior.push({
      kind: "name",
      key: client.nameKey,
      value: client.name,
      seenAt: client.createdAt || seenAt,
    });
  }
  if (client?.phoneKey && client?.phone) {
    prior.push({
      kind: "phone",
      key: client.phoneKey,
      value: client.phone,
      seenAt: client.createdAt || seenAt,
    });
  }
  if (client?.emailKey && client?.email) {
    prior.push({
      kind: "email",
      key: client.emailKey,
      value: client.email,
      seenAt: client.createdAt || seenAt,
    });
  }
  for (const alias of client?.aliases || []) {
    prior.push(alias);
  }
  const folded = foldAliases(prior, rows);
  const touched = new Set(rows.map((row) => `${row.kind}:${row.key}`));
  if (client?.nameKey) touched.add(`name:${client.nameKey}`);
  if (client?.phoneKey) touched.add(`phone:${client.phoneKey}`);
  if (client?.emailKey && !options.skipEmail) {
    touched.add(`email:${client.emailKey}`);
  }
  return folded.filter((row) => touched.has(`${row.kind}:${row.key}`));
}

export function mergedContact(client, incoming) {
  const phoneKeyNext = preferPhoneKey(client.phoneKey, incoming.phoneKey);
  const upgradePhone =
    Boolean(phoneKeyNext) &&
    phoneKeyNext === incoming.phoneKey &&
    phoneKeyNext !== client.phoneKey;
  const upgradeName =
    Boolean(incoming.nameKey) &&
    strongName(incoming.nameKey) &&
    !strongName(client.nameKey);
  return {
    name: upgradeName ? incoming.name : client.name || incoming.name,
    phone: upgradePhone
      ? incoming.phone || client.phone
      : client.phone || incoming.phone,
    email: client.email || incoming.email,
    phoneKey: phoneKeyNext,
    emailKey: client.emailKey || incoming.emailKey || "",
    nameKey: upgradeName
      ? incoming.nameKey
      : client.nameKey || incoming.nameKey || "",
  };
}
