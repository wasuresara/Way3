import assert from "node:assert/strict";
import test from "node:test";
import {
  cssVarsForTheme,
  dataCheckString,
  initDataFromLocation,
  parseQuery,
  readInitData,
  safeThemeColor,
  themeFromLocation,
  waitForInitData,
} from "./telegramQuery.js";

const INIT =
  "auth_date=1700000000&query_id=AAE&user=%7B%22id%22%3A111%7D&hash=ab".replace(
    /hash=ab$/,
    `hash=${"ab".repeat(32)}`,
  );

test("tgWebAppData is read from the hash and from the search string", () => {
  const hash = `#tgWebAppData=${encodeURIComponent(INIT)}&tgWebAppVersion=8.0&tgWebAppPlatform=android`;
  assert.equal(initDataFromLocation(hash), INIT);
  assert.equal(
    initDataFromLocation(`?tgWebAppData=${encodeURIComponent(INIT)}`),
    INIT,
  );
  assert.equal(initDataFromLocation("#section"), "");
  assert.equal(initDataFromLocation(""), "");
});

test("an empty WebApp.initData falls back to the captured hash", () => {
  const hash = `#tgWebAppData=${encodeURIComponent(INIT)}&tgWebAppVersion=8.0`;
  assert.equal(
    readInitData({ webAppInitData: "", hash, search: "", liveHash: "" }),
    INIT,
  );
  assert.equal(
    readInitData({ webAppInitData: "from-telegram", hash }),
    "from-telegram",
  );
  assert.equal(
    readInitData({
      webAppInitData: "",
      hash: "",
      liveHash: "",
      search: `?tgWebAppData=${encodeURIComponent(INIT)}`,
    }),
    INIT,
  );
  assert.equal(
    readInitData({
      webAppInitData: "",
      hash: "",
      liveHash: "",
      search: "",
      storedInitData: INIT,
    }),
    INIT,
  );
});

test("query decoding matches Telegram and the check string keeps signature", () => {
  const pairs = parseQuery("a=Ed+Ann&b=Ed%2BAnn");
  assert.equal(pairs[0][1], "Ed Ann");
  assert.equal(pairs[1][1], "Ed+Ann");
  const raw = [
    "user=%7B%22id%22%3A111%7D",
    "auth_date=1700000000",
    "signature=sig-value_12",
    `hash=${"cd".repeat(32)}`,
  ].join("&");
  assert.equal(
    dataCheckString(raw),
    ["auth_date=1700000000", "signature=sig-value_12", 'user={"id":111}'].join(
      "\n",
    ),
  );
});

test("theme colours are hex only", () => {
  assert.equal(safeThemeColor("#fff"), "#fff");
  assert.equal(safeThemeColor("#F3F1EE"), "#F3F1EE");
  assert.equal(safeThemeColor("red"), "");
  assert.equal(safeThemeColor("#fff;color:url(evil)"), "");
  const theme = themeFromLocation(
    `#tgWebAppThemeParams=${encodeURIComponent(
      JSON.stringify({
        bg_color: "#ffffff",
        text_color: "#1f1a17",
        button_color: "expression(alert(1))",
      }),
    )}`,
  );
  assert.deepEqual(theme, { bg_color: "#ffffff", text_color: "#1f1a17" });
  assert.equal(cssVarsForTheme(theme)["--tg-theme-bg-color"], "#ffffff");
  assert.equal(cssVarsForTheme(theme)["--tg-theme-text-color"], "#1f1a17");
  assert.equal(cssVarsForTheme(theme)["--tg-bg"], "#ffffff");
  assert.equal(cssVarsForTheme(theme)["--tg-text"], "#1f1a17");
});

test("waiting polls until initData appears", async () => {
  let reads = 0;
  const found = await waitForInitData(() => {
    reads += 1;
    return reads > 1 ? INIT : "";
  }, 200);
  assert.equal(found, INIT);
  assert.equal(reads, 2);
});
