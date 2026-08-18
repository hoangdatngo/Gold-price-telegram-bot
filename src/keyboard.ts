import { InlineKeyboard } from "grammy";

/**
 * The inline keyboard attached to every price message.
 *
 * @see PRD.md FR-5, FR-6
 */

/**
 * FR-5. The XAU/USD chart — the same instrument the message displays as the spot price,
 * which is exactly why Trap 2 insists the message shows spot rather than futures.
 */
export const TRADINGVIEW_URL = "https://www.tradingview.com/symbols/XAUUSD/";

/** FR-6. Callback data for the refresh button. */
export const REFRESH_CALLBACK = "refresh";

/**
 * FR-26. A distinct callback id for the `/gap` message.
 *
 * Necessary, not cosmetic: the handler decides which message to re-render from this alone,
 * so sharing `REFRESH_CALLBACK` would make refreshing a gap message replace it with prices.
 */
export const GAP_REFRESH_CALLBACK = "refresh_gap";

/** A fresh keyboard. Rebuilt per message rather than shared, since grammY mutates it. */
export function priceKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .url("📈 View on TradingView", TRADINGVIEW_URL)
    .text("🔄 Refresh", REFRESH_CALLBACK);
}

/** The same keyboard for `/gap`, wired to its own refresh id. */
export function gapKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .url("📈 View on TradingView", TRADINGVIEW_URL)
    .text("🔄 Refresh", GAP_REFRESH_CALLBACK);
}
