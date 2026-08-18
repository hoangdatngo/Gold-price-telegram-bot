import assert from "node:assert/strict";
import { test } from "node:test";
import { formatMessage, getSnapshot } from "./format.ts";
import type { FetchLike } from "./sources/http.ts";

/**
 * Degradation, end to end.
 *
 * T5's tests drive `formatMessage` with hand-made snapshots. These drive the whole path —
 * both source modules, their validation and fallbacks, `Promise.allSettled`, and the
 * formatter — by injecting faults at the network boundary. That integration wiring is a
 * separate failure surface from the formatting logic, and BUG-011 lived precisely in it.
 *
 * @see PRD.md FR-16 to FR-22, AC-8, AC-9
 */

const TZ = "Asia/Ho_Chi_Minh";
const NOW = new Date("2026-08-17T08:00:00Z");

const GOLD_OK = { price: 4377.6 };
const YAHOO_OK = {
  chart: { result: [{ meta: { regularMarketPrice: 4437.3, chartPreviousClose: 4420.4 } }] },
};
const PNJ_OK = {
  data: [{ masp: "SJC", tensp: "Vàng miếng SJC 999.9", giaban: 14420, giamua: 14120 }],
  chinhanh: "hochiminh",
  updateDate: "17/08/2026 13:17:24",
};
const VCB_OK = {
  UpdatedDate: "2026-08-17T10:24:25+07:00",
  Data: [{ currencyCode: "USD", cash: "25970.00", transfer: "26000.00", sell: "26380.00" }],
};

type Fault = "ok" | "down" | "garbage" | "http500";

/** A fetch that answers each upstream according to the fault assigned to it. */
function faulty(faults: { gold?: Fault; yahoo?: Fault; pnj?: Fault; vcb?: Fault }): FetchLike {
  return async (url) => {
    const [fault, body] = url.includes("gold-api")
      ? [faults.gold ?? "ok", GOLD_OK]
      : url.includes("pnj")
        ? [faults.pnj ?? "ok", PNJ_OK]
        : url.includes("vietcombank")
          ? [faults.vcb ?? "ok", VCB_OK]
          : [faults.yahoo ?? "ok", YAHOO_OK];

    if (fault === "down") throw new Error("ECONNREFUSED");
    if (fault === "http500") return { ok: false, status: 500, json: async () => ({}) };
    // "garbage": a 200 carrying valid JSON of the wrong shape — the realistic break.
    if (fault === "garbage")
      return { ok: true, status: 200, json: async () => ({ hello: "world" }) };
    return { ok: true, status: 200, json: async () => body };
  };
}

const render = async (faults: Parameters<typeof faulty>[0]) => {
  const snapshot = await getSnapshot({ fetchFn: faulty(faults), timezone: TZ, now: NOW });
  return { snapshot, text: formatMessage(snapshot, { timezone: TZ, now: NOW }) };
};

/** No rendered message may ever leak a placeholder to the user. */
function assertNoPlaceholders(text: string) {
  for (const leak of ["undefined", "NaN", "null", "Invalid Date", "[object Object]"]) {
    assert.ok(!text.includes(leak), `message must not contain ${leak}:\n${text}`);
  }
}

test("gold-api down still replies, via the Yahoo fallback", async () => {
  // AC-8, FR-17.
  const { snapshot, text } = await render({ gold: "down" });
  assert.equal(snapshot.world?.source, "yahoo-fallback");
  assert.match(text, /4,437\.30/);
  assert.match(text, /COMEX GC=F/, "must be labelled futures, not spot");
  assert.match(text, /144\.200\.000 ₫/, "Vietnam unaffected");
  assertNoPlaceholders(text);
});

test("Yahoo down keeps the spot price and silently omits the day change", async () => {
  // FR-18.
  const { snapshot, text } = await render({ yahoo: "down" });
  assert.equal(snapshot.world?.source, "gold-api");
  assert.equal(snapshot.world?.changePct, null);
  assert.match(text, /\$4,377\.60/);
  assert.ok(!text.includes("Day "), "no day-change line");
  assertNoPlaceholders(text);
});

test("PNJ down renders the world section and marks Vietnam unavailable", async () => {
  // AC-9, FR-19.
  const { snapshot, text } = await render({ pnj: "down" });
  assert.equal(snapshot.vietnam, null);
  assert.match(text, /\$4,377\.60/);
  assert.match(text, /🇻🇳 <b>Vietnam<\/b>\nunavailable right now/);
  assertNoPlaceholders(text);
});

test("all sources down yields an explanation, never silence and never a throw", async () => {
  // FR-22.
  const { snapshot, text } = await render({
    gold: "down",
    yahoo: "down",
    pnj: "down",
    vcb: "down",
  });
  assert.deepEqual(snapshot, { world: null, vietnam: null, fx: null });
  assert.ok(text.trim().length > 0);
  assert.match(text, /unavailable right now/i);
  assertNoPlaceholders(text);
});

// ---- The gap's own degradation (FR-22a, FR-31, PRD §4.4) ---------------------------

test("Vietcombank down renders both prices and marks only the gap unavailable", async () => {
  // FR-22a. No substitute rate: a wrong one would move the gap by more than it is worth.
  const { snapshot, text } = await render({ vcb: "down" });
  assert.equal(snapshot.fx, null);
  assert.ok(snapshot.world && snapshot.vietnam, "the price sections must be unaffected");
  assert.match(text, /\$4,377\.60 \/oz/);
  assert.match(text, /144\.200\.000 ₫/);
  assert.match(text, /📊 <b>Vietnam vs World<\/b>\nunavailable right now/);
  assertNoPlaceholders(text);
});

test("a Vietcombank 200 with the wrong shape degrades rather than guessing a rate", async () => {
  const { snapshot, text } = await render({ vcb: "garbage" });
  assert.equal(snapshot.fx, null);
  assert.match(text, /Vietnam vs World<\/b>\nunavailable right now/);
  assertNoPlaceholders(text);
});

test("PNJ down takes the gap with it, since the gap needs all three", async () => {
  // FR-31: a partial gap would be a wrong one.
  const { text } = await render({ pnj: "down" });
  assert.match(text, /Vietnam vs World<\/b>\nunavailable right now/);
  assertNoPlaceholders(text);
});

test("with every source healthy the gap renders with its rate", async () => {
  const { text } = await render({});
  // Sell 144.200.000 against spot 4377.60 at 26.380 — a few million, and signed.
  assert.match(text, /📊 <b>Vietnam vs World — SJC sell<\/b>/);
  assert.match(text, /[+-][\d.]+ ₫ {3}\([+-]\d+\.\d\d%\)/);
  assert.match(text, /💵 USD 26\.380 \(Vietcombank\)/);
  assertNoPlaceholders(text);
});

test("a gap derived from the futures fallback says so", async () => {
  // FR-28. gold-api down means the world price is COMEX futures, ~$50 above spot, which
  // moves the gap ~40%. Still shown, but never passed off as spot-derived.
  const { text } = await render({ gold: "down" });
  assert.match(text, /Vietnam vs World — SJC sell ⚠️ from futures price/);
  assertNoPlaceholders(text);
});

test("a 200 with unexpected JSON degrades rather than rendering undefined", async () => {
  // The realistic upstream break: still 200, no longer the fields we rely on.
  const { text } = await render({ gold: "garbage", yahoo: "garbage", pnj: "garbage" });
  assertNoPlaceholders(text);
  assert.match(text, /unavailable right now/i);
});

test("a 500 from every upstream degrades the same way", async () => {
  const { text } = await render({ gold: "http500", yahoo: "http500", pnj: "http500" });
  assertNoPlaceholders(text);
  assert.match(text, /unavailable right now/i);
});

test("getSnapshot never rejects, whatever the upstreams do", async () => {
  // FR-23 in practice: /price awaits this, so if it could throw the handler could too.
  const faults: Fault[] = ["ok", "down", "garbage", "http500"];
  for (const gold of faults) {
    for (const yahoo of faults) {
      for (const pnj of faults) {
        const snapshot = await getSnapshot({
          fetchFn: faulty({ gold, yahoo, pnj }),
          timezone: TZ,
          now: NOW,
        });
        const text = formatMessage(snapshot, { timezone: TZ, now: NOW });
        assert.ok(text.trim().length > 0, `empty message for ${gold}/${yahoo}/${pnj}`);
        assertNoPlaceholders(text);
      }
    }
  }
});

test("a garbage previous close still yields the fallback price", async () => {
  // BUG-011's regression, at the integration level this time.
  const oddYahoo: FetchLike = async (url) => {
    if (url.includes("gold-api")) throw new Error("down");
    if (url.includes("pnj")) return { ok: true, status: 200, json: async () => PNJ_OK };
    return {
      ok: true,
      status: 200,
      json: async () => ({
        chart: { result: [{ meta: { regularMarketPrice: 4454.3, chartPreviousClose: null } }] },
      }),
    };
  };
  const snapshot = await getSnapshot({ fetchFn: oddYahoo, timezone: TZ, now: NOW });
  assert.equal(snapshot.world?.price, 4454.3);
  assert.equal(snapshot.world?.changePct, null);
});
