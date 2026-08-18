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
 * USD/VND, for the import-parity gap (PRD §4.4).
 *
 * Deliberately Vietcombank's **sell** rate and nothing else. Import parity means what an
 * importer actually pays for dollars, and the choice is not cosmetic: a 1.46% difference
 * between candidate rates moves the gap by 68% of its own size (Trap 4). That is also why
 * there is no fallback source — a substituted rate would be confidently wrong (FR-22a).
 */
export type FxRate = {
  /** VND per USD, Vietcombank's selling rate. */
  rate: number;
  /** Single-valued today, but named so the message can attribute it honestly (FR-29). */
  source: "vcb-sell";
  /** Vietcombank's own `UpdatedDate`, which unlike PNJ's field really is ISO 8601. */
  asOf: Date;
};

/**
 * How far PNJ's quote sits from world import parity (PRD §4.4, FR-27).
 *
 * All figures are VND per lượng. `theoretical` and the buy-side numbers are computed but
 * never displayed — see the field comments for why they are kept.
 */
export type GoldGap = {
  /** What a lượng would cost imported at the world price. Computed, not shown. */
  theoretical: number;
  /** Displayed: PNJ's sell price minus `theoretical`. Positive means Vietnam costs more. */
  sellGap: number;
  /** `sellGap` as a percentage of `theoretical`. */
  sellGapPct: number;
  /**
   * NOT displayed — this is the correctness guard (FR-32).
   *
   * With the right rate PNJ's buy price sits within ~0.04% of parity; with Yahoo's
   * interbank rate it lands ~1.0M ₫ out. So a large value here means a broken exchange
   * rate or a changed constant, not a market move (Trap 4).
   */
  buyGap: number;
  /** `buyGap` as a percentage of `theoretical`. */
  buyGapPct: number;
  /** The rate this was computed from, so the message can show which number produced it. */
  rate: number;
  /**
   * True when `price` came from the Yahoo futures fallback rather than spot.
   *
   * The basis runs ~$50, which skews the gap by ~1.6M ₫ — around 40%. The gap is still
   * shown, but flagged, rather than silently passing off a futures-derived figure (FR-28).
   */
  fromFallbackPrice: boolean;
  /**
   * True when PNJ's price was not today's — the same flag the Vietnam section renders.
   *
   * The gap compares a stale Vietnamese price against a live world one, so it drifts while
   * Vietnamese counters are shut even though nothing in Vietnam changed: a 1% world move
   * over a weekend shifts it ~42%. Same reasoning as `fromFallbackPrice`, and the same
   * remedy — show the number, label its provenance (FR-33).
   */
  fromStalePrice: boolean;
};

/**
 * One reading of both markets plus the exchange rate. Any part may be `null` — a failed
 * source must not prevent the others from rendering (FR-15c, FR-19, FR-22a), and all
 * being null still has to produce a reply rather than silence (FR-22).
 */
export type PriceSnapshot = {
  world: WorldPrice | null;
  vietnam: VietnamPrice | null;
  fx: FxRate | null;
};
