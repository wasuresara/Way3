import { priceSections } from "../Prices/pricesData.js";
import { pick, t } from "../../i18n.js";

// Hair-length layer for the inquiry form only. The public price list is unchanged.
// Euro amounts come from pricesData.js. A variant with cents === null is on the
// form so the salon can fill it in; no amount was invented for it.
//
// Length scale, taken from the haircut names in pricesData:
//   short  — bis zum Ohr
//   medium — bis zur Schulter ("schulterlang" in the barber list)
//   long   — bis zum Schulterblatt
//   extra  — ab Schulterblatt
//
// Mapped from the list, not guessed:
//   cut 1/2/3 short, cut 4 medium, cut 5 long, cut 6 extra, cut 7 any length
//   kids 1 short (ab 45 €), kids 2 medium AND long (one published "mittel/lang" price)
//   barber 2 short and 3 medium for cut + beard
//   barber 4 short and 5 medium for cut + beard + face wax
//   perm 1: one published "ab 120 €" for every length (the text says length and
//   density change the price; density has no prices, so there is no density choice)
//
// Left without a euro amount ("ab", owner to fill in):
//   kids extra long
//   barber cut+beard and cut+beard+wax at long and extra long
// Every other "ab" price (colour, wash, treatments, nails, …) stays a single
// starting price. The list does not split those by hair length.

export const HAIR_LENGTHS = [
  {
    id: "short",
    label: {
      de: "Kurz (bis zum Ohr)",
      en: "Short (up to the ear)",
      uk: "Коротке (до вуха)",
      ru: "Короткие (до уха)",
      pl: "Krótkie (do ucha)",
    },
  },
  {
    id: "medium",
    label: {
      de: "Mittel (bis zur Schulter)",
      en: "Medium (up to the shoulder)",
      uk: "Середнє (до плечей)",
      ru: "Средние (до плеч)",
      pl: "Średnie (do ramion)",
    },
  },
  {
    id: "long",
    label: {
      de: "Lang (bis zum Schulterblatt)",
      en: "Long (around the shoulder blade)",
      uk: "Довге (до лопатки)",
      ru: "Длинные (до лопатки)",
      pl: "Długie (do łopatki)",
    },
  },
  {
    id: "extra",
    label: {
      de: "Extra lang (ab Schulterblatt)",
      en: "Extra long (from the shoulder blade)",
      uk: "Дуже довге (від лопатки)",
      ru: "Очень длинные (от лопатки)",
      pl: "Bardzo długie (od łopatki)",
    },
  },
];

const LENGTH_IDS = HAIR_LENGTHS.map((item) => item.id);

// salonFacts.js hours: "Mo-Sa 10:00-19:00". Sunday is closed.
// 18:30 is the last wish-start so the visit begins before 19:00 close.
export const OPEN_MINUTES = 10 * 60;
export const CLOSE_MINUTES = 19 * 60;
export const SLOT_MINUTES = 30;
export const LAST_SLOT_MINUTES = CLOSE_MINUTES - SLOT_MINUTES;
export const MAX_DAYS_AHEAD = 183;
export const MAX_SERVICES = 6;

export const CONTACT_LANGUAGES = [
  { id: "de", label: "DE", flag: "🇩🇪", name: "Deutsch" },
  { id: "en", label: "EN", flag: "🇬🇧", name: "English" },
  { id: "uk", label: "UK", flag: "🇺🇦", name: "Українська" },
  { id: "ru", label: "RU", flag: "🇷🇺", name: "Русский" },
];

const CONTACT_IDS = CONTACT_LANGUAGES.map((item) => item.id);

export function defaultContactLanguage(siteLanguage) {
  return CONTACT_IDS.includes(siteLanguage) ? siteLanguage : "de";
}

const FROM = { de: "ab", en: "from", uk: "від", ru: "от", pl: "od" };
const ABOUT = {
  de: "ca.",
  en: "approx.",
  uk: "прибл.",
  ru: "прибл.",
  pl: "ok.",
};

export const OPEN_PRICE = {
  de: "ab · Preis folgt",
  en: "from · price to confirm",
  uk: "від · ціну уточнимо",
  ru: "от · цену уточним",
  pl: "od · cena do potwierdzenia",
};

const CHOOSE_LENGTH = {
  de: "nach Länge",
  en: "by length",
  uk: "за довжиною",
  ru: "по длине",
  pl: "wg długości",
};

const serviceIndex = new Map();
const sectionIndex = new Map();

for (const section of priceSections) {
  sectionIndex.set(section.key, section);
  for (const service of section.services) {
    serviceIndex.set(`${section.key}:${service.id}`, { section, service });
  }
}

function listed(sectionKey, serviceId) {
  const hit = serviceIndex.get(`${sectionKey}:${serviceId}`);
  if (!hit) throw new Error(`Missing price ${sectionKey}:${serviceId}`);
  return hit;
}

const CUT_LENGTH = {
  1: "short",
  2: "short",
  3: "short",
  4: "medium",
  5: "long",
  6: "extra",
};

const FAMILIES = [
  {
    id: "barber:cut-beard",
    sectionKey: "barber",
    label: {
      de: "Haarschnitt & Bart trimmen",
      en: "Haircut & beard trim",
      uk: "Стрижка і підрівнювання бороди",
      ru: "Стрижка и коррекция бороды",
      pl: "Strzyżenie i przycinanie brody",
    },
    variants: {
      short: { serviceId: 2 },
      medium: { serviceId: 3 },
      long: { serviceId: null },
      extra: { serviceId: null },
    },
  },
  {
    id: "barber:cut-wax",
    sectionKey: "barber",
    label: {
      de: "Haarschnitt, Bart trimmen & Gesichtswaxing",
      en: "Haircut, beard trim & face waxing",
      uk: "Стрижка, борода й депіляція обличчя",
      ru: "Стрижка, борода и депиляция лица",
      pl: "Strzyżenie, broda i depilacja twarzy",
    },
    variants: {
      short: { serviceId: 4 },
      medium: { serviceId: 5 },
      long: { serviceId: null },
      extra: { serviceId: null },
    },
  },
];

const KIDS = {
  id: "kids:cut",
  sectionKey: "kids",
  label: {
    de: "Kinderhaarschnitt bis 12 Jahre",
    en: "Children's haircut up to 12",
    uk: "Дитяча стрижка до 12 років",
    ru: "Детская стрижка до 12 лет",
    pl: "Strzyżenie dziecięce do 12 lat",
  },
  variants: {
    short: { serviceId: 1 },
    medium: { serviceId: 2 },
    // The list has one line, "mittel/lang", so long uses that same price.
    long: { serviceId: 2 },
    extra: { serviceId: null },
  },
};

const GROUPED_KEYS = new Set([
  "kids:1",
  "kids:2",
  "barber:2",
  "barber:3",
  "barber:4",
  "barber:5",
]);

function buildOfferings() {
  const offerings = [];

  for (const section of priceSections) {
    if (section.key === "kids") {
      offerings.push({
        id: KIDS.id,
        sectionKey: "kids",
        kind: "variant",
        requiresLength: true,
        label: KIDS.label,
        variants: KIDS.variants,
        sharedAb: false,
      });
      continue;
    }

    if (section.key === "perm") {
      offerings.push({
        id: "perm:1",
        sectionKey: "perm",
        kind: "variant",
        requiresLength: true,
        label: null,
        serviceId: 1,
        sharedAb: true,
        variants: Object.fromEntries(
          LENGTH_IDS.map((id) => [id, { serviceId: 1 }]),
        ),
      });
      continue;
    }

    for (const service of section.services) {
      const key = `${section.key}:${service.id}`;
      if (GROUPED_KEYS.has(key)) continue;

      if (section.key === "barber") {
        if (service.id === 1) offerings.push(plain(section.key, service.id));
        continue;
      }

      if (section.key === "cut") {
        const lengthId = CUT_LENGTH[service.id];
        offerings.push({
          id: key,
          sectionKey: "cut",
          kind: lengthId ? "length" : "plain",
          requiresLength: Boolean(lengthId),
          serviceId: service.id,
          lengths: lengthId ? [lengthId] : [],
          sharedAb: false,
        });
        continue;
      }

      offerings.push(plain(section.key, service.id));
    }

    if (section.key === "barber") {
      for (const family of FAMILIES) {
        offerings.push({
          id: family.id,
          sectionKey: "barber",
          kind: "variant",
          requiresLength: true,
          label: family.label,
          variants: family.variants,
          sharedAb: false,
        });
      }
      offerings.push(plain("barber", 6));
      offerings.push(plain("barber", 7));
    }
  }

  return offerings;
}

function plain(sectionKey, serviceId) {
  return {
    id: `${sectionKey}:${serviceId}`,
    sectionKey,
    kind: "plain",
    requiresLength: false,
    serviceId,
    lengths: [],
    sharedAb: false,
  };
}

export const offerings = buildOfferings();
const offeringById = new Map(offerings.map((item) => [item.id, item]));

export function categories() {
  return priceSections.map((section) => ({
    key: section.key,
    title: section.title,
  }));
}

export function categoryUsesLength(sectionKey) {
  return offerings.some(
    (item) => item.sectionKey === sectionKey && item.requiresLength,
  );
}

export function parseEuro(price) {
  const text = String(price ?? "");
  const from = /^(ab|from|від|от|od)\b/i.test(text.trim());
  const match = text.match(/(\d{1,4})(?:[.,](\d{1,2}))?/);
  if (!match) return { from: true, cents: null };
  const euros = Number(match[1]);
  const frac = match[2] ? match[2].padEnd(2, "0") : "00";
  return { from, cents: euros * 100 + Number(frac) };
}

export function formatMoney(cents, language, mode) {
  const prefix = (mode === "from" ? FROM : ABOUT)[language] ?? FROM.de;
  const euros = Math.floor(cents / 100);
  const rest = cents % 100;
  const sep = language === "en" ? "." : ",";
  const amount = rest
    ? `${euros}${sep}${String(rest).padStart(2, "0")}`
    : String(euros);
  if (language === "en") return `${prefix} €${amount}`;
  return `${prefix} ${amount} €`;
}

function lengthLabel(lengthId, language) {
  const item = HAIR_LENGTHS.find((entry) => entry.id === lengthId);
  return item ? t(language, item.label) : "";
}

function presentListed(offering, service, language, lengthId) {
  const parsed = parseEuro(service.price);
  const section = sectionIndex.get(offering.sectionKey);
  return {
    id: offering.id,
    available: true,
    pending: false,
    open: false,
    requiresLength: offering.requiresLength,
    sharedAb: Boolean(offering.sharedAb),
    category: t(language, section.title),
    name: pick(service, "service", language),
    lengthLabel: lengthId ? lengthLabel(lengthId, language) : "",
    priceText: pick(service, "price", language),
    cents: parsed.cents,
    from: parsed.from,
  };
}

export function present(id, lengthId, language) {
  const offering = offeringById.get(id);
  if (!offering) return null;
  const section = sectionIndex.get(offering.sectionKey);

  if (offering.kind === "plain") {
    const { service } = listed(offering.sectionKey, offering.serviceId);
    return {
      ...presentListed(offering, service, language, ""),
      category: t(language, section.title),
      requiresLength: false,
    };
  }

  if (offering.kind === "length") {
    if (!lengthId || !offering.lengths.includes(lengthId)) {
      return {
        id,
        available: false,
        pending: false,
        open: false,
        requiresLength: true,
        cents: null,
      };
    }
    const { service } = listed(offering.sectionKey, offering.serviceId);
    return {
      ...presentListed(offering, service, language, lengthId),
      category: t(language, section.title),
    };
  }

  if (!lengthId || !offering.variants[lengthId]) {
    return {
      id,
      available: true,
      pending: true,
      open: false,
      requiresLength: true,
      sharedAb: offering.sharedAb,
      category: t(language, section.title),
      name: offering.label
        ? t(language, offering.label)
        : pick(
            listed(offering.sectionKey, offering.serviceId).service,
            "service",
            language,
          ),
      lengthLabel: "",
      priceText: t(language, CHOOSE_LENGTH),
      cents: null,
      from: true,
    };
  }

  const variant = offering.variants[lengthId];
  if (!variant.serviceId) {
    return {
      id,
      available: true,
      pending: false,
      open: true,
      requiresLength: true,
      sharedAb: false,
      category: t(language, section.title),
      name: t(language, offering.label),
      lengthLabel: lengthLabel(lengthId, language),
      priceText: t(language, OPEN_PRICE),
      cents: null,
      from: true,
    };
  }

  const { service } = listed(offering.sectionKey, variant.serviceId);
  return {
    ...presentListed(offering, service, language, lengthId),
    category: t(language, section.title),
    requiresLength: true,
    sharedAb: offering.sharedAb,
  };
}

export function offeringsFor(sectionKey, lengthId) {
  return offerings.filter((item) => {
    if (item.sectionKey !== sectionKey) return false;
    if (item.kind === "length") {
      return Boolean(lengthId) && item.lengths.includes(lengthId);
    }
    return true;
  });
}

// Every service in the category, including length-specific cuts, before a
// length is chosen. The length step comes after the service.
export function menuFor(sectionKey) {
  return offerings
    .filter((item) => item.sectionKey === sectionKey)
    .map((item) => item.id);
}

export function lockedLength(id) {
  const offering = offeringById.get(id);
  if (!offering || offering.kind !== "length") return "";
  return offering.lengths[0] || "";
}

export function serviceNeedsLength(id) {
  return Boolean(offeringById.get(id)?.requiresLength);
}

export function presentMenu(id, lengthId, language) {
  const offering = offeringById.get(id);
  if (!offering) return null;
  if (offering.kind === "length") {
    const inherent = offering.lengths[0] || "";
    const use =
      lengthId && offering.lengths.includes(lengthId) ? lengthId : inherent;
    return present(id, use, language);
  }
  return present(id, lengthId, language);
}

export function offeringFits(id, lengthId) {
  const line = present(id, lengthId, "de");
  if (!line) return false;
  if (line.available === false) return false;
  return true;
}

export function quoteSelection(ids, lengthId, language) {
  const lines = [];
  for (const id of ids) {
    const line = present(id, lengthId, language);
    if (line?.available) lines.push(line);
  }

  let cents = 0;
  let priced = 0;
  let from = false;
  let open = 0;
  let pending = 0;
  for (const line of lines) {
    if (line.pending) pending += 1;
    else if (line.cents == null) open += 1;
    else {
      cents += line.cents;
      priced += 1;
      if (line.from) from = true;
    }
  }

  const modeFrom = from || open > 0;
  let label = "";
  if (priced === 0 && open > 0) label = t(language, OPEN_PRICE);
  else if (priced > 0) {
    label = formatMoney(cents, language, modeFrom ? "from" : "about");
  }

  return {
    lines,
    cents: priced ? cents : null,
    from: modeFrom,
    open,
    pending,
    label,
  };
}

export function berlinNow(date = new Date()) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  });
  const bag = {};
  for (const part of fmt.formatToParts(date)) bag[part.type] = part.value;
  const hour = Number(bag.hour);
  return {
    date: `${bag.year}-${bag.month}-${bag.day}`,
    minutes: (hour === 24 ? 0 : hour) * 60 + Number(bag.minute),
    sunday: bag.weekday === "Sun",
  };
}

export function isSunday(isoDate) {
  const [year, month, day] = String(isoDate).split("-").map(Number);
  if (!year || !month || !day) return false;
  const noon = new Date(Date.UTC(year, month - 1, day, 10, 0, 0));
  const weekday = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Europe/Berlin",
    weekday: "short",
  }).format(noon);
  return weekday === "Sun";
}

function pad(value) {
  return String(value).padStart(2, "0");
}

export function minutesToTime(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

export function timeSlots() {
  const slots = [];
  for (
    let minutes = OPEN_MINUTES;
    minutes <= LAST_SLOT_MINUTES;
    minutes += SLOT_MINUTES
  ) {
    slots.push(minutesToTime(minutes));
  }
  return slots;
}

export function addDays(isoDate, days) {
  const [year, month, day] = isoDate.split("-").map(Number);
  const next = new Date(Date.UTC(year, month - 1, day + days));
  return `${next.getUTCFullYear()}-${pad(next.getUTCMonth() + 1)}-${pad(next.getUTCDate())}`;
}

export function slotsForDate(isoDate, now = new Date()) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(isoDate || ""))) return [];
  const today = berlinNow(now);
  if (isoDate < today.date || isoDate > addDays(today.date, MAX_DAYS_AHEAD)) {
    return [];
  }
  if (isSunday(isoDate)) return [];
  const all = timeSlots();
  if (isoDate !== today.date) return all;
  return all.filter((slot) => {
    const [hour, minute] = slot.split(":").map(Number);
    return hour * 60 + minute > today.minutes;
  });
}

function cleanText(value, max) {
  let out = "";
  for (const char of String(value ?? "")) {
    const code = char.charCodeAt(0);
    if (code > 31 && code !== 127) out += char;
  }
  return out.trim().slice(0, max);
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 120;
}

function phoneDigits(value) {
  return String(value ?? "").replace(/\D/g, "");
}

export function normalizeInquiry(input, now = new Date()) {
  const body = input && typeof input === "object" ? input : {};
  const trap = cleanText(body.hp_field, 200);
  if (trap) return { ok: true, honeypot: true };

  const name = cleanText(body.name, 80);
  if (!name) return { ok: false, error: "name" };

  const email = cleanText(body.email, 120);
  const phone = cleanText(body.phone, 40);
  const digits = phoneDigits(phone);
  if (email && !validEmail(email)) return { ok: false, error: "contact" };
  if (phone && (digits.length < 6 || digits.length > 20)) {
    return { ok: false, error: "contact" };
  }
  if (!email && !phone) return { ok: false, error: "contact" };

  const language = ["de", "en", "uk", "ru", "pl"].includes(body.language)
    ? body.language
    : "de";
  const contactLanguage = CONTACT_IDS.includes(body.contactLanguage)
    ? body.contactLanguage
    : defaultContactLanguage(language);

  const rawServices = Array.isArray(body.services) ? body.services : [];
  if (rawServices.length === 0 || rawServices.length > MAX_SERVICES) {
    return { ok: false, error: "services" };
  }
  const ids = [];
  for (const item of rawServices) {
    const id = typeof item === "string" ? item : item?.id;
    if (typeof id !== "string" || !offeringById.has(id) || ids.includes(id)) {
      return { ok: false, error: "services" };
    }
    ids.push(id);
  }

  const needsLength = ids.some((id) => offeringById.get(id).requiresLength);
  const hairLength = LENGTH_IDS.includes(body.hairLength)
    ? body.hairLength
    : "";
  if (needsLength && !hairLength) return { ok: false, error: "length" };

  const lines = [];
  for (const id of ids) {
    const line = present(id, hairLength, "de");
    if (!line?.available) return { ok: false, error: "length" };
    if (line.pending) return { ok: false, error: "length" };
    lines.push(line);
  }

  const date = cleanText(body.date, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return { ok: false, error: "date" };
  const today = berlinNow(now);
  if (date < today.date) return { ok: false, error: "past" };
  if (date > addDays(today.date, MAX_DAYS_AHEAD)) {
    return { ok: false, error: "date" };
  }
  if (isSunday(date)) return { ok: false, error: "sunday" };

  const time = cleanText(body.time, 5);
  const slots = slotsForDate(date, now);
  if (!slots.includes(time)) {
    return { ok: false, error: slots.length ? "time" : "closed" };
  }

  const quote = quoteSelection(ids, hairLength, "de");
  const shown = quoteSelection(ids, hairLength, language);
  const categoriesDe = [...new Set(lines.map((line) => line.category))];

  return {
    ok: true,
    honeypot: false,
    record: {
      name,
      email,
      phone,
      language,
      contactLanguage,
      hairLength,
      hairLengthLabel: hairLength ? lengthLabel(hairLength, "de") : "",
      date,
      time,
      lines,
      shownLines: shown.lines,
      categories: categoriesDe,
      estimate: quote.label,
      shownEstimate: shown.label,
      open: quote.open,
    },
  };
}
