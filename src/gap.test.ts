import assert from "node:assert/strict";
import { test } from "node:test";
import { computeGap, theoreticalPrice } from "./gap.ts";
import type { FxRate, VietnamPrice, WorldPrice } from "./types.ts";

/**
 * Fixed numbers throughout — the whole point of `gap.ts` being pure is that Trap 4 can be
 * asserted against constants rather than a moving market. The figures come from the live
 * cross-check recorded in PRD §6.1 Trap 4 and AC-15.
 */

const SPOT = 4395;
const RATE = 26_380;

/** AC-15: the value the formula must produce for SPOT and RATE. */
const THEORETICAL = 141_249_410;

const world = (over: Partial<WorldPrice> = {}): WorldPrice => ({
  price: SPOT,
  changePct: -0.58,
  source: "gold-api",
  asOf: new Date("2026-08-18T09:23:00Z"),
  ...over,
});

const vietnam = (over: Partial<VietnamPrice> = {}): VietnamPrice => ({
  buy: 141_300_000,
  sell: 144_300_000,
  label: "Vàng miếng SJC 999.9",
  branch: "hochiminh",
  updatedAt: new Date("2026-08-18T02:59:20Z"),
  isStale: false,
  ...over,
});

const fx = (over: Partial<FxRate> = {}): FxRate => ({
  rate: RATE,
  source: "vcb-sell",
  asOf: new Date("2026-08-18T03:24:25Z"),
  ...over,
});

// ---- The formula (PRD §4.4, AC-15) ------------------------------------------------

test("theoretical price matches the formula computed independently", () => {
  // [(4395 + 1) x 1.01 / 0.82945 x 26380] + 40000
  assert.equal(Math.round(theoreticalPrice(SPOT, RATE)), THEORETICAL);
});

test("the AC-15 fixture produces the documented gap", () => {
  const g = computeGap(world(), vietnam(), fx());
  assert.ok(g);
  assert.equal(Math.round(g.theoretical), THEORETICAL);
  assert.equal(Math.round(g.sellGap), 3_050_590);
  assert.equal(g.sellGapPct.toFixed(2), "2.16");
});

test("the buy-side gap lands near parity with the correct rate", () => {
  // FR-32, Trap 4. This is the corroboration for choosing Vietcombank's sell rate: the
  // market prices the buy side at parity, so a small number here means the rate is right.
  const g = computeGap(world(), vietnam(), fx());
  assert.ok(g);
  assert.equal(Math.round(g.buyGap), 50_590);
  assert.ok(Math.abs(g.buyGapPct) < 0.1, `expected near parity, got ${g.buyGapPct}%`);
});

test("Yahoo's interbank rate visibly breaks the buy-side guard", () => {
  // The wrong rate still yields a plausible-looking sell gap, which is exactly why the
  // buy side is the tell: ~0.7% out instead of ~0.04%.
  const g = computeGap(world(), vietnam(), fx({ rate: 26_200 }));
  assert.ok(g);
  assert.ok(Math.abs(g.buyGapPct) > 0.5, `expected the guard to notice, got ${g.buyGapPct}%`);
});

/**
 * Run `body` with `console.warn` captured, returning what it logged.
 *
 * BUG-025: asserting the buy-side *metric* moves is not the same as asserting the guard
 * *fires*. Without this, deleting the entire warning block left the suite green — the half
 * of FR-32 that makes a wrong rate noticeable had no coverage at all.
 */
function captureWarnings(body: () => void): string[] {
  const original = console.warn;
  const lines: string[] = [];
  console.warn = (...args: unknown[]) => {
    lines.push(args.map(String).join(" "));
  };
  try {
    body();
  } finally {
    console.warn = original;
  }
  return lines;
}

test("the buy-side guard warns when the rate is wrong", () => {
  // FR-32. A rate far enough off to move the buy side well outside parity.
  const warnings = captureWarnings(() => {
    computeGap(world(), vietnam(), fx({ rate: 24_000 }));
  });
  assert.equal(warnings.length, 1, `expected one warning, got ${JSON.stringify(warnings)}`);
  assert.match(warnings[0] ?? "", /buy-side gap/);
  // The message must name the rate, since that is the first thing to check.
  assert.match(warnings[0] ?? "", /24000/);
});

test("the buy-side guard stays silent at the correct rate", () => {
  // Just as important as firing: a guard that always warns is noise, and would be ignored
  // exactly when it mattered.
  const warnings = captureWarnings(() => {
    computeGap(world(), vietnam(), fx());
  });
  assert.deepEqual(warnings, []);
});

test("no warning is emitted when the gap cannot be computed", () => {
  // A missing input is a normal degradation path (FR-31), not a suspect rate.
  const warnings = captureWarnings(() => {
    computeGap(world(), null, fx({ rate: 24_000 }));
  });
  assert.deepEqual(warnings, []);
});

test("the unit conversion is per lượng, not per ounce", () => {
  // Guards the ÷ 0.82945. Dropping it would put the theoretical price ~17% low, which is
  // still a plausible-looking number of VND.
  const perLuong = theoreticalPrice(SPOT, RATE);
  const perOunceIfDivisionDropped = (SPOT + 1) * 1.01 * RATE + 40_000;
  assert.ok(perLuong > perOunceIfDivisionDropped * 1.15);
  assert.ok(perLuong > 100_000_000 && perLuong < 200_000_000);
});

// ---- Trap 4: spot, never futures (FR-28) -------------------------------------------

test("a gap built from the futures fallback is flagged", () => {
  const g = computeGap(world({ source: "yahoo-fallback" }), vietnam(), fx());
  assert.ok(g);
  assert.equal(g.fromFallbackPrice, true);
});

test("a gap built from spot is not flagged", () => {
  const g = computeGap(world(), vietnam(), fx());
  assert.ok(g);
  assert.equal(g.fromFallbackPrice, false);
});

test("the futures basis moves the gap far enough to matter", () => {
  // ~$50 of contango is ~1.6M ₫ on the gap — about 40% of it. This asserts the size of
  // the error the flag exists to disclose, so nobody later decides the flag is noise.
  const spotGap = computeGap(world(), vietnam(), fx());
  const futuresGap = computeGap(
    world({ price: SPOT + 50, source: "yahoo-fallback" }),
    vietnam(),
    fx(),
  );
  assert.ok(spotGap && futuresGap);
  const distortion = spotGap.sellGap - futuresGap.sellGap;
  assert.ok(distortion > 1_500_000, `expected a large distortion, got ${Math.round(distortion)}`);
  assert.ok(distortion / spotGap.sellGap > 0.3);
});

// ---- Degradation (FR-31) -----------------------------------------------------------

test("returns null when the world price is missing", () => {
  assert.equal(computeGap(null, vietnam(), fx()), null);
});

test("returns null when the Vietnam price is missing", () => {
  assert.equal(computeGap(world(), null, fx()), null);
});

test("returns null when the exchange rate is missing", () => {
  // FR-22a: no substitute rate. A wrong rate would move the gap by more than it is worth.
  assert.equal(computeGap(world(), vietnam(), null), null);
});

test("returns null when everything is missing", () => {
  assert.equal(computeGap(null, null, null), null);
});

// ---- Sign carries direction (FR-15d) -----------------------------------------------

test("a Vietnamese price below parity produces a negative gap", () => {
  const g = computeGap(world(), vietnam({ buy: 130_000_000, sell: 132_000_000 }), fx());
  assert.ok(g);
  assert.ok(g.sellGap < 0);
  assert.ok(g.sellGapPct < 0);
});

// ---- FR-33: staleness carried through to the label ---------------------------------

test("a stale Vietnam price is carried onto the gap", () => {
  const g = computeGap(world(), vietnam({ isStale: true }), fx());
  assert.ok(g);
  assert.equal(g.fromStalePrice, true);
});

test("a fresh Vietnam price is not flagged", () => {
  const g = computeGap(world(), vietnam(), fx());
  assert.ok(g);
  assert.equal(g.fromStalePrice, false);
});

test("staleness comes from the price, not from the calendar", () => {
  // Weekends are the usual cause, not the only one: PNJ's first quote of the day lands
  // after 09:00, so a weekday push can read yesterday's price too. Keying the flag to
  // isStale covers both without special-casing dates.
  const midweek = computeGap(world(), vietnam({ isStale: true }), fx());
  assert.ok(midweek);
  assert.equal(midweek.fromStalePrice, true);
});

// ---- BUG-028: the warning must measure the BUY side ---------------------------------

test("the guard stays silent when only the sell side is far from parity", () => {
  /**
   * BUG-028. The earlier pair of warning tests could not tell a buy-side guard from a
   * sell-side one, because both percentages fell on the same side of the threshold in
   * every fixture. This one straddles it deliberately: the buy side sits ~0.5% from
   * parity while the sell side is ~5%, so a guard pointed at the sell side warns and a
   * correct one does not. That distinction is the whole point of FR-32 — the sell side is
   * dominated by PNJ's dealer spread and is *expected* to sit percent away from parity.
   */
  const theoretical = theoreticalPrice(SPOT, RATE);
  const straddling = vietnam({
    buy: Math.round(theoretical * 1.005),
    sell: Math.round(theoretical * 1.05),
  });

  const warnings = captureWarnings(() => {
    const g = computeGap(world(), straddling, fx());
    assert.ok(g);
    assert.ok(Math.abs(g.buyGapPct) < 1, `buy side should be near parity, got ${g.buyGapPct}%`);
    assert.ok(g.sellGapPct > 4, `sell side should be far from parity, got ${g.sellGapPct}%`);
  });

  assert.deepEqual(warnings, [], "a buy-side guard must not warn here");
});
