export const CONSENT_KEY = "way-consent";
export const CONSENT_VERSION = 1;
export const CONSENT_MAX_AGE_MS = 365 * 24 * 60 * 60 * 1000;
export const CONSENT_OPEN_EVENT = "way-consent-open";
export const GTM_ID = "GTM-MW2S8GPR";

export function isAdminPath(pathname) {
  return pathname === "/admin" || pathname.startsWith("/admin/");
}

export function parseConsent(raw, now = Date.now()) {
  if (typeof raw !== "string" || !raw) return null;
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    return null;
  }
  if (
    !data ||
    data.v !== CONSENT_VERSION ||
    typeof data.updatedAt !== "string"
  ) {
    return null;
  }
  const updated = Date.parse(data.updatedAt);
  if (
    !Number.isFinite(updated) ||
    now - updated > CONSENT_MAX_AGE_MS ||
    updated > now + 60_000
  ) {
    return null;
  }
  return {
    necessary: true,
    statistics: data.statistics === true,
    marketing: data.marketing === true,
    updatedAt: data.updatedAt,
  };
}

export function serializeConsent(
  { statistics, marketing } = {},
  now = new Date(),
) {
  return JSON.stringify({
    v: CONSENT_VERSION,
    necessary: true,
    statistics: statistics === true,
    marketing: marketing === true,
    updatedAt: now.toISOString(),
  });
}

export function readConsent(
  storage = globalThis.localStorage,
  now = Date.now(),
) {
  try {
    return parseConsent(storage?.getItem(CONSENT_KEY), now);
  } catch {
    return null;
  }
}

export function loadGtm(doc = document) {
  if (doc.getElementById("way-gtm")) return;
  const script = doc.createElement("script");
  script.id = "way-gtm";
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtm.js?id=${GTM_ID}`;
  doc.head.appendChild(script);
}

export function updateGoogleConsent(choice) {
  const gtag = window.gtag;
  if (typeof gtag !== "function") return;
  const marketing = choice?.marketing === true;
  const statistics = choice?.statistics === true;
  gtag("consent", "update", {
    ad_storage: marketing ? "granted" : "denied",
    ad_user_data: marketing ? "granted" : "denied",
    ad_personalization: marketing ? "granted" : "denied",
    analytics_storage: statistics ? "granted" : "denied",
  });
}

export function applyConsent(choice) {
  if (isAdminPath(window.location.pathname)) return;
  updateGoogleConsent(choice);
  if (choice?.marketing === true) loadGtm();
}

export function applyStoredConsent() {
  if (typeof window === "undefined") return;
  const choice = readConsent();
  if (choice) applyConsent(choice);
}

export function commitConsent(choice) {
  const previous = readConsent();
  const scriptLoaded = Boolean(document.getElementById("way-gtm"));
  try {
    localStorage.setItem(CONSENT_KEY, serializeConsent(choice));
  } catch {
    // Private mode can block storage. The choice still applies for this page.
  }
  if (
    previous?.marketing === true &&
    choice?.marketing !== true &&
    scriptLoaded
  ) {
    window.location.reload();
    return;
  }
  applyConsent(choice);
}
