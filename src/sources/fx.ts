import type { FxRate } from "../types.ts";
import { type FetchLike, getJson } from "./http.ts";

/**
 * USD/VND from Vietcombank, for the import-parity gap (PRD §4.4).
 *
 * **Which rate matters more than it looks.** We take Vietcombank's *sell* rate — what it
 * charges to sell you dollars — because import parity means what an importer actually pays
 * for currency, not the interbank rate nobody transacts at. Trap 4 (PRD §6.1) has the
 * numbers: a 1.46% spread between candidate rates moves the resulting gap by 68% of its own
 * size, and every candidate produces a plausible-looking figure.
 *
 * @see PRD.md §6, §6.1 Trap 4, FR-29, FR-20, FR-21
 */

const VCB_URL = "https://www.vietcombank.com.vn/api/exchangerates?date=now";

/** The row we want out of ~20 currencies. */
const USD = "USD";

/**
 * Sanity bounds for VND per USD. USD/VND has sat in the 20,000s for years and moves
 * slowly, so anything outside this is a changed response shape rather than a market event.
 * Same defensive instinct as Trap 1's magnitude guard in `vietnam.ts`.
 */
const MIN_PLAUSIBLE_RATE = 15_000;
const MAX_PLAUSIBLE_RATE = 50_000;

type VcbRow = { currencyCode?: unknown; sell?: unknown };

/**
 * Parse one of Vietcombank's rate fields.
 *
 * The API returns rates as **strings** (`"26380.00"`), not numbers, so a numeric guard
 * applied to the raw field would reject every valid response. Convert first, then validate.
 */
function parseRate(raw: unknown, label: string): number {
  if (typeof raw !== "string" && typeof raw !== "number") {
    throw new Error(
      `Vietcombank ${label}: expected a string or number, got ${JSON.stringify(raw)}`,
    );
  }

  // Defensive against thousands separators: observed bare, but the XML feed uses commas.
  const value = Number(typeof raw === "string" ? raw.replace(/,/g, "") : raw);
  if (!Number.isFinite(value) || value <= 0) {
    throw new Error(`Vietcombank ${label}: not a usable number, got ${JSON.stringify(raw)}`);
  }
  if (value < MIN_PLAUSIBLE_RATE || value > MAX_PLAUSIBLE_RATE) {
    throw new Error(
      `Vietcombank ${label} ${value} is outside the plausible range for VND per USD — check the response shape`,
    );
  }
  return value;
}

/**
 * Vietcombank's `UpdatedDate` is genuine ISO 8601 with an offset
 * (`"2026-08-18T10:24:25+07:00"`), so `new Date()` is correct here.
 *
 * This is the opposite of PNJ's `updateDate` (Trap 3), and the resemblance is itself a
 * trap: do not "fix" this by routing it through the `DD/MM/YYYY` parser in `vietnam.ts`.
 * Falls back to our fetch time if the field is missing, since the rate is still usable.
 */
function parseUpdatedDate(raw: unknown): Date {
  if (typeof raw !== "string") return new Date();
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

/**
 * Fetch Vietcombank's USD selling rate.
 *
 * @param fetchFn Injectable for tests; defaults to the global `fetch`.
 * @throws Error when the feed is unreachable, the USD row is absent, or the rate is unusable.
 */
export async function fetchUsdVndRate(fetchFn: FetchLike = fetch): Promise<FxRate> {
  const data = (await getJson(VCB_URL, fetchFn)) as { Data?: VcbRow[]; UpdatedDate?: unknown };

  const row = data?.Data?.find((r) => r.currencyCode === USD);
  if (!row) {
    // Vietcombank changed its response — fetch it raw and see what currencyCodes exist.
    throw new Error(`Vietcombank: no row with currencyCode === "${USD}"`);
  }

  return {
    rate: parseRate(row.sell, "USD sell"),
    source: "vcb-sell",
    asOf: parseUpdatedDate(data?.UpdatedDate),
  };
}
