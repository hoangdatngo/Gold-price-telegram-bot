import assert from "node:assert/strict";
import { test } from "node:test";
import { formatGapMessage, formatMessage, getSnapshot } from "./format.ts";
import { computeGap, theoreticalPrice } from "./gap.ts";
import type { FetchLike } from "./sources/http.ts";
import type { FxRate, PriceSnapshot, VietnamPrice, WorldPrice } from "./types.ts";

/** Fixtures only — no network, no clock dependency. */

/** Matches the formatter's VND rendering, for asserting a value is absent from the output. */
const VND_FMT = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

const TZ = "Asia/Ho_Chi_Minh";

const WORLD: WorldPrice = {
  price: 4377.6,
  changePct: 0.3823,
  source: "gold-api",
  asOf: new Date("2026-08-17T13:17:00Z"), // 20:17 Vietnam
};

const VIETNAM: VietnamPrice = {
  buy: 141_200_000,
  sell: 144_200_000,
  label: "Vàng miếng SJC 999.9",
  branch: "hochiminh",
  updatedAt: new Date("2026-08-17T06:17:24Z"), // 13:17 Vietnam
  isStale: false,
};

const FX: FxRate = {
  rate: 26_380,
  source: "vcb-sell",
  asOf: new Date("2026-08-17T03:24:25Z"),
};

const both: PriceSnapshot = { world: WORLD, vietnam: VIETNAM, fx: FX };
const render = (s: PriceSnapshot) => formatMessage(s, { timezone: TZ, now: WORLD.asOf });

// ---- Layout ------------------------------------------------------------------------

test("renders both sections in the PRD §5 shape", () => {
  const out = render(both);
  assert.match(out, /🥇 <b>Gold Price<\/b>/);
  assert.match(out, /🌍 <b>World — XAU\/USD<\/b>/);
  assert.match(out, /\$4,377\.60 \/oz/);
  assert.match(out, /Day ▲ \+0\.38%/);
  assert.match(out, /🇻🇳 <b>Vietnam — SJC bar @ PNJ \(hochiminh\)<\/b>/);
  assert.match(out, /per lượng/);
});

test("stamps each section with its own clock", () => {
  const out = render(both);
  // FR-14: world carries our fetch time, 20:17 Vietnam.
  assert.match(out, /🕐 17\/08\/2026 20:17 \(GMT\+7\)/);
  // FR-15: Vietnam carries PNJ's quote time, 13:17 — a different clock, deliberately.
  assert.match(out, /🕐 17\/08\/2026 13:17 · PNJ/);
});

// ---- FR-12: number formatting -------------------------------------------------------

test("VND renders in the hundred-millions, not the thousands", () => {
  // AC-4 guard: if this reads 14.420 the x10,000 multiplier regressed upstream.
  const out = render(both);
  assert.match(out, /Buy {3}141\.200\.000 ₫/);
  assert.match(out, /Sell {2}144\.200\.000 ₫/);
  assert.ok(!out.includes("14.420 ₫"), "must not render the raw feed value");
});

test("USD carries two decimals and a thousands separator", () => {
  assert.match(render(both), /\$4,377\.60/);
});

// ---- FR-13: day change --------------------------------------------------------------

test("a negative change flips the arrow and sign", () => {
  const out = render({ ...both, world: { ...WORLD, changePct: -0.4321 } });
  assert.match(out, /Day ▼ -0\.43%/);
});

test("a null change omits the line entirely, with no null or NaN", () => {
  // FR-18: omit it, never fabricate.
  const out = render({ ...both, world: { ...WORLD, changePct: null } });
  assert.ok(!out.includes("Day "), "the day-change line must be absent");
  assert.ok(!/null|NaN|undefined/.test(out), "no placeholder leakage");
});

// ---- FR-17: honest labelling of the fallback ---------------------------------------

test("a Yahoo fallback is labelled as futures, not as XAU/USD", () => {
  // Trap 2 reaching the user: futures shown under a spot heading.
  const out = render({ ...both, world: { ...WORLD, source: "yahoo-fallback" } });
  assert.match(out, /COMEX GC=F/);
  assert.ok(!out.includes("World — XAU/USD"), "must not claim spot when showing futures");
});

// ---- FR-15a: staleness ---------------------------------------------------------------

test("a stale quote is flagged, and still shows PNJ's date rather than now", () => {
  // AC-12 and AC-13. The weekend case: fetched Sunday, quoted Saturday.
  const out = formatMessage(
    {
      world: WORLD,
      vietnam: { ...VIETNAM, updatedAt: new Date("2026-08-15T02:21:15Z"), isStale: true },
      fx: FX,
    },
    { timezone: TZ, now: new Date("2026-08-16T03:00:00Z") },
  );
  assert.match(out, /⚠️ not updated today/);
  assert.match(out, /🕐 15\/08\/2026 09:21 · PNJ/);
  assert.ok(!out.includes("16/08/2026 · PNJ"), "must not stamp Vietnam with our clock");
});

// ---- FR-15c / FR-19 / FR-22: degradation --------------------------------------------

test("a missing world section still renders Vietnam", () => {
  const out = render({ world: null, vietnam: VIETNAM, fx: FX });
  assert.match(out, /🌍 <b>World<\/b>\nunavailable right now/);
  assert.match(out, /144\.200\.000 ₫/);
});

test("a missing Vietnam section still renders the world", () => {
  const out = render({ world: WORLD, vietnam: null, fx: FX });
  assert.match(out, /\$4,377\.60 \/oz/);
  assert.match(out, /🇻🇳 <b>Vietnam<\/b>\nunavailable right now/);
});

test("both missing yields an explanation, not silence and not a throw", () => {
  const out = render({ world: null, vietnam: null, fx: FX });
  assert.match(out, /unavailable right now/i);
  assert.ok(out.trim().length > 0);
  assert.match(out, /🕐 /, "still tells the reader when this was");
});

// ---- Escaping -------------------------------------------------------------------------

test("upstream text is HTML-escaped", () => {
  // We do not control PNJ's fields; a stray < would break Telegram's parser at best.
  const out = render({
    world: WORLD,
    vietnam: { ...VIETNAM, branch: "<script>alert(1)</script>" },
    fx: FX,
  });
  assert.ok(!out.includes("<script>"), "raw markup must not survive");
  assert.match(out, /&lt;script&gt;/);
});

test("an ampersand in upstream text is escaped", () => {
  const out = render({ world: WORLD, vietnam: { ...VIETNAM, branch: "Q1 & Q3" }, fx: FX });
  assert.match(out, /Q1 &amp; Q3/);
});

// ---- getSnapshot ----------------------------------------------------------------------

test("getSnapshot tolerates one source failing", async () => {
  // FR-16: allSettled, never all.
  const onlyVietnam: FetchLike = async (url) => {
    if (!url.includes("pnj")) throw new Error("down");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        data: [{ masp: "SJC", tensp: "Vàng miếng SJC 999.9", giaban: 14420, giamua: 14120 }],
        chinhanh: "hochiminh",
        updateDate: "17/08/2026 13:17:24",
      }),
    };
  };
  const snap = await getSnapshot({
    fetchFn: onlyVietnam,
    timezone: TZ,
    now: new Date("2026-08-17T08:00:00Z"),
  });
  assert.equal(snap.world, null);
  assert.equal(snap.vietnam?.sell, 144_200_000);
});

test("getSnapshot returns every field null when everything is down", async () => {
  const allDown: FetchLike = async () => {
    throw new Error("down");
  };
  const snap = await getSnapshot({ fetchFn: allDown, timezone: TZ });
  assert.deepEqual(snap, { world: null, vietnam: null, fx: null });
  // And that snapshot must still format (FR-22).
  assert.ok(formatMessage(snap, { timezone: TZ }).length > 0);
});

test("a flat market shows neither arrow, and never a signed zero", () => {
  // BUG-015. Branching on the raw value made 0 render "▲ +0.00%" — an up arrow on a
  // market that did not move — and tiny negatives render "-0.00%", which reads as a typo.
  const base = { price: 4377.6, source: "gold-api" as const, asOf: WORLD.asOf };
  for (const pct of [0, -0.001, 0.004, -0.004]) {
    const out = formatMessage(
      { world: { ...base, changePct: pct }, vietnam: null, fx: FX },
      { timezone: TZ },
    );
    const line = out.match(/Day .*/)?.[0] ?? "";
    assert.equal(line, "Day ▬ 0.00%", `changePct ${pct} should read flat`);
    assert.ok(!line.includes("-0.00"), "no signed zero");
    assert.ok(!line.includes("▲") && !line.includes("▼"), "no directional arrow when flat");
  }
});

test("the arrow agrees with the digits shown, not the raw value", () => {
  const base = { price: 4377.6, source: "gold-api" as const, asOf: WORLD.asOf };
  const line = (pct: number) =>
    formatMessage(
      { world: { ...base, changePct: pct }, vietnam: null, fx: FX },
      { timezone: TZ },
    ).match(/Day .*/)?.[0];
  // Rounds up to a visible move → arrow appears.
  assert.equal(line(0.005), "Day ▲ +0.01%");
  assert.equal(line(-0.005), "Day ▼ -0.01%");
  // Rounds down to nothing → flat, matching the digits.
  assert.equal(line(0.0049), "Day ▬ 0.00%");
});

// ---- The gap section (PRD §4.4, FR-26 to FR-32) --------------------------------------

test("the gap section renders the sell-side figure and the rate", () => {
  const out = render(both);
  assert.match(out, /📊 <b>Vietnam vs World — SJC sell<\/b>/);
  // Sell 144.200.000 against theoretical from spot 4377.60 at 26.380.
  assert.match(out, /^\+[\d.]+ ₫ {3}\(\+\d+\.\d\d%\)$/m);
  assert.match(out, /💵 USD 26\.380 \(Vietcombank\)/);
});

/**
 * The ₫ amounts inside the gap block, as whole lines.
 *
 * Substring matching is unsafe here: the buy gap `509.518` is a substring of the sell gap
 * `3.509.518`, so `includes()` reports a figure as displayed when it is not. Compare whole
 * lines instead.
 */
function gapAmounts(message: string): string[] {
  const block = message.slice(message.indexOf("📊"));
  return block.split("\n").filter((line) => /^[+-][\d.]+ ₫/.test(line));
}

test("the gap block shows exactly one amount — the sell-side figure", () => {
  // FR-32 and PRD §13: the theoretical price and the buy-side gap are computed as a
  // correctness guard, not as output. One line means neither leaked.
  const out = render(both);
  const gap = computeGap(WORLD, VIETNAM, FX);
  assert.ok(gap);

  const amounts = gapAmounts(out);
  assert.equal(amounts.length, 1, `expected one amount, got ${JSON.stringify(amounts)}`);
  assert.match(
    amounts[0] ?? "",
    new RegExp(`^\\+${escapeRe(VND_FMT.format(Math.round(gap.sellGap)))} ₫`),
  );

  const theoretical = VND_FMT.format(Math.round(theoreticalPrice(WORLD.price, FX.rate)));
  assert.ok(!out.includes(theoretical), "theoretical must stay internal");
});

/** Escape a formatted number for use in a RegExp — `.` is the vi-VN group separator. */
function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

test("a missing exchange rate leaves both price sections intact", () => {
  // FR-22a.
  const out = render({ world: WORLD, vietnam: VIETNAM, fx: null });
  assert.match(out, /\$4,377\.60 \/oz/);
  assert.match(out, /144\.200\.000 ₫/);
  assert.match(out, /📊 <b>Vietnam vs World<\/b>\nunavailable right now/);
});

test("a negative gap renders with a minus sign, not a stray double sign", () => {
  // FR-15d: the sign carries the direction, so it must be exactly one character.
  const cheap = { ...VIETNAM, buy: 130_000_000, sell: 132_000_000 };
  const out = render({ world: WORLD, vietnam: cheap, fx: FX });
  assert.match(out, /^-[\d.]+ ₫ {3}\(-\d+\.\d\d%\)$/m);
  assert.ok(!out.includes("--"), "no doubled sign");
  assert.ok(!out.includes("+-"), "no mixed sign");
});

test("a futures-derived gap is flagged in the heading", () => {
  // FR-28.
  const out = render({ world: { ...WORLD, source: "yahoo-fallback" }, vietnam: VIETNAM, fx: FX });
  assert.match(out, /Vietnam vs World — SJC sell ⚠️ from futures price/);
});

// ---- /gap (FR-26) --------------------------------------------------------------------

test("formatGapMessage shows the gap without the price sections", () => {
  const out = formatGapMessage(both, { timezone: TZ, now: WORLD.asOf });
  assert.match(out, /📊 <b>Vietnam vs World — SJC sell<\/b>/);
  assert.ok(!out.includes("/oz"), "no world block");
  assert.ok(!out.includes("per lượng"), "no vietnam block");
  assert.match(out, /🕐 /, "still says when this was");
});

test("formatGapMessage always produces a reply, even with nothing available", () => {
  // FR-22 applies here too: silence is a failure.
  const out = formatGapMessage({ world: null, vietnam: null, fx: null }, { timezone: TZ });
  assert.ok(out.trim().length > 0);
  assert.match(out, /unavailable right now/i);
  for (const leak of ["undefined", "NaN", "null", "Invalid Date"]) {
    assert.ok(!out.includes(leak), `must not contain ${leak}`);
  }
});

// ---- FR-33: the gap says when its Vietnamese input is stale --------------------------

test("a stale Vietnam price puts the notice on the gap figure", () => {
  const stale = { ...VIETNAM, updatedAt: new Date("2026-08-15T02:21:15Z"), isStale: true };
  const out = render({ world: WORLD, vietnam: stale, fx: FX });

  // Same wording as the Vietnam section, so both plainly refer to one fact.
  const gapLine = gapAmounts(out)[0] ?? "";
  assert.match(gapLine, /⚠️ not updated today$/);

  // The gap is still shown — labelled, not suppressed.
  assert.match(gapLine, /^[+-][\d.]+ ₫/);
  assert.match(out, /💵 USD 26\.380 \(Vietcombank\)/);
});

test("a fresh Vietnam price leaves the gap figure unmarked", () => {
  const gapLine = gapAmounts(render(both))[0] ?? "";
  assert.ok(!gapLine.includes("⚠️"), `expected no notice, got ${gapLine}`);
});

test("both warnings appear together when the price is stale and the source fell back", () => {
  // They describe different problems — a futures-derived price and an out-of-date VN quote —
  // so one must not mask the other.
  const stale = { ...VIETNAM, isStale: true };
  const out = render({ world: { ...WORLD, source: "yahoo-fallback" }, vietnam: stale, fx: FX });
  assert.match(out, /Vietnam vs World — SJC sell ⚠️ from futures price/);
  assert.match(gapAmounts(out)[0] ?? "", /⚠️ not updated today$/);
});

test("formatGapMessage carries the staleness notice too", () => {
  // FR-33 applies wherever the gap is rendered, not just inside /price.
  const stale = { ...VIETNAM, isStale: true };
  const out = formatGapMessage({ world: WORLD, vietnam: stale, fx: FX }, { timezone: TZ });
  assert.match(out, /⚠️ not updated today/);
});
