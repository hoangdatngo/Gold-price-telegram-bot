import assert from "node:assert/strict";
import { test } from "node:test";
import { priceKeyboard, REFRESH_CALLBACK, TRADINGVIEW_URL } from "./keyboard.ts";

test("carries a TradingView button pointing at XAU/USD", () => {
  // FR-5. The symbol must match what the message displays as the price — showing spot
  // and linking a futures chart would be Trap 2 leaking into the UI.
  assert.match(TRADINGVIEW_URL, /^https:\/\/www\.tradingview\.com\/symbols\/XAUUSD\/$/);

  const [row] = priceKeyboard().inline_keyboard;
  const link = row?.find((button) => "url" in button);
  assert.ok(link, "a URL button must be present");
  assert.equal((link as { url: string }).url, TRADINGVIEW_URL);
  assert.match(link.text, /TradingView/);
});

test("carries a refresh button whose callback data matches the handler", () => {
  // FR-6. If these drift apart the button silently does nothing.
  const [row] = priceKeyboard().inline_keyboard;
  const refresh = row?.find((button) => "callback_data" in button);
  assert.ok(refresh, "a callback button must be present");
  assert.equal((refresh as { callback_data: string }).callback_data, REFRESH_CALLBACK);
});

test("returns a fresh keyboard each call", () => {
  // grammY mutates the builder, so a shared instance would accumulate buttons.
  assert.notEqual(priceKeyboard(), priceKeyboard());
  assert.equal(priceKeyboard().inline_keyboard[0]?.length, 2);
});
