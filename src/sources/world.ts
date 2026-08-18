import type { WorldPrice } from "../types.ts";
import { type FetchLike, getJson, isPositiveNumber, requirePositiveNumber } from "./http.ts";

/**
 * World gold price.
 *
 * Two upstreams with distinct jobs, and keeping them distinct *is* Trap 2 (PRD §6.1):
 *
 * - **gold-api** gives spot XAU/USD. This is the figure we display, because it matches
 *   the TradingView XAU/USD chart the message's button opens.
 * - **Yahoo GC=F** gives COMEX futures plus a previous close. Used *only* to derive the
 *   day change, since gold-api returns no previous close.
 *
 * The two differ by roughly $50–60. That is contango, not an error — never reconcile them.
 *
 * @see PRD.md §6, FR-14, FR-17, FR-18, FR-20, FR-21
 */

const SPOT_URL = "https://api.gold-api.com/price/XAU";
const FUTURES_URL = "https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1d&range=1d";

/** Spot XAU/USD, USD per troy ounce. */
async function fetchSpot(fetchFn: FetchLike): Promise<number> {
  const data = (await getJson(SPOT_URL, fetchFn)) as { price?: unknown };
  return requirePositiveNumber(data?.price, "gold-api price");
}

/**
 * COMEX futures last trade, plus the previous close when it is usable.
 *
 * BUG-011: these two fields have different jobs — `price` is the FR-17 fallback price,
 * `prevClose` only feeds the day change — so their validation must stay independent.
 * Rejecting the whole fetch over a bad `prevClose` used to throw away a perfectly good
 * fallback price, turning a missing day change into a missing price.
 */
async function fetchFutures(
  fetchFn: FetchLike,
): Promise<{ price: number; prevClose: number | null }> {
  const data = (await getJson(FUTURES_URL, fetchFn)) as {
    chart?: {
      result?: { meta?: { regularMarketPrice?: unknown; chartPreviousClose?: unknown } }[];
    };
  };
  const meta = data?.chart?.result?.[0]?.meta;
  return {
    price: requirePositiveNumber(meta?.regularMarketPrice, "yahoo regularMarketPrice"),
    // Soft: absent or unusable simply means no day change (FR-18). Positivity also
    // matters because this is a divisor — zero would yield Infinity.
    prevClose: isPositiveNumber(meta?.chartPreviousClose) ? meta.chartPreviousClose : null,
  };
}

/** Why a settled promise failed, for an error message that names both upstreams. */
function reasonOf(result: PromiseSettledResult<unknown>): string {
  return result.status === "rejected" ? String(result.reason) : "ok";
}

/**
 * Fetch the world price, degrading rather than failing whenever it can.
 *
 * - Both up → spot price with a day change (FR-14).
 * - gold-api down → Yahoo's futures price, labelled `yahoo-fallback` so the caller can
 *   say so honestly (FR-17).
 * - No usable previous close → price with no day change. FR-18 says omit it, never
 *   fabricate one.
 * - Both down → throw, and let the caller decide how to degrade (FR-22).
 *
 * @param fetchFn Injectable for tests; defaults to the global `fetch`.
 * @throws Error naming both upstream failures, when neither responded usefully.
 */
export async function fetchWorldPrice(fetchFn: FetchLike = fetch): Promise<WorldPrice> {
  // Our own fetch time — the world feed is live, so this is the honest stamp (FR-14).
  const asOf = new Date();

  // allSettled, never all: one upstream failing must not cancel the other (FR-16).
  const [spot, futures] = await Promise.allSettled([fetchSpot(fetchFn), fetchFutures(fetchFn)]);

  let price: number;
  let source: WorldPrice["source"];
  if (spot.status === "fulfilled") {
    price = spot.value;
    source = "gold-api";
  } else if (futures.status === "fulfilled") {
    price = futures.value.price;
    source = "yahoo-fallback";
  } else {
    throw new Error(
      `world price unavailable — gold-api: ${reasonOf(spot)}; yahoo: ${reasonOf(futures)}`,
    );
  }

  /**
   * Percentage only, never an absolute (BUG-012). Spot and futures track the same
   * underlying, so the futures' percentage move is a sound proxy for spot's. Their
   * absolute moves are not interchangeable — anchored to price levels ~$50 apart,
   * a futures dollar change rendered beside a spot price implies a series that never
   * existed. That is Trap 2 in another guise.
   */
  let changePct: number | null = null;
  if (futures.status === "fulfilled" && futures.value.prevClose !== null) {
    const { price: last, prevClose } = futures.value;
    changePct = ((last - prevClose) / prevClose) * 100;
  }

  return { price, changePct, source, asOf };
}
