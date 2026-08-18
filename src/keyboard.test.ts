import assert from "node:assert/strict";
import { test } from "node:test";
import type { InlineKeyboard } from "grammy";
import {
  GAP_REFRESH_CALLBACK,
  gapKeyboard,
  priceKeyboard,
  REFRESH_CALLBACK,
  TRADINGVIEW_URL,
} from "./keyboard.ts";

/** The URL button and the callback button from a keyboard's first row. */
function buttons(keyboard: InlineKeyboard) {
  const [row] = keyboard.inline_keyboard;
  return {
    link: row?.find((button) => "url" in button) as { url: string; text: string } | undefined,
    refresh: row?.find((button) => "callback_data" in button) as
      | { callback_data: string; text: string }
      | undefined,
  };
}

test("carries a TradingView button pointing at XAU/USD", () => {
  // FR-5. The symbol must match what the message displays as the price — showing spot
  // and linking a futures chart would be Trap 2 leaking into the UI.
  assert.match(TRADINGVIEW_URL, /^https:\/\/www\.tradingview\.com\/symbols\/XAUUSD\/$/);

  const { link } = buttons(priceKeyboard());
  assert.ok(link, "a URL button must be present");
  assert.equal(link.url, TRADINGVIEW_URL);
  assert.match(link.text, /TradingView/);
});

test("carries a refresh button whose callback data matches the handler", () => {
  // FR-6. If these drift apart the button silently does nothing.
  const { refresh } = buttons(priceKeyboard());
  assert.ok(refresh, "a callback button must be present");
  assert.equal(refresh.callback_data, REFRESH_CALLBACK);
});

test("returns a fresh keyboard each call", () => {
  // grammY mutates the builder, so a shared instance would accumulate buttons.
  assert.notEqual(priceKeyboard(), priceKeyboard());
  assert.equal(priceKeyboard().inline_keyboard[0]?.length, 2);
});

// ---- The gap keyboard (BUG-024, FR-26) ----------------------------------------------

test("the gap keyboard carries the same TradingView button", () => {
  const { link } = buttons(gapKeyboard());
  assert.ok(link, "a URL button must be present");
  assert.equal(link.url, TRADINGVIEW_URL);
});

test("the gap keyboard's refresh carries its own callback data", () => {
  const { refresh } = buttons(gapKeyboard());
  assert.ok(refresh, "a callback button must be present");
  assert.equal(refresh.callback_data, GAP_REFRESH_CALLBACK);
});

test("the two refresh callbacks are distinct", () => {
  /**
   * BUG-024. This is the property with teeth. `index.ts` decides which message to
   * re-render from the callback id alone, so if these ever collapse to one value,
   * refreshing a `/gap` message replaces it with the full price message — silently, with
   * no error, and previously with the whole suite still green.
   */
  assert.notEqual(GAP_REFRESH_CALLBACK, REFRESH_CALLBACK);

  const price = buttons(priceKeyboard()).refresh;
  const gap = buttons(gapKeyboard()).refresh;
  assert.ok(price && gap);
  assert.notEqual(price.callback_data, gap.callback_data);
});

test("the gap keyboard is fresh each call too", () => {
  assert.notEqual(gapKeyboard(), gapKeyboard());
  assert.equal(gapKeyboard().inline_keyboard[0]?.length, 2);
});
