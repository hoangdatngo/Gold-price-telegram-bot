import { computeGap } from "./gap.ts";
import { fetchUsdVndRate } from "./sources/fx.ts";
import type { FetchLike } from "./sources/http.ts";
import { fetchVietnamPrice } from "./sources/vietnam.ts";
import { fetchWorldPrice } from "./sources/world.ts";
import type { GoldGap, PriceSnapshot, VietnamPrice, WorldPrice } from "./types.ts";

/**
 * Reads both markets and composes the Telegram message.
 *
 * This module owns presentation only — it performs no HTTP of its own, delegating that
 * to `sources/*` (TECHNICAL_GUIDELINES.md §3.2).
 *
 * Almost every branch here exists because a source can be absent. That nullable matrix
 * is the whole reason the project is in TypeScript: the compiler enumerates the cases
 * this function has to answer for.
 *
 * @see PRD.md §5 (message spec), FR-12 to FR-16, FR-19, FR-22
 */

const DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh";

/** FR-12. Locale is fixed so output never depends on the host. */
const USD = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const VND = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 0 });

/**
 * Escape the three characters Telegram's HTML parser treats as markup.
 *
 * Applied to every value that came from an upstream. A product name is attacker-adjacent
 * data: we do not control PNJ's `tensp`, so it never reaches Telegram unescaped.
 */
function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Date and time in a given zone, `DD/MM/YYYY HH:mm`. Never the host default (FR-12). */
function clock(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hourCycle: "h23",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(at);
  const field = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${field("day")}/${field("month")}/${field("year")} ${field("hour")}:${field("minute")}`;
}

/** The zone's short offset, e.g. `GMT+7`, so the reader knows which clock they are seeing. */
function offsetLabel(at: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    timeZoneName: "shortOffset",
  }).formatToParts(at);
  return parts.find((part) => part.type === "timeZoneName")?.value ?? timeZone;
}

/**
 * The world block.
 *
 * When we fell back to Yahoo the figure is COMEX futures, not spot, and the heading says
 * so (FR-17). Quietly presenting futures under an "XAU/USD" heading would be Trap 2
 * reaching the user.
 */
function worldBlock(world: WorldPrice | null, timeZone: string): string {
  if (!world) return "🌍 <b>World</b>\nunavailable right now";

  const heading =
    world.source === "gold-api" ? "World — XAU/USD" : "World — Gold futures (COMEX GC=F)";

  const lines = [`🌍 <b>${escapeHtml(heading)}</b>`, `$${USD.format(world.price)} /oz`];

  // FR-13. Omit the line entirely when there is no change — never render null or NaN.
  if (world.changePct !== null) {
    /**
     * BUG-015: branch on the ROUNDED value, so the arrow agrees with the digits beside
     * it. Testing the raw number made a flat market render "▲ +0.00%" — the arrow is
     * what a reader takes in at a glance, and on a quiet day it said the wrong thing.
     */
    const shown = Number(world.changePct.toFixed(2));
    const arrow = shown > 0 ? "▲" : shown < 0 ? "▼" : "▬";
    const sign = shown > 0 ? "+" : shown < 0 ? "-" : "";
    lines.push(`Day ${arrow} ${sign}${Math.abs(shown).toFixed(2)}%`);
  }

  // FR-14. Our fetch time: the world feed is live, so this is the honest stamp.
  lines.push(`🕐 ${clock(world.asOf, timeZone)} (${offsetLabel(world.asOf, timeZone)})`);
  return lines.join("\n");
}

/**
 * The Vietnam block.
 *
 * Attribution is a requirement, not decoration (FR-15b): this is PNJ's counter price for
 * SJC-brand bars at a named branch, never SJC's official figure.
 */
function vietnamBlock(vietnam: VietnamPrice | null, timeZone: string): string {
  if (!vietnam) return "🇻🇳 <b>Vietnam</b>\nunavailable right now";

  const lines = [
    `🇻🇳 <b>Vietnam — SJC bar @ PNJ (${escapeHtml(vietnam.branch)})</b>`,
    `Buy   ${VND.format(vietnam.buy)} ₫`,
    `Sell  ${VND.format(vietnam.sell)} ₫`,
    "per lượng",
  ];

  // FR-15. PNJ's own quote time, never ours — the two clocks diverge at weekends (Trap 3).
  const stamp = `🕐 ${clock(vietnam.updatedAt, timeZone)} · PNJ`;
  // FR-15a. Routine on a Sunday: a visible flag, not an error.
  lines.push(vietnam.isStale ? `${stamp} ⚠️ not updated today` : stamp);
  return lines.join("\n");
}

/**
 * The gap block (PRD §4.4).
 *
 * Shows the sell-side figure only. The theoretical price and the buy-side gap are computed
 * but not rendered — the owner tracks what he would actually pay, and the buy side earns
 * its keep as a correctness guard rather than as display (FR-32).
 *
 * The rate is printed because it is the volatile input: without it, a bad exchange rate is
 * indistinguishable from a real market move (Trap 4).
 */
function gapBlock(gap: GoldGap | null): string {
  // FR-31. Needs all three inputs; a partial answer would be a wrong one.
  if (!gap) return "📊 <b>Vietnam vs World</b>\nunavailable right now";

  const heading = gap.fromFallbackPrice
    ? // FR-28. ~$50 of basis is ~1.6M ₫ on the gap, so say where the number came from
      // rather than let a futures-derived figure pass as spot-based.
      "Vietnam vs World — SJC sell ⚠️ from futures price"
    : "Vietnam vs World — SJC sell";

  // FR-15d. The sign carries the direction: + means Vietnamese gold is the dearer side.
  const sign = gap.sellGap >= 0 ? "+" : "-";
  const pct = `${sign}${Math.abs(gap.sellGapPct).toFixed(2)}%`;

  /**
   * FR-33. Wording deliberately identical to the Vietnam section's, so both plainly refer to
   * one fact rather than reading as two separate problems. The gap is still shown — the
   * Vietnam block's warning says the price is old, which is not the same as saying the gap
   * derived from it has drifted.
   */
  const figure = `${sign}${VND.format(Math.abs(gap.sellGap))} ₫   (${pct})`;

  return [
    `📊 <b>${escapeHtml(heading)}</b>`,
    gap.fromStalePrice ? `${figure}  ⚠️ not updated today` : figure,
    `💵 USD ${VND.format(gap.rate)} (Vietcombank)`,
  ].join("\n");
}

/**
 * Fetch all three upstreams, tolerating any of them failing.
 *
 * `Promise.allSettled`, never `Promise.all` (FR-16) — one dead upstream must not cancel
 * the others. Failures are logged so an operator can see which source is down, and
 * surface to the caller as `null`.
 */
export async function getSnapshot(
  options: { timezone?: string; fetchFn?: FetchLike; now?: Date } = {},
): Promise<PriceSnapshot> {
  const timezone = options.timezone ?? DEFAULT_TIMEZONE;
  const fetchFn = options.fetchFn ?? fetch;

  const [world, vietnam, fx] = await Promise.allSettled([
    fetchWorldPrice(fetchFn),
    fetchVietnamPrice(fetchFn, { timezone, now: options.now }),
    fetchUsdVndRate(fetchFn),
  ]);

  if (world.status === "rejected") console.error("[world]", world.reason);
  if (vietnam.status === "rejected") console.error("[vietnam]", vietnam.reason);
  if (fx.status === "rejected") console.error("[fx]", fx.reason);

  return {
    world: world.status === "fulfilled" ? world.value : null,
    vietnam: vietnam.status === "fulfilled" ? vietnam.value : null,
    // FR-22a. No fallback rate: a substituted one would move the gap by more than the gap
    // is worth, so the gap goes unavailable rather than becoming confidently wrong.
    fx: fx.status === "fulfilled" ? fx.value : null,
  };
}

/**
 * Compose the message. Always returns something printable.
 *
 * FR-22: total source failure yields an explanation, never silence and never a throw.
 * A section that failed says so while the other still renders (FR-15c, FR-19).
 */
export function formatMessage(
  snapshot: PriceSnapshot,
  options: { timezone?: string; now?: Date } = {},
): string {
  const timeZone = options.timezone ?? DEFAULT_TIMEZONE;
  const now = options.now ?? new Date();

  if (!snapshot.world && !snapshot.vietnam) {
    return [
      "🥇 <b>Gold Price</b>",
      "",
      "Both price sources are unavailable right now. Please try again shortly.",
      "",
      `🕐 ${clock(now, timeZone)} (${offsetLabel(now, timeZone)})`,
    ].join("\n");
  }

  return [
    "🥇 <b>Gold Price</b>",
    "",
    worldBlock(snapshot.world, timeZone),
    "",
    vietnamBlock(snapshot.vietnam, timeZone),
    "",
    // FR-30. The gap rides along with /price, and therefore with the scheduled push.
    gapBlock(computeGap(snapshot.world, snapshot.vietnam, snapshot.fx)),
  ].join("\n");
}

/**
 * Compose the standalone `/gap` reply — the same block, without the price sections.
 *
 * FR-26. Always returns something printable, for the same reason `formatMessage` does:
 * a missing input degrades to an explanation, never silence (FR-22, FR-31).
 */
export function formatGapMessage(
  snapshot: PriceSnapshot,
  options: { timezone?: string; now?: Date } = {},
): string {
  const timeZone = options.timezone ?? DEFAULT_TIMEZONE;
  const now = options.now ?? new Date();
  const gap = computeGap(snapshot.world, snapshot.vietnam, snapshot.fx);

  return [
    "🥇 <b>Gold Price</b>",
    "",
    gapBlock(gap),
    "",
    `🕐 ${clock(now, timeZone)} (${offsetLabel(now, timeZone)})`,
  ].join("\n");
}
