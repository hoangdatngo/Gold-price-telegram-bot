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

/** A fresh keyboard. Rebuilt per message rather than shared, since grammY mutates it. */
export function priceKeyboard(): InlineKeyboard {
  return new InlineKeyboard()
    .url("📈 View on TradingView", TRADINGVIEW_URL)
    .text("🔄 Refresh", REFRESH_CALLBACK);
}
