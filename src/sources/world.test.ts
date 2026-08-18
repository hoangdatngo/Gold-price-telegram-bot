import assert from "node:assert/strict";
import { test } from "node:test";
import type { FetchLike } from "./http.ts";
import { fetchWorldPrice } from "./world.ts";

/**
 * Every test stubs the network. These must pass offline, and must not go red because
 * gold moved — so no test here asserts a live figure.
 *
 * The fixtures are real payload shapes captured from the upstreams (PRD §6).
 */

const SPOT_BODY = {
  currency: "USD",
  price: 4377.6,
  symbol: "XAU",
  updatedAt: "2026-08-16T10:28:58Z",
};
const FUTURES_BODY = {
  chart: {
    result: [{ meta: { regularMarketPrice: 4437.3, chartPreviousClose: 4420.4, currency: "USD" } }],
  },
};

/** Build a stub that answers each upstream from a lookup, or fails it. */
function stub(routes: { spot?: unknown | Error; futures?: unknown | Error }): FetchLike {
  return async (url) => {
    const body = url.includes("gold-api") ? routes.spot : routes.futures;
    if (body === undefined) throw new Error(`no stub for ${url}`);
    if (body instanceof Error) throw body;
    return { ok: true, status: 200, json: async () => body };
  };
}

test("happy path returns the spot price, sourced from gold-api", async () => {
  const result = await fetchWorldPrice(stub({ spot: SPOT_BODY, futures: FUTURES_BODY }));
  // Trap 2: the displayed price is spot (4377.6), never the futures quote (4437.3).
  assert.equal(result.price, 4377.6);
  assert.equal(result.source, "gold-api");
  assert.ok(result.asOf instanceof Date);
});

test("day change matches (price - prevClose) / prevClose", async () => {
  const result = await fetchWorldPrice(stub({ spot: SPOT_BODY, futures: FUTURES_BODY }));
  // AC-10: 4437.3 vs 4420.4 → +0.38%.
  assert.equal(result.changePct?.toFixed(2), "0.38");
});

test("a falling market produces a negative change", async () => {
  const falling = {
    chart: { result: [{ meta: { regularMarketPrice: 4454.3, chartPreviousClose: 4473.7 } }] },
  };
  const result = await fetchWorldPrice(stub({ spot: SPOT_BODY, futures: falling }));
  assert.equal(result.changePct?.toFixed(2), "-0.43");
  assert.ok(result.changePct !== null && result.changePct < 0);
});

test("gold-api down falls back to the Yahoo price, labelled as such", async () => {
  // FR-17. The label is what lets the message stay honest about which figure it shows.
  const result = await fetchWorldPrice(stub({ spot: new Error("boom"), futures: FUTURES_BODY }));
  assert.equal(result.price, 4437.3);
  assert.equal(result.source, "yahoo-fallback");
  assert.equal(result.changePct?.toFixed(2), "0.38");
});

test("Yahoo down keeps the spot price and omits the day change", async () => {
  // FR-18: omit it, never fabricate one.
  const result = await fetchWorldPrice(stub({ spot: SPOT_BODY, futures: new Error("boom") }));
  assert.equal(result.price, 4377.6);
  assert.equal(result.source, "gold-api");
  assert.equal(result.changePct, null);
});

test("both upstreams down throws, naming each one", async () => {
  await assert.rejects(
    () => fetchWorldPrice(stub({ spot: new Error("spot boom"), futures: new Error("yahoo boom") })),
    (err: Error) => err.message.includes("gold-api") && err.message.includes("yahoo"),
  );
});

test("a 200 with a changed shape throws rather than yielding undefined", async () => {
  // The realistic upstream failure: still 200, no longer the fields we rely on.
  await assert.rejects(
    () => fetchWorldPrice(stub({ spot: { symbol: "XAU" }, futures: { chart: { result: [] } } })),
    /gold-api|yahoo/,
  );
});

test("a non-2xx response is treated as a failure", async () => {
  const failing: FetchLike = async () => ({ ok: false, status: 503, json: async () => ({}) });
  await assert.rejects(() => fetchWorldPrice(failing), /503/);
});

test("a non-numeric price is rejected", async () => {
  await assert.rejects(
    () => fetchWorldPrice(stub({ spot: { price: "4377.60" }, futures: new Error("x") })),
    /positive number/,
  );
});

test("a zero previous close cannot produce Infinity", async () => {
  // prevClose is a divisor; zero would yield Infinity rather than an honest omission.
  const zeroClose = {
    chart: { result: [{ meta: { regularMarketPrice: 4437.3, chartPreviousClose: 0 } }] },
  };
  const result = await fetchWorldPrice(stub({ spot: SPOT_BODY, futures: zeroClose }));
  assert.equal(result.changePct, null);
  assert.equal(result.price, 4377.6);
});

test("sends a timeout signal and a User-Agent on every request", async () => {
  // FR-20 and FR-21, asserted rather than assumed.
  const seen: { signal: boolean; ua: string | undefined }[] = [];
  const spy: FetchLike = async (url, init) => {
    seen.push({ signal: init?.signal instanceof AbortSignal, ua: init?.headers?.["User-Agent"] });
    return {
      ok: true,
      status: 200,
      json: async () => (url.includes("gold-api") ? SPOT_BODY : FUTURES_BODY),
    };
  };
  await fetchWorldPrice(spy);
  assert.equal(seen.length, 2);
  for (const call of seen) {
    assert.ok(call.signal, "every request carries an abort signal");
    assert.match(call.ua ?? "", /Mozilla/);
  }
});

test("a bad previous close still yields the Yahoo fallback price", async () => {
  // BUG-011. gold-api down AND an unusable previous close. The two fields have
  // different jobs: price is the FR-17 fallback, prevClose only feeds the change.
  // Coupling their validation used to discard a perfectly good price.
  const result = await fetchWorldPrice(
    stub({
      spot: new Error("gold-api down"),
      futures: {
        chart: { result: [{ meta: { regularMarketPrice: 4454.3, chartPreviousClose: null } }] },
      },
    }),
  );
  assert.equal(result.price, 4454.3);
  assert.equal(result.source, "yahoo-fallback");
  assert.equal(result.changePct, null);
});

test("a zero previous close still yields a price, with no change", async () => {
  // Same seam, different bad value. Zero is also a divisor hazard.
  const result = await fetchWorldPrice(
    stub({
      spot: new Error("gold-api down"),
      futures: {
        chart: { result: [{ meta: { regularMarketPrice: 4454.3, chartPreviousClose: 0 } }] },
      },
    }),
  );
  assert.equal(result.price, 4454.3);
  assert.equal(result.changePct, null);
});
