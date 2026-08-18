import type { VietnamPrice } from "../types.ts";
import { type FetchLike, getJson, requirePositiveNumber } from "./http.ts";

/**
 * Vietnamese gold, as quoted by PNJ.
 *
 * **This is PNJ's price, not SJC's.** PNJ is a jewellery retailer that sells SJC-brand
 * bars, so its feed carries a `masp: "SJC"` row — but that is PNJ's counter price at the
 * branch named in `chinhanh`, not SJC the company's official published figure. Label it
 * accordingly (FR-15b). SJC's own endpoint is Cloudflare-gated and unusable (PRD §6.2).
 *
 * Two of the three PRD traps live in this file. Read §6.1 before changing anything here.
 *
 * @see PRD.md §6, §6.1 Traps 1 and 3, FR-15, FR-15a, FR-15b, FR-20, FR-21
 */

const PNJ_URL = "https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price";

/** The row we quote: `Vàng miếng SJC 999.9`, the bar most people mean by "gold price". */
const SJC_BAR = "SJC";

/**
 * Trap 1 (PRD §6.1). Feed values are in units of 10,000 VND per lượng: `14420` means
 * 144,200,000 ₫. Miss this and you print `14.420 ₫` — wrong by four orders of magnitude
 * but still shaped like a price, which is why it survives a casual glance.
 */
const VND_PER_UNIT = 10_000;

/** Sanity bounds for a lượng of gold in VND. A missed multiplier lands far below these. */
const MIN_PLAUSIBLE_VND = 50_000_000;
const MAX_PLAUSIBLE_VND = 500_000_000;

/**
 * PNJ timestamps are Vietnam counter time, whatever `TIMEZONE` is set to for display.
 * Vietnam has observed a fixed UTC+7 with no daylight saving since 1975, but the offset
 * is derived rather than hardcoded so a zone-database change cannot silently skew it.
 */
const PNJ_TIMEZONE = "Asia/Ho_Chi_Minh";

/** `DD/MM/YYYY HH:mm:ss` — PNJ's own format, and emphatically not ISO 8601. */
const UPDATE_DATE_PATTERN = /^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2}):(\d{2})$/;

/** A date rendered `DD/MM/YYYY` in the given zone, for comparing calendar days. */
function dayIn(timeZone: string, at: Date): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(at);
}

/** An instant rendered back in PNJ's own `DD/MM/YYYY HH:mm:ss` format, in Vietnam time. */
function pnjTimestamp(at: Date): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: PNJ_TIMEZONE,
    hourCycle: "h23",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const field = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${field("day")}/${field("month")}/${field("year")} ${field("hour")}:${field("minute")}:${field("second")}`;
}

/** How far `timeZone` sits from UTC at `at`, in milliseconds. */
function zoneOffsetMs(timeZone: string, at: Date): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const field = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asIfUtc = Date.UTC(
    field("year"),
    field("month") - 1,
    field("day"),
    field("hour"),
    field("minute"),
    field("second"),
  );
  return asIfUtc - at.getTime();
}

/**
 * Parse PNJ's `updateDate` into an instant.
 *
 * Trap 3 (PRD §6.1). **Never pass this string to `new Date()`.** `new Date("17/08/2026")`
 * yields `Invalid Date` — which is still typed `Date`, so neither the compiler nor a
 * casual read will catch it, and the failure only appears as `NaN` in a rendered message.
 *
 * The components are Vietnam local time, so they are shifted by that zone's offset rather
 * than the host's.
 */
export function parsePnjDate(raw: string): Date {
  const match = UPDATE_DATE_PATTERN.exec(raw.trim());
  if (!match)
    throw new Error(`PNJ updateDate: expected DD/MM/YYYY HH:mm:ss, got ${JSON.stringify(raw)}`);

  const [, dd, mm, yyyy, hh, min, ss] = match as unknown as string[];
  const naiveUtc = Date.UTC(
    Number(yyyy),
    Number(mm) - 1,
    Number(dd),
    Number(hh),
    Number(min),
    Number(ss),
  );
  if (Number.isNaN(naiveUtc)) throw new Error(`PNJ updateDate: unparseable ${JSON.stringify(raw)}`);

  // Correct the naive reading by the zone's offset at that moment.
  const instant = new Date(naiveUtc - zoneOffsetMs(PNJ_TIMEZONE, new Date(naiveUtc)));
  if (Number.isNaN(instant.getTime()))
    throw new Error(`PNJ updateDate: unparseable ${JSON.stringify(raw)}`);
  /**
   * BUG-013: the pattern validates shape, not ranges, and `Date.UTC` rolls out-of-range
   * components over in silence — `32/13/2026 25:70:70` becomes February 2027. Rendering
   * the instant back and demanding it match rejects every rollover, including time-only
   * ones like `13:70:00` that stay on the same calendar day.
   *
   * A wrong-but-plausible timestamp is worse than an outright failure here: it would be
   * shown as PNJ's real quote time and would silently skew `isStale`.
   */
  if (pnjTimestamp(instant) !== `${dd}/${mm}/${yyyy} ${hh}:${min}:${ss}`) {
    throw new Error(`PNJ updateDate: impossible date ${JSON.stringify(raw)}`);
  }

  return instant;
}

/** One row of PNJ's product table, before validation. */
type PnjRow = { masp?: unknown; tensp?: unknown; giaban?: unknown; giamua?: unknown };

/**
 * Fetch PNJ's SJC-bar quote.
 *
 * @param fetchFn Injectable for tests; defaults to the global `fetch`.
 * @param options.timezone Zone the staleness check is evaluated in; defaults to Vietnam.
 * @param options.now Injectable clock, so staleness can be tested against a fixed date.
 * @throws Error when the feed is unreachable, the SJC row is absent, or a value is unusable.
 */
export async function fetchVietnamPrice(
  fetchFn: FetchLike = fetch,
  options: { timezone?: string; now?: Date } = {},
): Promise<VietnamPrice> {
  const timezone = options.timezone ?? PNJ_TIMEZONE;
  const now = options.now ?? new Date();

  const data = (await getJson(PNJ_URL, fetchFn)) as {
    data?: PnjRow[];
    chinhanh?: unknown;
    updateDate?: unknown;
  };

  const row = data?.data?.find((r) => r.masp === SJC_BAR);
  if (!row) {
    // PNJ changed its product codes — fetch the raw response and see what `masp` values exist.
    throw new Error(`PNJ: no row with masp === "${SJC_BAR}"`);
  }

  const buy = requirePositiveNumber(row.giamua, "PNJ giamua") * VND_PER_UNIT;
  const sell = requirePositiveNumber(row.giaban, "PNJ giaban") * VND_PER_UNIT;

  // Trap 1 guard: a missed multiplier lands ~4 orders low but still looks price-shaped,
  // so bound it rather than trusting the arithmetic to stay right.
  for (const [label, value] of [
    ["buy", buy],
    ["sell", sell],
  ] as const) {
    if (value < MIN_PLAUSIBLE_VND || value > MAX_PLAUSIBLE_VND) {
      throw new Error(
        `PNJ ${label} ${value.toLocaleString("vi-VN")} ₫ is outside the plausible range for a lượng — check the x${VND_PER_UNIT} multiplier`,
      );
    }
  }

  const updatedAt = parsePnjDate(String(data?.updateDate ?? ""));

  return {
    buy,
    sell,
    label:
      typeof row.tensp === "string" && row.tensp.trim() ? row.tensp.trim() : "Vàng miếng SJC 999.9",
    branch:
      typeof data?.chinhanh === "string" && data.chinhanh.trim() ? data.chinhanh.trim() : "unknown",
    updatedAt,
    // FR-15a. Vietnamese counters do not quote at weekends, so this is routinely true on
    // a Sunday — a visible flag, not an error.
    isStale: dayIn(timezone, updatedAt) !== dayIn(timezone, now),
  };
}
