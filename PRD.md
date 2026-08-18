# PRD — Gold Price Telegram Bot

| | |
|---|---|
| **Status** | Approved, not yet implemented |
| **Last updated** | 2026-08-18 |
| **Owner** | hoangdatngo1@gmail.com |
| **Repo** | `D:\Gold-price-telegram-bot` (greenfield — empty at time of writing) |
| **Companion docs** | [`TECHNICAL_GUIDELINES.md`](./TECHNICAL_GUIDELINES.md) — stack, architecture, conventions<br>[`DEVELOPMENT_PLAN.md`](./DEVELOPMENT_PLAN.md) — task breakdown, T0–T9 |

> This document is the single source of truth for the project. When a decision changes, change it here first. Section 13 records *why* each decision was made so it doesn't get relitigated.
>
> This PRD owns *what* and *why*. `TECHNICAL_GUIDELINES.md` owns *how* — read it before writing code.

---

## 1. Overview

A personal Telegram bot that reports the current gold price on demand and pushes it on a schedule. Each message carries a tap-through button that opens the XAU/USD chart on TradingView for deeper analysis.

**Problem.** Checking gold prices means opening a browser, loading a site, and finding the number — and the world price and the Vietnamese domestic price live on different sites entirely. There's no single glanceable view, and no way to be told the price without going to look for it.

**Outcome.** One Telegram message shows both prices side by side. It arrives automatically each morning, can be pulled on demand at any time, and is one tap away from a full chart.

**Audience.** Single user (the owner). Not a multi-tenant product.

---

## 2. Goals and non-goals

**Goals**

- G1 — Show world XAU/USD and Vietnamese gold (PNJ's SJC-bar quote) in a single, glanceable message, each honestly attributed and timestamped.
- G2 — Deliver on demand (`/price`) and unprompted (scheduled push).
- G3 — One tap from the message to the TradingView gold chart.
- G4 — Stay useful when a data source is down.
- G5 — Run locally today, deploy to a cloud host later without a rewrite.

**Non-goals**

- N1 — Threshold or target-price alerts.
- N2 — Charts or history rendered by the bot itself. TradingView is the analysis surface.
- N3 — Currencies beyond USD and VND.
- N4 — Multi-user support, accounts, or a database.
- N5 — Trading, portfolio tracking, or advice of any kind.

---

## 3. Use cases

1. **Morning check.** The push arrives at 09:00. The owner reads both prices without opening anything.
2. **Ad-hoc check.** The owner sends `/price` mid-day and gets a current reading immediately.
3. **Drill down.** A number looks interesting; the owner taps *View on TradingView* and reads the chart.
4. **Re-check without retyping.** The owner taps *Refresh* on an existing message to update it in place.

---

## 4. Functional requirements

### 4.1 Commands

| ID | Requirement |
|---|---|
| **FR-1** | `/start` replies with a short welcome describing what the bot does, and **logs the chat id to the server console** so it can be copied into `CHAT_ID`. |
| **FR-2** | `/price` replies with the price message (§5) and the inline keyboard (§4.2). |
| **FR-3** | `/help` lists the available commands. |
| **FR-4** | Unrecognised input is ignored or answered with a pointer to `/help`. It must not error. |

### 4.2 Inline keyboard

| ID | Requirement |
|---|---|
| **FR-5** | Every price message carries a URL button **📈 View on TradingView** → `https://www.tradingview.com/symbols/XAUUSD/`. Telegram opens this in its in-app browser. |
| **FR-6** | Every price message carries a callback button **🔄 Refresh** that re-fetches and edits the message in place, preserving the keyboard. |
| **FR-7** | Refresh calls `answerCallbackQuery()` so the client's loading spinner clears. |
| **FR-8** | If the price is unchanged, Telegram's `message is not modified` error is swallowed — it is a no-op, not a failure. |

### 4.3 Scheduled push

| ID | Requirement |
|---|---|
| **FR-9** | When `SCHEDULE_ENABLED` is true and `CHAT_ID` is set, the bot sends the price message to `CHAT_ID` on the `SCHEDULE_CRON` schedule, in the `TIMEZONE` zone. |
| **FR-10** | The pushed message is identical in content and keyboard to a `/price` reply. |
| **FR-11** | If scheduling is enabled but `CHAT_ID` is missing, the bot logs a warning and starts anyway. It must not crash. |

---

## 5. Message specification

`parse_mode: "HTML"`. All interpolated source text is HTML-escaped.

```
🥇 Gold Price

🌍 World — XAU/USD
$4,377.60 /oz
Day ▲ +0.38%
🕐 17/08/2026 20:17 (GMT+7)

🇻🇳 Vietnam — SJC bar @ PNJ (hochiminh)
Buy   141.200.000 ₫
Sell  144.200.000 ₫
per lượng
🕐 17/08/2026 13:17 · PNJ
```

Each section carries **its own** timestamp, because the two sources update on different clocks (Trap 3). Weekend example, where the divergence is the whole point:

```
🇻🇳 Vietnam — SJC bar @ PNJ (hochiminh)
Buy   141.000.000 ₫
Sell  144.000.000 ₫
per lượng
🕐 15/08/2026 09:21 · PNJ ⚠️ not updated today
```

| ID | Requirement |
|---|---|
| **FR-12** | USD formatted via `Intl.NumberFormat("en-US")`, 2 decimals. VND via `Intl.NumberFormat("vi-VN")`, 0 decimals. |
| **FR-13** | Day change shows ▲ when positive, ▼ when negative, and is omitted entirely when unavailable. |
| **FR-14** | The **world** section is stamped with our fetch time, rendered in `TIMEZONE` with the offset shown. |
| **FR-15** | The **Vietnam** section is stamped with PNJ's own `updateDate`, attributed to PNJ. Our fetch time must never be used here. |
| **FR-15a** | When PNJ's `updateDate` is not today in `TIMEZONE`, the Vietnam section is marked with a `⚠️ not updated today` notice. |
| **FR-15b** | The Vietnam section is labelled as PNJ's quote for SJC bars, naming the branch from `chinhanh` — not as an official SJC price. |
| **FR-15c** | A section whose source failed renders as unavailable; the other section still renders. |

Labels are English. Content values (e.g. *lượng*) stay Vietnamese where that is the correct term.

VND is rendered by `vi-VN`, which groups with dots — `144.200.000`, not `144,200,000`. The
branch is printed verbatim from PNJ's `chinhanh` rather than mapped to a friendlier name,
so what the message shows is what the feed said. Both samples above were corrected to match
during T5; FR-12 is normative where a sample and a requirement disagree.

---

## 6. Data sources

All three were called live and confirmed working, most recently on **2026-08-17**. Prices below are samples from that moment, not fixtures.

**The Vietnamese source is PNJ, not SJC.** PNJ is a jewellery retailer that sells SJC-brand gold bars, so its feed carries a `masp: "SJC"` row — but that is *PNJ's counter price for SJC bars at its Ho Chi Minh branch*, which is not the same thing as SJC the company's official published price. See §6.1 Trap 3. There is no usable official SJC feed (§6.2).

| Source | Endpoint | Used for | Auth |
|---|---|---|---|
| **gold-api.com** | `GET https://api.gold-api.com/price/XAU` | Spot XAU/USD (displayed price) | None |
| **Yahoo Finance** | `GET https://query1.finance.yahoo.com/v8/finance/chart/GC=F?interval=1d&range=1d` | Day change % + price fallback | None |
| **PNJ** | `GET https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price` | Vietnamese gold — **PNJ's own counter prices**, including its quote for SJC-brand bars | None |

**Observed shapes**

```jsonc
// gold-api.com
{ "currency":"USD", "price":4377.600098, "symbol":"XAU", "updatedAt":"2026-08-16T10:28:58Z" }

// Yahoo → chart.result[0].meta
{ "regularMarketPrice":4437.3, "chartPreviousClose":4420.4, "currency":"USD" }

// PNJ — note the envelope fields alongside data[]
{
  "data": [
    { "masp":"SJC",  "tensp":"Vàng miếng SJC 999.9", "giaban":14420, "giamua":14120 },
    { "masp":"N24K", "tensp":"Nhẫn Trơn PNJ 999.9",  "giaban":14390, "giamua":14030 }
    // ...~18 more rows: Kim Bảo, Phúc Lộc Tài, 22K, 18K, raw gold, etc.
  ],
  "chinhanh": "hochiminh",              // branch — prices are region-specific
  "updateDate": "17/08/2026 13:17:24"   // PNJ's own quote time, NOT our fetch time
}
```

### 6.1 Two implementation traps

> **TRAP 1 — PNJ units.** Values are in units of **10,000 VND per lượng**. `14400` means `144,000,000 ₫`. Multiply by 10,000 when formatting.
> A missed multiplier yields `14,400 ₫`, which is wrong by four orders of magnitude but still *looks* like a price. Guard this in review and in testing (§10, AC-4).

> **TRAP 2 — spot vs futures basis.** gold-api spot (~$4,377) and Yahoo GC=F futures (~$4,437) differ by roughly $60. This is **contango, not a bug** — do not "fix" it by picking whichever number looks rounder.
> Therefore: **display the spot price**, because it matches the XAU/USD chart the TradingView button opens. Use Yahoo *only* to derive day change as `(regularMarketPrice − chartPreviousClose) / chartPreviousClose`. Spot and futures track the same underlying, so the day % is an accurate proxy — but label it honestly rather than implying it came from the spot feed.

> **TRAP 3 — the Vietnamese price is PNJ's, and it goes stale on weekends.** Two separate things to get right, both proven by observation:
>
> 1. **Attribution.** The `masp: "SJC"` row is PNJ's quote for SJC-brand bars at the branch named in `chinhanh` (`hochiminh`). Label it as such. Calling it "the SJC price" in the UI would overstate what we actually have.
> 2. **Freshness.** The envelope carries `updateDate`, PNJ's own quote time. Observed `15/08/2026 09:21` when fetched on Sunday 16/08, then `17/08/2026 13:17` on Monday 17/08 — Vietnamese gold counters do not quote at weekends, so the figure can be a day or two old while the world price keeps moving.
>
> **Never stamp the Vietnam section with our fetch time.** Render PNJ's `updateDate` verbatim, and flag it when it is not today (FR-15a). Using a single shared timestamp for both sections would assert the VND price is live when it is not — the whole message would read as current on a Sunday morning.

### 6.2 Rejected sources — do not revisit

| Source | Why rejected |
|---|---|
| `sjc.com.vn/GoldPrice/Services/PriceService.ashx` | Sits behind a Cloudflare challenge; returns an HTML interstitial, not JSON. **This is why we quote PNJ rather than SJC directly.** |
| Yahoo `XAUUSD=X` | Returns `{"error":{"code":"Not Found","description":"No data found, symbol may be delisted"}}`. |

Both look plausible on paper. Both were tried and fail.

**Alternative Vietnamese source, if PNJ ever becomes unsuitable:** BTMC (Bảo Tín Minh Châu) at `http://api.btmc.vn/api/BTMCAPI/getpricebtmc?key=...` responds keyless and returns its own branded products (Vàng Rồng Thăng Long etc.) — but **no SJC bar**, prices quoted **per chỉ** rather than per lượng, and over plain HTTP. It also echoes the world price (`@pt_N: "4377"`), which independently corroborated gold-api's spot figure during research. Noted as a fallback candidate, not adopted.

### 6.3 Degradation

| ID | Requirement |
|---|---|
| **FR-16** | Both sources are fetched with `Promise.allSettled` — one failure never blocks the other. |
| **FR-17** | If gold-api fails, fall back to the Yahoo price, labelled as futures. |
| **FR-18** | If Yahoo fails, show spot with no day change. |
| **FR-19** | If PNJ fails, render the world section and mark Vietnam unavailable. |
| **FR-20** | Every fetch uses `AbortSignal.timeout(8000)`. A hung request must never stall a reply. |
| **FR-21** | Every fetch sends a browser-like `User-Agent`. Yahoo is unreliable without one. |
| **FR-22** | A reply is **always** produced. Total source failure yields an explanatory message, not silence and not a crash. |

---

## 7. Architecture

**Stack:** Node.js 24 + TypeScript + [grammY](https://grammy.dev). Long polling — no webhook, no public URL, no inbound port.

**Chosen because** Node v24.12.0 is installed and current, while the only Python present is 3.8.3 32-bit (end-of-life, and too old for current `python-telegram-bot`).

Node 24 executes TypeScript directly, so there is no build step. It strips types without checking them, so `tsc --noEmit` is mandatory — see `TECHNICAL_GUIDELINES.md` §2 for that and two other runtime gotchas.

```
D:\Gold-price-telegram-bot\
├─ PRD.md                 this document
├─ .claude\skills\
│  └─ gold-bot-check\     /gold-bot-check — upstream source health check
├─ scripts\
│  └─ update-progress.mjs recomputes DEVELOPMENT_PLAN.md progress bars
├─ TECHNICAL_GUIDELINES.md  stack, architecture, conventions
├─ package.json           type: module, engines >=24, start script
├─ tsconfig.json          strict, noEmit, erasableSyntaxOnly
├─ biome.json             lint + format
├─ .env.example           committed template
├─ .env                   real token — gitignored
├─ .gitignore
├─ README.md              BotFather setup, run, deploy notes
└─ src\
   ├─ index.ts            bot wiring, command handlers, scheduler start
   ├─ config.ts           read + validate env, fail fast on missing token
   ├─ types.ts            shared domain types
   ├─ format.ts           compose the HTML message
   ├─ keyboard.ts         inline keyboard (TradingView + Refresh)
   ├─ scheduler.ts        cron push
   └─ sources\
      ├─ world.ts         gold-api primary, Yahoo fallback, day-change calc
      └─ vietnam.ts       PNJ, selects masp === "SJC", ×10,000, reads updateDate
```

Tests are colocated as `*.test.ts` beside the modules they cover.

Each source module exports one async function returning a normalised object and throws on failure, leaving the caller to decide how to degrade:

- `world.js` → `{ price, changePct, changeAbs, source, asOf }`
- `vietnam.js` → `{ buy, sell, label, branch, updatedAt, isStale }`
  - `branch` from `chinhanh`; `updatedAt` parsed from `updateDate` (format `DD/MM/YYYY HH:mm:ss`, Asia/Ho_Chi_Minh — **not** ISO, so parse it explicitly rather than passing it to `new Date()`); `isStale` true when `updatedAt` is not today in `TIMEZONE`.

### 7.1 Dependencies — exactly two at runtime

`grammy` and `node-cron`.

Node 24 provides `fetch` and `--env-file` natively, so **no axios and no dotenv**. Keep the count at two; adding a third needs a reason recorded in §13.

Dev dependencies are separate and do not count against that rule: `typescript`, `@biomejs/biome`, `@types/node`. Tests use the built-in `node:test`, so the runner adds nothing.

### 7.2 Cloud-readiness

No disk writes, no absolute paths, no persisted state — threshold alerts were the only feature that would have needed it, and they are out of scope (N1). All config is environment variables, and long polling needs no inbound port.

Deploying later is: push the repo, set the same env vars, set the start command. The README must note that `--env-file` is dropped on hosts that inject env vars directly.

---

## 8. Configuration

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Yes | — | From [@BotFather](https://t.me/BotFather). Bot exits with a clear error if absent. |
| `CHAT_ID` | For push only | — | Destination for scheduled push. Obtained from the `/start` console log (FR-1). |
| `SCHEDULE_ENABLED` | No | `true` | Master switch for the scheduled push. |
| `SCHEDULE_CRON` | No | `0 9 * * *` | Push schedule (09:00 daily). |
| `TIMEZONE` | No | `Asia/Ho_Chi_Minh` | Zone for both the cron job and the displayed timestamp. |

`.env` is gitignored. `.env.example` is committed and lists every variable with placeholder values.

---

## 9. Error handling

| ID | Requirement |
|---|---|
| **FR-23** | `bot.catch()` is registered — a transient error logs and the process survives. |
| **FR-24** | Missing `TELEGRAM_BOT_TOKEN` fails fast at startup with a clear message. Every other misconfiguration degrades with a warning. |
| **FR-25** | No secret is ever written to logs or into a Telegram message. |

---

## 10. Acceptance criteria

Before working through these, run `/gold-bot-check` (or `node .claude/skills/gold-bot-check/check-sources.mjs`) to confirm all three upstream sources are healthy — otherwise a failing AC may be an upstream outage rather than a bug in our code.

The build is done when all of these pass.

| ID | Check |
|---|---|
| **AC-0** | `npm run check` passes — `tsc --noEmit`, Biome, and `node --test` all green. |
| **AC-1** | `npm install` succeeds with exactly two runtime `dependencies` (dev dependencies excluded). |
| **AC-2** | `npm start` runs with no token error and logs that the bot is up. |
| **AC-3** | `/start` replies, and the chat id appears in the terminal. |
| **AC-4** | `/price` returns a plausible USD spot price **and** VND values in the hundred-millions. **If VND reads `14,400 ₫`, Trap 1 was missed.** |
| **AC-5** | Tapping *View on TradingView* opens the XAU/USD chart. |
| **AC-6** | Tapping *Refresh* updates in place with no error toast, including when the price has not moved. |
| **AC-7** | With `CHAT_ID` set and `SCHEDULE_CRON` a minute ahead, the push arrives unprompted. Restore `0 9 * * *` afterwards. |
| **AC-8** | Pointing the gold-api URL at a bad host still yields a reply, via the Yahoo fallback. |
| **AC-9** | Pointing the PNJ URL at a bad host still renders the world section, with Vietnam marked unavailable. |
| **AC-10** | Day change is arithmetically correct against `(price − prevClose) / prevClose`. |
| **AC-11** | The Vietnam section is attributed to PNJ and its branch — it must not read as an official SJC price. |
| **AC-12** | The Vietnam timestamp equals PNJ's `updateDate`, not our fetch time. Verify by comparing the message against the raw `updateDate` in the API response. |
| **AC-13** | Run `/price` on a Sunday (or stub `updateDate` to a past date): the Vietnam section shows the older date **and** the `⚠️ not updated today` notice, while the world section still shows a current time. |

---

## 11. Out of scope / possible future work

Deferred, not rejected: threshold alerts (`/alert 4500`), price history and sparklines, additional currencies, gold/silver ratio, webhook mode. Each would need this PRD updated before work starts.

---

## 12. Open questions

| # | Question | Working default |
|---|---|---|
| Q1 | Exact push time | 09:00 `Asia/Ho_Chi_Minh` — one env var to change |
| Q2 | Message language | English labels, Vietnamese domain terms |
| Q3 | Which PNJ row is the right Vietnamese reference — `SJC` (Vàng miếng SJC 999.9) or `N24K` (Nhẫn Trơn PNJ 999.9)? | `SJC`. Both are in the same response, so switching is a one-line change |
| ~~Q4~~ | ~~Is PNJ's Ho Chi Minh counter price acceptable, given no official SJC feed exists?~~ | **Resolved 2026-08-17: yes.** PNJ accepted as the Vietnamese source, labelled as PNJ's quote per FR-15b |

None of these blocks implementation.

---

## 13. Decision log

| Decision | Rationale |
|---|---|
| Node.js + grammY over Python | Node v24.12.0 installed and current; only Python available is 3.8.3 32-bit (EOL). |
| Both world and Vietnamese prices in one message | The domestic premium is only meaningful when both are visible together. |
| `/price` + scheduled push; no threshold alerts | Keeps the bot fully stateless, which is what makes §7.2 cloud-readiness free. |
| Display spot, not futures | It matches the TradingView XAU/USD chart the button opens. See Trap 2. |
| Yahoo used only for day change | gold-api returns no previous close; Yahoo returns both in one call. |
| Long polling, not webhooks | No public URL needed. Works identically local and hosted. |
| PNJ over SJC's own API | SJC's endpoint is Cloudflare-gated. See §6.2. |
| Vietnam section attributed to PNJ, not SJC | PNJ is a retailer quoting SJC-brand bars at its HCM counter; that is not SJC's official price. Labelling it "SJC price" would claim more than the data supports. Raised in review 2026-08-17. |
| Per-section timestamps | The two feeds run on different clocks — PNJ does not quote at weekends, so on a Sunday the VND figure can be two days old while spot keeps moving. One shared timestamp would have made stale data look live. |
| Two runtime dependencies only | Node 24 covers `fetch` and `.env` natively. |
| TypeScript over JavaScript | Decided 2026-08-18. Not for the traps — types catch none of the three, since a missed ×10,000 is still `number` and `Invalid Date` is still `Date`. Chosen for the *degradation matrix*: `changePct`, `world` and `vietnam` are all independently nullable (FR-16 to FR-19), and `strictNullChecks` enforces every combination. Node 24 runs `.ts` with no build step, so the cost is one dev dependency. |
| `tsc --noEmit` is mandatory | Node strips types without checking them — verified by running `const x: number = "string"` to completion. Without the typecheck step the annotations are decoration. |
| `node:test` over Vitest | Zero dependencies and runs `.ts` natively. Tests, not types, are what guard the three traps. |
| Biome over ESLint + Prettier | One dev dependency instead of roughly five, native TypeScript support, proportional to a seven-file project. |
| Refresh button included | Cheap to add and makes the message feel live rather than a stale snapshot. |
