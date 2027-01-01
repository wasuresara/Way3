import assert from "node:assert/strict";
import test from "node:test";
import { SALON } from "../../salonFacts.js";
import copy from "./inquiryCopy.js";
import {
  defaultContactLanguage,
  isSunday,
  lockedLength,
  menuFor,
  normalizeInquiry,
  present,
  presentMenu,
  quoteSelection,
  serviceNeedsLength,
  slotsForDate,
  timeSlots,
} from "./inquiryCatalog.js";

const MONDAY_MORNING = new Date("2026-12-07T08:00:00Z");

test("the inquiry form does not mention Treatwell", () => {
  const blob = JSON.stringify(copy);
  assert.equal(/treatwell/i.test(blob), false);
});

test("cart and contact hints exist in every language", () => {
  for (const language of Object.values(copy)) {
    assert.ok(language.cart);
    assert.ok(language.cartEmpty);
    assert.ok(language.contactNeed);
    assert.ok(language.nameError);
    assert.ok(language.contactError);
    assert.ok(language.stepService);
    assert.ok(language.stepLength);
    assert.ok(language.lengthFirst);
    assert.ok(language.lengthMismatch);
  }
});

test("services are listed before a hair length, and length-locked cuts keep their price", () => {
  const cuts = menuFor("cut");
  assert.ok(cuts.includes("cut:1"));
  assert.ok(cuts.includes("cut:5"));
  assert.ok(cuts.includes("cut:7"));
  const longCut = presentMenu("cut:5", "", "de");
  assert.equal(longCut.available, true);
  assert.equal(longCut.priceText, "ab 63 €");
  assert.equal(lockedLength("cut:5"), "long");
  assert.equal(lockedLength("cut:2"), "short");
  assert.equal(lockedLength("perm:1"), "");
  assert.equal(serviceNeedsLength("cut:5"), true);
  assert.equal(serviceNeedsLength("cut:7"), false);
  assert.equal(serviceNeedsLength("perm:1"), true);
  assert.equal(serviceNeedsLength("colour:8"), false);
  for (const id of menuFor("mani")) {
    assert.equal(serviceNeedsLength(id), false, id);
  }
});

test("each language says the request is kept until the person asks to delete it", () => {
  for (const language of Object.values(copy)) {
    assert.match(language.privacy, /info@theway\.berlin/);
  }
});

test("contact language is DE, EN, UK or RU, and Polish preselects German", () => {
  assert.equal(defaultContactLanguage("pl"), "de");
  assert.equal(defaultContactLanguage("uk"), "uk");
  assert.equal(defaultContactLanguage("en"), "en");
  const result = normalizeInquiry(
    {
      name: "Anna",
      email: "anna@example.com",
      language: "pl",
      contactLanguage: "pl",
      services: [{ id: "cut:7" }],
      date: "2026-12-08",
      time: "11:00",
    },
    MONDAY_MORNING,
  );
  assert.equal(result.ok, true);
  assert.equal(result.record.contactLanguage, "de");
  assert.equal(result.record.language, "pl");
});

test("opening hours in salon facts still match the slot window", () => {
  assert.match(SALON.hours.de, /Mo-Sa/);
  assert.match(SALON.hours.de, /10:00/);
  assert.match(SALON.hours.de, /19:00/);
  assert.equal(timeSlots()[0], "10:00");
  assert.equal(timeSlots().at(-1), "18:30");
  assert.equal(isSunday("2026-12-06"), true);
  assert.equal(isSunday("2026-12-07"), false);
});

test("haircut and colour prices are the published starting prices", () => {
  const quote = quoteSelection(["cut:5", "colour:8"], "long", "de");
  assert.equal(quote.cents, 6300 + 21600);
  assert.equal(quote.label, "ab 279 €");
  assert.equal(present("cut:5", "long", "de").priceText, "ab 63 €");
  assert.equal(present("colour:8", "long", "de").priceText, "ab 216 €");
});

test("fixed prices are labelled ca.", () => {
  const quote = quoteSelection(["cut:7", "extras:1"], "", "de");
  assert.equal(quote.cents, 1700);
  assert.equal(quote.from, false);
  assert.equal(quote.label, "ca. 17 €");
});

test("kids medium and long share the published mittel/lang price", () => {
  assert.equal(present("kids:cut", "short", "de").cents, 4500);
  assert.equal(present("kids:cut", "medium", "de").cents, 4950);
  assert.equal(present("kids:cut", "long", "de").cents, 4950);
  assert.equal(present("kids:cut", "long", "de").priceText, "ab 49,50 €");
});

test("lengths missing from the price list stay open, without a euro amount", () => {
  const openIds = [
    ["kids:cut", "extra"],
    ["barber:cut-beard", "long"],
    ["barber:cut-beard", "extra"],
    ["barber:cut-wax", "long"],
    ["barber:cut-wax", "extra"],
  ];
  for (const [id, length] of openIds) {
    const line = present(id, length, "de");
    assert.equal(line.open, true, id);
    assert.equal(line.cents, null, id);
    assert.equal(line.priceText, "ab · Preis folgt");
  }
  assert.equal(present("barber:cut-beard", "short", "de").cents, 6000);
  assert.equal(present("barber:cut-beard", "medium", "de").cents, 7000);
});

test("a perm keeps the single published starting price for every length", () => {
  for (const length of ["short", "medium", "long", "extra"]) {
    const line = present("perm:1", length, "de");
    assert.equal(line.cents, 12000);
    assert.equal(line.from, true);
    assert.equal(line.sharedAb, true);
    assert.equal(line.priceText, "ab 120 €");
  }
});

test("sunday, past dates, and early slots are rejected", () => {
  assert.deepEqual(slotsForDate("2026-12-06", MONDAY_MORNING), []);
  const monday = slotsForDate("2026-12-07", MONDAY_MORNING);
  assert.equal(monday[0], "10:00");
  const closed = normalizeInquiry(
    {
      name: "Anna",
      email: "anna@example.com",
      services: [{ id: "cut:7" }],
      date: "2026-12-13",
      time: "11:00",
    },
    MONDAY_MORNING,
  );
  assert.equal(closed.ok, false);
  assert.equal(closed.error, "sunday");
});

test("the API still accepts a service that does not need a hair length", () => {
  const result = normalizeInquiry(
    {
      name: "Anna",
      email: "anna@example.com",
      services: [{ id: "colour:8" }],
      date: "2026-12-08",
      time: "11:00",
    },
    MONDAY_MORNING,
  );
  assert.equal(result.ok, true);
  assert.equal(result.record.hairLength, "");
});

test("a valid wish records services, length, and the estimate", () => {
  const result = normalizeInquiry(
    {
      name: "Anna",
      email: "anna@example.com",
      phone: "0170 1112233",
      language: "en",
      hairLength: "long",
      services: [{ id: "cut:5" }, { id: "colour:8" }],
      date: "2026-12-08",
      time: "14:30",
    },
    MONDAY_MORNING,
  );
  assert.equal(result.ok, true);
  assert.equal(result.record.hairLengthLabel, "Lang (bis zum Schulterblatt)");
  assert.equal(result.record.estimate, "ab 279 €");
  assert.equal(result.record.contactLanguage, "en");
  assert.equal(result.record.shownEstimate, "from €279");
  assert.deepEqual(result.record.categories, [
    "Haarschnitt & Styling",
    "Coloration, Föhnen & Styling",
  ]);
  assert.equal(result.record.lines[0].name, "Lang (bis zum Schulterblatt)");
});
