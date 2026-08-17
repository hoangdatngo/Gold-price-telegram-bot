#!/usr/bin/env node
// Health check for the gold bot's three upstream data sources.
// Validates shape, not just reachability — and enforces the PRD's documented traps.
// Usage: node .claude/skills/gold-bot-check/check-sources.mjs

const TZ = "Asia/Ho_Chi_Minh";
const TIMEOUT = 8000;
const UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

const results = [];
const record = (name, ok, detail) => results.push({ name, ok, detail });

async function getJson(url) {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(TIMEOUT),
    headers: { "User-Agent": UA },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Today's date as DD/MM/YYYY in the given zone, to compare against PNJ's updateDate.
const todayIn = (tz) =>
  new Intl.DateTimeFormat("en-GB", {
    timeZone: tz, day: "2-digit", month: "2-digit", year: "numeric",
  }).format(new Date());

// --- 1. gold-api.com — spot XAU/USD, the displayed price ---------------------
let spot = null;
try {
  const d = await getJson("https://api.gold-api.com/price/XAU");
  if (typeof d.price !== "number" || !(d.price > 0)) {
    throw new Error(`bad price field: ${JSON.stringify(d.price)}`);
  }
  spot = d.price;
  record("gold-api  (spot XAU/USD)", true, `$${spot.toFixed(2)} · updatedAt ${d.updatedAt ?? "?"}`);
} catch (e) {
  record("gold-api  (spot XAU/USD)", false, e.message);
}

// --- 2. Yahoo GC=F — day change only (never the displayed price) -------------
let fut = null;
try {
  const d = await getJson("https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1d&range=1d");
  const meta = d?.chart?.result?.[0]?.meta;
  if (!meta) throw new Error("chart.result[0].meta missing");
  const { regularMarketPrice: price, chartPreviousClose: prev } = meta;
  if (typeof price !== "number" || typeof prev !== "number") {
    throw new Error("regularMarketPrice / chartPreviousClose missing");
  }
  fut = price;
  const pct = ((price - prev) / prev) * 100;
  record("yahoo     (GC=F day change)", true,
    `$${price.toFixed(2)} vs prev close ${prev.toFixed(2)} → ${pct >= 0 ? "+" : ""}${pct.toFixed(2)}%`);
} catch (e) {
  record("yahoo     (GC=F day change)", false, e.message);
}

// --- 3. PNJ — Vietnamese SJC-bar quote ---------------------------------------
try {
  const d = await getJson("https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price");
  const row = d?.data?.find((r) => r.masp === "SJC");
  if (!row) throw new Error('no row with masp === "SJC"');

  const buy = Number(row.giamua) * 10_000;
  const sell = Number(row.giaban) * 10_000;
  if (!(buy > 0) || !(sell > 0)) throw new Error(`bad giamua/giaban: ${row.giamua}/${row.giaban}`);

  // Trap 1 guard: a missed x10,000 lands ~4 orders of magnitude low but still looks price-shaped.
  if (sell < 50_000_000 || sell > 500_000_000) {
    throw new Error(`sell ${sell.toLocaleString("vi-VN")} outside sane VND/lượng range — check the x10,000 multiplier`);
  }

  // Trap 3: PNJ's own quote time. Goes stale at weekends; must never be replaced by fetch time.
  const stamp = String(d.updateDate ?? "");
  const stale = stamp.split(" ")[0] !== todayIn(TZ);

  record(`pnj       (SJC bar @ ${d.chinhanh ?? "?"})`, true,
    `buy ${buy.toLocaleString("vi-VN")} / sell ${sell.toLocaleString("vi-VN")} ₫ per lượng\n` +
    `        updateDate ${stamp}${stale ? "   [!] NOT TODAY — expected at weekends" : ""}`);
} catch (e) {
  record("pnj       (SJC bar)", false, e.message);
}

// --- cross-check: spot vs futures basis (Trap 2) ------------------------------
if (spot !== null && fut !== null) {
  const basis = fut - spot;
  record("basis     (futures - spot)", Math.abs(basis) < 250,
    `$${basis.toFixed(2)} — contango is expected, not a bug`);
}

// --- report -------------------------------------------------------------------
console.log("\nGold bot — upstream source check\n");
for (const r of results) console.log(`  ${r.ok ? "OK  " : "FAIL"}  ${r.name}\n        ${r.detail}`);
const failed = results.filter((r) => !r.ok);
console.log(`\n  ${results.length - failed.length}/${results.length} passed\n`);
process.exit(failed.length ? 1 : 0);
