import assert from "node:assert/strict";
import test from "node:test";
import { CHAT_PREVIEW_KEY, readChatPreview } from "./chatPreview.js";

function memoryStorage(initial = {}) {
  const data = { ...initial };
  return {
    getItem(key) {
      return Object.prototype.hasOwnProperty.call(data, key) ? data[key] : null;
    },
    setItem(key, value) {
      data[key] = String(value);
    },
    removeItem(key) {
      delete data[key];
    },
  };
}

test("?chat=1 turns the preview on and remembers it", () => {
  const storage = memoryStorage();
  assert.equal(readChatPreview("?chat=1", storage), true);
  assert.equal(storage.getItem(CHAT_PREVIEW_KEY), "1");
  assert.equal(readChatPreview("", storage), true);
});

test("?chat=0 clears the remembered preview", () => {
  const storage = memoryStorage({ [CHAT_PREVIEW_KEY]: "1" });
  assert.equal(readChatPreview("?chat=0", storage), false);
  assert.equal(storage.getItem(CHAT_PREVIEW_KEY), null);
  assert.equal(readChatPreview("", storage), false);
});

test("a page without the query leaves a stored preview alone", () => {
  const storage = memoryStorage();
  assert.equal(readChatPreview("", storage), false);
  assert.equal(readChatPreview("?lang=de", storage), false);
});
