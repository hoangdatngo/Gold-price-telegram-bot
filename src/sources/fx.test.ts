import assert from "node:assert/strict";
import { test } from "node:test";
import { fetchUsdVndRate } from "./fx.ts";
import type { FetchLike } from "./http.ts";

/**
 * Network is always stubbed. The fixture mirrors the live Vietcombank payload captured in
 * PRD §6 — note the rates arrive as strings, which is the detail that breaks naive parsing.
 */

const USD_ROW = {
  currencyName: "US DOLLAR",
  currencyCode: "USD",
  cash: "25970.00",
  transfer: "26000.00",
  sell: "26380.00",
};

function body(over: Record<string, unknown> = {}) {
  return {
    Count: 20,
    UpdatedDate: "2026-08-18T10:24:25+07:00",
    Data: [USD_ROW, { currencyCode: "EUR", cash: "29544.00", sell: "30500.00" }],
    ...over,
  };
}

const stub =
  (payload: unknown): FetchLike =>
  async () => ({ ok: true, status: 200, json: async () => payload });

test("reads Vietcombank's USD sell rate, not cash or transfer", async () => {
  const r = await fetchUsdVndRate(stub(body()));
  // FR-29 and Trap 4: the sell rate is what an importer pays. cash 25970 / transfer 26000
  // are both present in the same row and would each yield a materially different gap.
  assert.equal(r.rate, 26_380);
  assert.equal(r.source, "vcb-sell");
});

test("converts the string the API actually returns", async () => {
  // The rates are strings — a numeric guard on the raw field rejects every valid response.
  const r = await fetchUsdVndRate(stub(body()));
  assert.equal(typeof r.rate, "number");
});

test("picks the USD row rather than the first currency listed", async () => {
  const eurFirst = body({ Data: [{ currencyCode: "EUR", sell: "30500.00" }, USD_ROW] });
  const r = await fetchUsdVndRate(stub(eurFirst));
  assert.equal(r.rate, 26_380);
});

test("parses UpdatedDate, which really is ISO 8601 here", async () => {
  // Deliberately unlike PNJ's DD/MM/YYYY (Trap 3): new Date() is correct for this field.
  const r = await fetchUsdVndRate(stub(body()));
  assert.equal(r.asOf.toISOString(), "2026-08-18T03:24:25.000Z");
});

test("falls back to fetch time when UpdatedDate is missing or unparseable", async () => {
  const before = Date.now();
  const r = await fetchUsdVndRate(stub(body({ UpdatedDate: "not a date" })));
  // The rate is still usable, so a bad timestamp must not throw the whole source away.
  assert.ok(r.asOf.getTime() >= before);
  assert.equal(r.rate, 26_380);
});

test("throws a clear error when the USD row is gone", async () => {
  const noUsd = body({ Data: [{ currencyCode: "EUR", sell: "30500.00" }] });
  await assert.rejects(() => fetchUsdVndRate(stub(noUsd)), /currencyCode/);
});

test("rejects a rate outside the plausible range for VND per USD", async () => {
  // e.g. a response that switched to USD-per-VND, or dropped a factor.
  const wrongScale = body({ Data: [{ ...USD_ROW, sell: "26.38" }] });
  await assert.rejects(() => fetchUsdVndRate(stub(wrongScale)), /plausible range/);
});

test("rejects a non-numeric rate rather than yielding NaN", async () => {
  const garbage = body({ Data: [{ ...USD_ROW, sell: "unavailable" }] });
  await assert.rejects(() => fetchUsdVndRate(stub(garbage)), /usable number/);
});

test("rejects a missing sell field", async () => {
  const noSell = body({ Data: [{ currencyCode: "USD", cash: "25970.00" }] });
  await assert.rejects(() => fetchUsdVndRate(stub(noSell)), /expected a string or number/);
});

test("a 200 with a changed shape throws rather than yielding undefined", async () => {
  await assert.rejects(() => fetchUsdVndRate(stub({ rates: { USD: 26380 } })), /currencyCode/);
});

test("treats a non-2xx response as a failure", async () => {
  const failing: FetchLike = async () => ({
    ok: false,
    status: 503,
    json: async () => ({}),
  });
  await assert.rejects(() => fetchUsdVndRate(failing), /HTTP 503/);
});

test("sends a timeout signal and a User-Agent", async () => {
  let seen: { signal?: AbortSignal; headers?: Record<string, string> } | undefined;
  const spy: FetchLike = async (_url, init) => {
    seen = init;
    return { ok: true, status: 200, json: async () => body() };
  };
  await fetchUsdVndRate(spy);
  // FR-20, FR-21.
  assert.ok(seen?.signal instanceof AbortSignal);
  assert.match(seen?.headers?.["User-Agent"] ?? "", /Mozilla/);
});
