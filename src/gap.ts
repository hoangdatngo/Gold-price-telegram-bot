import type { FxRate, GoldGap, VietnamPrice, WorldPrice } from "./types.ts";

/**
 * How far PNJ's quote sits above world import parity (PRD §4.4).
 *
 * Pure arithmetic — no HTTP, no formatting, no Telegram. That is deliberate: keeping the
 * formula in a pure function is what lets Trap 4 be tested against fixed numbers instead
 * of a moving market (TECHNICAL_GUIDELINES.md §3.2).
 *
 *     theoretical = [(spot + 1) × 1.01 ÷ 0.82945 × usdRate] + 40.000 ₫
 *     gap         = PNJ SJC sell − theoretical
 *
 * @see PRD.md §4.4, §6.1 Trap 4, FR-27, FR-28, FR-31, FR-32
 */

/** Shipping and insurance, USD per troy ounce. */
const SHIPPING_USD = 1;

/** Import duty and fees, as a multiplier. `1.01` is 1%. */
const DUTY_MULTIPLIER = 1.01;

/**
 * Troy ounces per lượng, inverted — divide by this to convert a per-ounce price.
 *
 * 1 lượng = 37.5 g and 1 troy oz = 31.1035 g, so the exact ratio is 0.8294261. `0.82945`
 * is the conventional rounding used in Vietnamese gold reporting and is the figure the
 * owner's formula specifies; the 0.003% difference is ~4.000 ₫ on 140M.
 */
const OZ_PER_LUONG_INVERSE = 0.82945;

/** Fabrication cost, VND per lượng. */
const FABRICATION_VND = 40_000;

/**
 * Above this, the buy-side gap is not a market move — it is a broken input.
 *
 * With the correct rate PNJ's buy price sits within ~0.04% of parity. Yahoo's interbank
 * rate puts it ~0.7% out, a changed constant further still. 3% is loose enough not to cry
 * wolf on a genuinely dislocated day and tight enough to catch the failures that matter.
 */
const BUY_GAP_WARN_PCT = 3;

/**
 * The import-parity price of one lượng, in VND.
 *
 * Exported for testing: it is the half of the formula with all the constants in it, and
 * asserting it directly is cheaper than inferring it from a gap.
 */
export function theoreticalPrice(spotUsd: number, usdVndRate: number): number {
  return (
    ((spotUsd + SHIPPING_USD) * DUTY_MULTIPLIER * usdVndRate) / OZ_PER_LUONG_INVERSE +
    FABRICATION_VND
  );
}

/**
 * Compare PNJ's quote against world import parity.
 *
 * @returns `null` when any input is missing — the gap needs all three, and a partial
 *   answer would be a wrong one (FR-31).
 */
export function computeGap(
  world: WorldPrice | null,
  vietnam: VietnamPrice | null,
  fx: FxRate | null,
): GoldGap | null {
  if (!world || !vietnam || !fx) return null;

  const theoretical = theoreticalPrice(world.price, fx.rate);
  const sellGap = vietnam.sell - theoretical;
  const buyGap = vietnam.buy - theoretical;
  const buyGapPct = (buyGap / theoretical) * 100;

  // FR-32. The buy side should sit near parity; when it does not, suspect the rate before
  // suspecting the market. Warned rather than thrown — a wrong-looking gap is still worth
  // showing, and the world price genuinely does dislocate from PNJ occasionally.
  if (Math.abs(buyGapPct) > BUY_GAP_WARN_PCT) {
    console.warn(
      `[gap] buy-side gap ${buyGapPct.toFixed(2)}% is far from parity — check the USD rate (${fx.rate}) and the §4.4 constants`,
    );
  }

  return {
    theoretical,
    sellGap,
    sellGapPct: (sellGap / theoretical) * 100,
    buyGap,
    buyGapPct,
    rate: fx.rate,
    // FR-28. The futures basis runs ~$50, which moves the gap ~1.6M ₫ (about 40%), so a
    // gap derived from the fallback price is flagged rather than passed off as spot-based.
    fromFallbackPrice: world.source === "yahoo-fallback",
    // FR-33. Carried from the Vietnam price rather than derived from the calendar: weekends
    // are the usual cause of staleness, not the only one.
    fromStalePrice: vietnam.isStale,
  };
}
