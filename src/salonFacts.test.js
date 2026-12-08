import assert from "node:assert/strict";
import test from "node:test";
import {
  INQUIRY_LINK,
  SALON,
  TREATWELL_BOOKING_ENABLED,
  buildSalonFacts,
  buildSystemPrompt,
  publicSameAs,
  scrubTreatwellText,
} from "./salonFacts.js";

const TREATWELL_URL = "https://buchung.treatwell.de/ort/476314/menue/";

test("Treatwell stays in the facts file and is switched off", () => {
  assert.equal(TREATWELL_BOOKING_ENABLED, false);
  assert.equal(SALON.treatwell, TREATWELL_URL);
});

test("salon facts and the chat prompt do not hand out the Treatwell URL", () => {
  for (const language of ["de", "en", "uk", "ru", "pl"]) {
    const facts = buildSalonFacts(language);
    const prompt = buildSystemPrompt(language);
    assert.doesNotMatch(facts, /treatwell/i);
    assert.doesNotMatch(prompt, /treatwell\.de/i);
    assert.match(facts, new RegExp(INQUIRY_LINK.replace("#", "\\#")));
    assert.match(prompt, /#linksModal/);
    assert.match(prompt, /Never mention Treatwell/);
  }
});

test("JSON-LD sameAs drops Treatwell until booking is enabled again", () => {
  assert.deepEqual(
    publicSameAs(["https://www.instagram.com/theway.berlin/", TREATWELL_URL]),
    ["https://www.instagram.com/theway.berlin/"],
  );
  assert.deepEqual(publicSameAs([]), []);
});

test("visible Treatwell wording can be scrubbed without touching other text", () => {
  assert.equal(
    scrubTreatwellText("Book on Treatwell today."),
    "Book on today.",
  );
  assert.equal(scrubTreatwellText("Instagram"), "Instagram");
});
