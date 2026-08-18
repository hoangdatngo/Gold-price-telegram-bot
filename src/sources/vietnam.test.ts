import assert from "node:assert/strict";
import { test } from "node:test";
import type { FetchLike } from "./http.ts";
import { fetchVietnamPrice, parsePnjDate } from "./vietnam.ts";

/**
 * Network is always stubbed: these must pass offline and must not go red because gold
 * moved. Fixtures mirror the real payload captured in PRD §6.
 */

const SJC_ROW = { masp: "SJC", tensp: "Vàng miếng SJC 999.9", giaban: 14420, giamua: 14120 };

function body(over: Record<string, unknown> = {}) {
  return {
    data: [SJC_ROW, { masp: "N24K", tensp: "Nhẫn Trơn PNJ 999.9", giaban: 14390, giamua: 14030 }],
    chinhanh: "hochiminh",
    updateDate: "17/08/2026 13:17:24",
    ...over,
  };
}

const stub =
  (payload: unknown): FetchLike =>
  async () => ({
    ok: true,
    status: 200,
    json: async () => payload,
  });

/** 17 Aug 2026, mid-afternoon in Vietnam — the same calendar day as the fixture. */
const SAME_DAY = new Date("2026-08-17T08:00:00Z");

// ---- Trap 1: the x10,000 multiplier -----------------------------------------------

test("applies the x10,000 multiplier to buy and sell", async () => {
  const r = await fetchVietnamPrice(stub(body()), { now: SAME_DAY });
  // Trap 1: 14420 in the feed means 144,200,000 ₫ per lượng.
  assert.equal(r.sell, 144_200_000);
  assert.equal(r.buy, 141_200_000);
});

test("rejects a sell price outside the plausible range for a lượng", async () => {
  // A missed multiplier lands ~4 orders low but still looks price-shaped.
  const unmultiplied = { ...SJC_ROW, giaban: 1442, giamua: 1412 };
  await assert.rejects(
    () => fetchVietnamPrice(stub(body({ data: [unmultiplied] })), { now: SAME_DAY }),
    /plausible range|multiplier/,
  );
});

test("rejects an implausibly large value too", async () => {
  const inflated = { ...SJC_ROW, giaban: 14_420_000, giamua: 14_120_000 };
  await assert.rejects(
    () => fetchVietnamPrice(stub(body({ data: [inflated] })), { now: SAME_DAY }),
    /plausible range|multiplier/,
  );
});

// ---- Trap 3: DD/MM/YYYY parsing ----------------------------------------------------

test("parses PNJ's DD/MM/YYYY HH:mm:ss into the right instant", async () => {
  const at = parsePnjDate("17/08/2026 13:17:24");
  assert.ok(!Number.isNaN(at.getTime()), "must not be Invalid Date");
  // 13:17:24 Vietnam (UTC+7) is 06:17:24 UTC.
  assert.equal(at.toISOString(), "2026-08-17T06:17:24.000Z");
});

test("new Date() genuinely cannot parse this format", () => {
  // Documents *why* the custom parser exists. Invalid Date is still typed Date, so
  // neither the compiler nor a casual read catches the mistake.
  assert.ok(Number.isNaN(new Date("17/08/2026").getTime()));
  assert.ok(Number.isNaN(new Date("17/08/2026 13:17:24").getTime()));
});

test("rejects a timestamp that is not in PNJ's format", () => {
  for (const bad of ["2026-08-17T13:17:24Z", "17-08-2026 13:17:24", "", "tomorrow"]) {
    assert.throws(() => parsePnjDate(bad), /DD\/MM\/YYYY/, `should reject ${JSON.stringify(bad)}`);
  }
});

// ---- FR-15a: staleness -------------------------------------------------------------

test("is not stale when PNJ quoted today", async () => {
  const r = await fetchVietnamPrice(stub(body()), { now: SAME_DAY });
  assert.equal(r.isStale, false);
});

test("is stale when PNJ's quote is from a previous day", async () => {
  // The real weekend case: fetched Sunday, quoted Saturday.
  const r = await fetchVietnamPrice(stub(body({ updateDate: "15/08/2026 09:21:15" })), {
    now: new Date("2026-08-16T03:00:00Z"),
  });
  assert.equal(r.isStale, true);
});

test("staleness is judged in the configured zone, not the host's", async () => {
  // 2026-08-17T19:00Z is still 17 Aug in Vietnam (02:00 on the 18th) — no.
  // Pick a moment that is a DIFFERENT calendar day in UTC than in Vietnam:
  // 2026-08-17T18:00Z is 18 Aug 01:00 in Vietnam.
  const at = new Date("2026-08-17T18:00:00Z");
  const inVietnam = await fetchVietnamPrice(stub(body()), {
    now: at,
    timezone: "Asia/Ho_Chi_Minh",
  });
  const inUtc = await fetchVietnamPrice(stub(body()), { now: at, timezone: "UTC" });
  // Fixture is quoted 17/08 13:17 Vietnam. In Vietnam "now" is the 18th → stale.
  assert.equal(inVietnam.isStale, true);
  // In UTC the quote instant (06:17Z) and now (18:00Z) are both the 17th → not stale.
  assert.equal(inUtc.isStale, false);
});

// ---- Attribution and shape ---------------------------------------------------------

test("carries the product label and branch for honest attribution", async () => {
  // FR-15b: this must read as PNJ's quote, never as an official SJC price.
  const r = await fetchVietnamPrice(stub(body()), { now: SAME_DAY });
  assert.equal(r.label, "Vàng miếng SJC 999.9");
  assert.equal(r.branch, "hochiminh");
});

test("picks the SJC bar, not the first row or the ring gold", async () => {
  const reordered = body({
    data: [{ masp: "N24K", tensp: "Nhẫn Trơn PNJ 999.9", giaban: 14390, giamua: 14030 }, SJC_ROW],
  });
  const r = await fetchVietnamPrice(stub(reordered), { now: SAME_DAY });
  assert.equal(r.sell, 144_200_000);
  assert.equal(r.label, "Vàng miếng SJC 999.9");
});

test("throws a clear error when the SJC row is gone", async () => {
  // PNJ changing its product codes is the realistic upstream break.
  await assert.rejects(
    () =>
      fetchVietnamPrice(stub(body({ data: [{ masp: "N24K", giaban: 1, giamua: 1 }] })), {
        now: SAME_DAY,
      }),
    /masp === "SJC"/,
  );
});

test("throws when a price field is not a number", async () => {
  await assert.rejects(
    () =>
      fetchVietnamPrice(stub(body({ data: [{ ...SJC_ROW, giaban: "14420" }] })), { now: SAME_DAY }),
    /positive number/,
  );
});

test("treats a non-2xx response as a failure", async () => {
  const failing: FetchLike = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(() => fetchVietnamPrice(failing, { now: SAME_DAY }), /503/);
});

test("sends a timeout signal and a User-Agent", async () => {
  // FR-20 and FR-21, asserted rather than assumed.
  let signal = false;
  let ua: string | undefined;
  const spy: FetchLike = async (_url, init) => {
    signal = init?.signal instanceof AbortSignal;
    ua = init?.headers?.["User-Agent"];
    return { ok: true, status: 200, json: async () => body() };
  };
  await fetchVietnamPrice(spy, { now: SAME_DAY });
  assert.ok(signal);
  assert.match(ua ?? "", /Mozilla/);
});

test("rejects impossible dates instead of rolling them over", async () => {
  // BUG-013. The pattern validates shape, not ranges, and Date.UTC rolls over silently:
  // 32/13/2026 used to parse to February 2027 with no error. A wrong-but-plausible
  // timestamp is worse than a failure — it would display as PNJ's real quote time and
  // skew isStale.
  for (const impossible of [
    "32/13/2026 25:70:70",
    "00/00/2026 00:00:00",
    "31/02/2026 12:00:00",
    // Time-only rollover: stays on the same calendar day, so a date-only check misses it.
    "17/08/2026 13:70:00",
    "17/08/2026 24:00:00",
  ]) {
    assert.throws(() => parsePnjDate(impossible), /impossible date/, `should reject ${impossible}`);
  }
});

test("a valid timestamp still survives the round-trip check", () => {
  assert.equal(parsePnjDate("17/08/2026 13:17:24").toISOString(), "2026-08-17T06:17:24.000Z");
  // Boundaries that are legal and must not be rejected.
  assert.ok(!Number.isNaN(parsePnjDate("01/01/2026 00:00:00").getTime()));
  assert.ok(!Number.isNaN(parsePnjDate("31/12/2026 23:59:59").getTime()));
  assert.ok(!Number.isNaN(parsePnjDate("29/02/2028 12:00:00").getTime()), "leap day");
});
