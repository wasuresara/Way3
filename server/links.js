import { createHmac, timingSafeEqual } from "node:crypto";
import { dialablePhone } from "./inquiryFormat.js";

const KINDS = new Set(["call", "mail", "wa"]);

export function linkSecret(env) {
  return String(
    env.INQUIRY_LINK_SECRET || env.TELEGRAM_WEBHOOK_SECRET || "",
  ).trim();
}

export function signGo(secret, inquiryId, kind, chatId) {
  return createHmac("sha256", secret)
    .update(`${inquiryId}.${kind}.${chatId}`)
    .digest("hex")
    .slice(0, 32);
}

export function goUrl(origin, secret, inquiryId, kind, chatId) {
  const url = new URL("/api/go", origin);
  url.searchParams.set("i", inquiryId);
  url.searchParams.set("k", kind);
  url.searchParams.set("c", String(chatId));
  url.searchParams.set("s", signGo(secret, inquiryId, kind, chatId));
  return url.toString();
}

export function validGoSignature(secret, inquiryId, kind, chatId, signature) {
  if (
    !secret ||
    !KINDS.has(kind) ||
    !/^[a-f0-9]{8}$/.test(String(inquiryId || ""))
  ) {
    return false;
  }
  const expected = signGo(secret, inquiryId, kind, chatId);
  const given = String(signature || "");
  if (given.length !== expected.length) return false;
  return timingSafeEqual(Buffer.from(given), Buffer.from(expected));
}

export function whatsAppDigits(phone) {
  const dial = dialablePhone(phone);
  if (!dial) return "";
  if (dial.startsWith("+")) return dial.slice(1);
  if (dial.startsWith("0")) return `49${dial.slice(1)}`;
  return dial;
}

export function contactTarget(kind, record) {
  if (!record || record.anonymised) return "";
  if (kind === "mail") {
    return record.email ? `mailto:${record.email}` : "";
  }
  const digits = whatsAppDigits(record.phone);
  if (!digits) return "";
  if (kind === "call") return `tel:+${digits}`;
  if (kind === "wa") return `https://wa.me/${digits}`;
  return "";
}

export function requestOrigin(request, env) {
  const host =
    request?.headers?.get("x-forwarded-host") || request?.headers?.get("host");
  if (host) {
    const proto = request.headers.get("x-forwarded-proto") || "https";
    return `${proto}://${host.split(",")[0].trim()}`;
  }
  return String(env.PUBLIC_SITE_URL || "https://theway.berlin").replace(
    /\/$/,
    "",
  );
}
