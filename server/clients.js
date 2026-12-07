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
    .replace(/[^a-z0-9\s]/g, " ")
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

export function matchClient(candidates, incoming) {
  const pool = (candidates || []).filter(
    (client) => client && !client.deletedAt,
  );

  if (incoming.phoneKey) {
    const hits = pool
      .filter(
        (client) => client.phoneKey && client.phoneKey === incoming.phoneKey,
      )
      .sort(byAge);
    if (hits.length) return { client: hits[0], via: "phone" };
  }

  if (incoming.emailKey) {
    const hits = pool
      .filter(
        (client) =>
          client.emailKey &&
          client.emailKey === incoming.emailKey &&
          !phonesConflict(client, incoming),
      )
      .sort(byAge);
    if (hits.length === 1) return { client: hits[0], via: "email" };
    if (hits.length > 1) {
      const named = hits.filter((client) => sameStrongName(client, incoming));
      if (named.length === 1) return { client: named[0], via: "name-email" };
      return null;
    }
  }

  if (strongName(incoming.nameKey)) {
    const hits = pool.filter((client) => {
      if (!sameStrongName(client, incoming)) return false;
      if (
        incoming.phoneKey &&
        phoneSupports(client.phoneKey, incoming.phoneKey)
      ) {
        return true;
      }
      return Boolean(
        incoming.emailKey &&
          client.emailKey === incoming.emailKey &&
          !phonesConflict(client, incoming),
      );
    });
    if (hits.length === 1) return { client: hits[0], via: "name-contact" };
  }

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
