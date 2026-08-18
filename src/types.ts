/**
 * Shared domain types.
 *
 * The nullability here is load-bearing. PRD FR-16 to FR-22 require the bot to
 * degrade rather than fail when a source is unavailable, which means almost
 * every field can legitimately be absent. Declaring that explicitly is what
 * makes the compiler enforce the degradation rules in `format.ts`.
 *
 * @see PRD.md §6.3 (degradation) and TECHNICAL_GUIDELINES.md §4
 */

/**
 * World gold price, in USD per troy ounce.
 *
 * `price` is the spot figure from gold-api, which is what the message displays
 * because it matches the TradingView XAU/USD chart the button opens (Trap 2).
 * Yahoo's GC=F futures quote is used only to derive the day change.
 */
export type WorldPrice = {
  /** USD per troy ounce. Spot, unless we fell back — see `source`. */
  price: number;
  /**
   * Percentage day change, derived from Yahoo GC=F. `null` when unavailable (FR-18).
   *
   * Percentage only, deliberately. Spot and futures track the same underlying so the
   * percentage carries over, but their absolute moves do not — a futures dollar change
   * beside a spot price implies a series that never existed (BUG-012, Trap 2).
   */
  changePct: number | null;
  /** Which upstream actually produced `price`. Drives honest labelling (FR-17). */
  source: "gold-api" | "yahoo-fallback";
  /** OUR fetch time — the world feed is live, so this is the right stamp (FR-14). */
  asOf: Date;
};

/**
 * Vietnamese gold, as quoted by PNJ.
 *
 * This is PNJ's counter price for SJC-brand bars at the branch named in
 * `branch` — not SJC the company's official published price. Label it as such
 * (FR-15b); there is no usable official SJC feed.
 */
export type VietnamPrice = {
  /** VND per lượng. Multiplier ALREADY APPLIED — never the raw feed value (Trap 1). */
  buy: number;
  /** VND per lượng, already multiplied. */
  sell: number;
  /** Product name from PNJ's `tensp`, e.g. "Vàng miếng SJC 999.9". */
  label: string;
  /** Branch from PNJ's `chinhanh`, e.g. "hochiminh". Prices are region-specific. */
  branch: string;
  /** PNJ's OWN quote time, parsed from `updateDate`. Never our fetch time (FR-15, Trap 3). */
  updatedAt: Date;
  /** True when `updatedAt` is not today in the configured timezone (FR-15a). */
  isStale: boolean;
};

/**
 * One reading of both markets. Either half may be `null` — a failed source
 * must not prevent the other from rendering (FR-15c, FR-19), and both being
 * null still has to produce a reply rather than silence (FR-22).
 */
export type PriceSnapshot = {
  world: WorldPrice | null;
  vietnam: VietnamPrice | null;
};
