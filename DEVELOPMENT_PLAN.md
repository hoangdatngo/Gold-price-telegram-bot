# Development Plan — Gold Price Telegram Bot

| | |
|---|---|
| **Status** | T0–T12 complete · T13 ready to execute |
| **Last updated** | 2026-08-18 |
| **Strategy** | Walking skeleton first, then fill in behind it |
| **Total** | 14 tasks · 202 checkpoints · ~14.5 hours |
| **Companions** | [`PRD.md`](./PRD.md) (what & why) · [`TECHNICAL_GUIDELINES.md`](./TECHNICAL_GUIDELINES.md) (how) |

### Overall progress

```
███████████████████░  96%   194/202
```

| Phase | Progress | Done |
|---|---|---|
| 0 · Foundation | `██████████` | 29/29 |
| 1 · Walking skeleton | `██████████` | 14/14 |
| 2 · Data layer | `██████████` | 30/30 |
| 3 · Presentation | `██████████` | 35/35 |
| 4 · Scheduling | `██████████` | 12/12 |
| 5 · Hardening | `██████████` | 24/24 |
| 6 · Vietnam–world gap | `██████████` | 27/27 |
| 7 · Coverage | `██████████` | 8/8 |
| 8 · Honest staleness | `██████████` | 9/9 |
| 9 · Hosting | `████░░░░░░` | 6/14 |

---

## How to use this plan

Work top to bottom. Each task is one focused session and one commit, and ends in a state where `npm run check` passes and `main` still works.

**To have Claude execute a task:** `/executing` picks up the next unticked task, or name one with `/executing T3`. It implements, verifies, ticks only what it actually proved, updates the bars, and commits using the task's own commit message — one task per run, stopping at any manual verification step for you to confirm on your phone.

**To have Claude review one:** `/review` inspects the most recently completed task (or `/review T3`, or `/review all`). It runs the suite, re-tests the ticked boxes to catch false claims, checks the code against the traps and conventions, walks manual tests with you, and logs anything it finds to `bug_finding.md`. It documents only — fixes go back through `/executing`.

Tick boxes as you go — **Build** boxes are things to make, **Verify** boxes are things to prove. **A task is done when its Verify block is fully ticked**, not when the code is written. If you can't verify something, the task was scoped wrong; say so and we'll re-cut it.

**Updating the bars.** Don't. Tick the checkboxes and run:

```bash
npm run progress          # or: node scripts/update-progress.mjs
```

Checkboxes are the source of truth. The script recounts them and rewrites every bar, percentage and count — per task, per phase, the overall bar, and the tracker table at the bottom. Nothing else in the document is touched.

`npm run progress:check` changes nothing and exits non-zero if the bars are stale, which makes it usable as a pre-commit hook or CI step.

A bar only renders as full when the task genuinely is complete — 135/136 shows one empty block and 99%, never a finished-looking bar.

Estimates are for planning your session, not a commitment. The variable here is upstream APIs behaving unexpectedly, which is why the riskiest data work sits in the middle, after the bot is already proven to run.

### Why walking skeleton

T2 puts a working bot on your phone before any real data exists. Telegram setup fails for environmental reasons — bad token, network, two processes polling the same bot — and those are miserable to debug when tangled up with data-parsing bugs. Separating them means that when `/price` later returns something wrong, you already know the transport works.

---

## Dependency graph

```mermaid
flowchart TD
    T0[T0 · Scaffold] --> T1[T1 · Config + Types]
    T1 --> T2[T2 · Walking skeleton bot]
    T1 --> T3[T3 · World source]
    T1 --> T4[T4 · Vietnam source]
    T2 --> T6
    T3 --> T5[T5 · Format layer]
    T4 --> T5
    T5 --> T6[T6 · Wire /price + keyboard]
    T6 --> T7[T7 · Scheduler]
    T6 --> T8[T8 · Degradation hardening]
    T7 --> T9[T9 · README + final sweep]
    T8 --> T9
    T9 --> T10[T10 · Vietnam–world gap]
    T10 --> T13[T13 · Host the bot]

    style T2 fill:#2d5016,color:#fff
    style T6 fill:#2d5016,color:#fff
    style T10 fill:#5c3a00,color:#fff
    style T13 fill:#2d5016,color:#fff
```

**T3 and T4 are independent** — do them in either order, or batch them in one sitting if you have a long block free. Everything else is strictly sequential.

The two green nodes are the milestones worth stopping to enjoy: T2 is a bot that talks to you, T6 is the actual product.

T10 was added after the original ten shipped, so it sits on a completed base rather than in the
original walking-skeleton flow. It is the amber node because it carries Trap 4 — see PRD §6.1.

---

# Phase 0 — Foundation

## T0 · Project scaffold and toolchain

**~45 min** · depends on: nothing

```
████████████████████  100%   14/14
```

Get an empty but fully wired project where the quality gate runs green, before any real code exists. Doing this first means every later task inherits a working `npm run check`.

**Build**

- [x] `git init`, plus `.gitignore` covering `node_modules/`, `.env`, `*.log`, `.DS_Store`
- [x] `package.json` per guidelines §8 — `"type": "module"`, `"engines": { "node": ">=24" }`, all nine scripts
- [x] `npm i grammy node-cron` and `npm i -D typescript @biomejs/biome @types/node`
- [x] `tsconfig.json` exactly as in guidelines §8 — `strict`, `noEmit`, `erasableSyntaxOnly`, `allowImportingTsExtensions`, `noUncheckedIndexedAccess`
- [x] `biome.json` via `npx biome init`
- [x] `.env.example` listing all five variables with placeholders
- [x] `src/index.ts` stub that logs and exits, plus a throwaway `src/smoke.test.ts` to prove the runner works
- [x] Create the bot with [@BotFather](https://t.me/BotFather), token into `.env` — needed in T2, and a five-minute detour you don't want mid-task

**Verify**

- [x] `npm run typecheck` — clean
- [x] `npm run lint` — clean
- [x] `npm test` — the smoke test runs and passes
- [x] `npm run check` — all three green (**AC-0**)
- [x] `package.json` has exactly two entries under `dependencies` (**AC-1**)
- [x] `git status` shows `.env` untracked and `.env.example` tracked

> **Gotcha:** if `npm test` reports no tests found, you've used `node --test src/` instead of the glob. Directory form does not match `.ts` files. Guidelines §7.

**Commit:** `chore: scaffold project with typescript, biome and node:test`

---

## T1 · Config and domain types

**~1 h** · depends on: T0 · absorbs **BUG-001**, **BUG-002**, **BUG-003**

```
████████████████████  100%   15/15
```

The two leaf modules everything else imports. Getting the types right here is what makes the compiler enforce the degradation rules later, so don't rush the nullability.

**Build**

- [x] `src/types.ts` — `WorldPrice`, `VietnamPrice`, `PriceSnapshot` from guidelines §4, keeping the doc comments that cite FR ids
- [x] `src/config.ts` — reads `process.env` **once**, exports a typed frozen `Config`; defaults live here, not at call sites; validates token presence (**FR-24**), IANA timezone, and cron expression; `chatId` is `string | null` because absent is legal (**FR-11**)
- [x] **BUG-001** — normalise `CHAT_ID` explicitly. `--env-file` parses a bare `CHAT_ID=` as `""`, so `process.env.CHAT_ID ?? null` yields `""`, not `null`. Use `const raw = process.env.CHAT_ID?.trim(); const chatId = raw ? raw : null;`
- [x] `src/config.test.ts`
- [x] **BUG-003** — delete `src/smoke.test.ts`, superseded by these real tests
- [x] **BUG-002** — widen `"lint"` to `biome check src scripts`, then `npm run lint:fix` to clear the 3 pre-existing violations in `scripts/update-progress.mjs`

**Out of scope:** anything that *reads* config. Just the module.

**Verify**

- [x] Test: missing token throws, and the message names the variable
- [x] Test: unset `CHAT_ID` yields `null` rather than throwing
- [x] Test: **empty-string** `CHAT_ID` also yields `null`, not `""` (**BUG-001** — this is the case that actually occurs, since `.env` ships with a bare `CHAT_ID=`)
- [x] Test: defaults applied when optional vars are unset
- [x] Test: an invalid timezone string is rejected
- [x] `npm run lint` now reports on `scripts/` too, and passes (**BUG-002**)
- [x] `src/smoke.test.ts` is gone and `npm test` still discovers the real tests (**BUG-003**)
- [x] Grep the diff — no token value in any log line (**FR-25**)
- [x] `npm run check` green

**Commit:** `feat: add typed config loader and domain types`

---

# Phase 1 — Walking skeleton

## T2 · A bot that talks 🎯

**~1 h** · depends on: T1

```
████████████████████  100%   14/14
```

**Milestone: a real bot replying on your phone.** No price data yet — `/price` returns placeholder text. The point is proving the transport end to end.

**Build**

- [x] `src/index.ts` — grammY `Bot`, long polling via `bot.start()`, startup log
- [x] `/start` — welcome text, and **`console.log` the chat id** (**FR-1**)
- [x] `/help` — command list (**FR-3**)
- [x] `/price` — replies `"Price data coming soon"` for now
- [x] Unknown input — ignored or pointed at `/help`, never an error (**FR-4**)
- [x] `bot.catch()` registered (**FR-23**)

**Verify** — manual, on a real device

- [x] `npm start` logs that the bot is running, no token error (**AC-2**)
- [x] `/start` replies, and the chat id appears in your terminal (**AC-3**)
- [x] Copy that chat id into `.env` as `CHAT_ID` — T7 needs it
- [x] `/help` lists the commands
- [x] `/price` returns the placeholder
- [x] Send random text — no crash, no error reply (**FR-4**)
- [x] Ctrl+C stops cleanly
- [x] `npm run check` green

> Only ever run **one** instance. Two processes polling the same token fight over updates and produce baffling behaviour.

**Commit:** `feat: add telegram bot with start, help and placeholder price`

---

# Phase 2 — Data layer

> T3 and T4 are independent. Either order.

## T3 · World price source

**~1.5 h** · depends on: T1

```
████████████████████  100%   14/14
```

`gold-api` for the displayed spot price, Yahoo purely for the day change. Keep the two roles distinct — that separation *is* Trap 2.

**Build** — `src/sources/world.ts`, exporting `fetchWorldPrice(): Promise<WorldPrice>`

- [x] Primary: `GET https://api.gold-api.com/price/XAU` → `price`, `source: "gold-api"`
- [x] Day change from Yahoo `GC=F`: `(regularMarketPrice - chartPreviousClose) / chartPreviousClose`
- [x] Fallback: gold-api down → Yahoo's price, `source: "yahoo-fallback"` (**FR-17**); Yahoo down → spot with `changePct: null` (**FR-18**); both down → throw
- [x] `AbortSignal.timeout(8_000)` on every fetch (**FR-20**)
- [x] Browser `User-Agent` on every fetch (**FR-21**)
- [x] Validate shape before trusting it — a 200 with changed JSON is the realistic failure
- [x] `asOf` is **our** fetch time (**FR-14**)

**Verify** — `src/sources/world.test.ts`, stubbed fetch, no live calls

- [x] Happy path returns spot price with `source: "gold-api"`
- [x] Day change math: `4437.3` vs `4420.4` → `+0.38%` (**AC-10**)
- [x] Negative change produces a negative `changePct`
- [x] gold-api fails → Yahoo price used, `source: "yahoo-fallback"` (**FR-17**)
- [x] Yahoo fails → spot returned, `changePct === null` (**FR-18**)
- [x] Both fail → throws
- [x] Malformed JSON (200 but no `price`) → throws, not `undefined`

**Commit:** `feat: add world gold price source with yahoo fallback`

---

## T4 · Vietnam price source ⚠️

**~1.5 h** · depends on: T1

```
████████████████████  100%   16/16
```

**Two of the three PRD traps live in this file.** Read PRD §6.1 before starting — not after.

**Build** — `src/sources/vietnam.ts`, exporting `fetchVietnamPrice(): Promise<VietnamPrice>`

- [x] `GET https://edge-api.pnj.io/ecom-frontend/v1/get-gold-price`
- [x] Select `data[]` where `masp === "SJC"`; throw a named error if absent (PNJ changed its codes)
- [x] **Trap 1:** multiply `giamua`/`giaban` by `10_000` → VND per lượng, with a comment citing the trap
- [x] `label` from `tensp`, `branch` from `chinhanh`
- [x] **Trap 3:** explicit `DD/MM/YYYY HH:mm:ss` parser for `updateDate` — **never** `new Date()`, which yields `Invalid Date` while still being typed `Date`
- [x] `isStale` — true when `updatedAt` is not today in `TIMEZONE` (**FR-15a**)
- [x] Timeout and User-Agent as T3 (**FR-20**, **FR-21**)

**Verify** — `src/sources/vietnam.test.ts`, stubbed fixtures

- [x] `giaban: 14420` → `sell === 144_200_000` (**Trap 1**)
- [x] A sell price outside 50M–500M is rejected as implausible
- [x] `"17/08/2026 13:17:24"` parses to 17 Aug 2026, **not** `Invalid Date` (**Trap 3**)
- [x] Assert explicitly that `new Date("17/08/2026")` *is* `Invalid Date` — documents in the suite why the custom parser exists
- [x] `isStale === false` for today, `true` for yesterday
- [x] Staleness evaluated in `Asia/Ho_Chi_Minh`, not the host zone — test with a fixed clock
- [x] `branch` and `label` populated from `chinhanh` / `tensp` (**FR-15b**)
- [x] Response with no `masp: "SJC"` row throws a clear error
- [x] `npm run check` green

**Commit:** `feat: add PNJ vietnam gold source with staleness detection`

---

# Phase 3 — Presentation

## T5 · Message formatting and degradation

**~2 h** · depends on: T3, T4

```
████████████████████  100%   20/20
```

The largest task, and where the TypeScript choice earns its keep. The nullable matrix means several rendering paths, and the compiler will list the ones you forgot.

**Build** — `src/format.ts`

- [x] `getSnapshot(): Promise<PriceSnapshot>` — both sources via **`Promise.allSettled`** (**FR-16**). Never `Promise.all`
- [x] `formatMessage(snapshot): string` — HTML, per PRD §5
- [x] USD `Intl.NumberFormat("en-US")` 2dp, VND `"vi-VN"` 0dp, explicit `timeZone` everywhere (**FR-12**)
- [x] Day change ▲ / ▼, whole line omitted when `changePct` is null (**FR-13**)
- [x] World section stamped with our fetch time (**FR-14**)
- [x] Vietnam stamped with PNJ's `updateDate` and attributed to PNJ + branch (**FR-15**, **FR-15b**)
- [x] `⚠️ not updated today` when `isStale` (**FR-15a**)
- [x] A null section renders as unavailable, the other still renders (**FR-15c**, **FR-19**)
- [x] Both null → explanatory message, never empty, never a throw (**FR-22**)
- [x] HTML-escape every interpolated value

**Verify** — `src/format.test.ts`, snapshot fixtures only, no network

- [x] Both present → matches PRD §5 layout
- [x] `changePct: null` → no day-change line, no stray `null` or `NaN` (**FR-18**)
- [x] `world: null` → Vietnam still renders (**FR-15c**)
- [x] `vietnam: null` → world still renders (**FR-19**)
- [x] Both null → explanatory message, no throw (**FR-22**)
- [x] `isStale: true` → warning present, and the date shown is PNJ's, not now (**AC-12**, **AC-13**)
- [x] VND renders as `144.200.000`, not `14.420` (**AC-4** guard)
- [x] Vietnam section names PNJ and the branch (**AC-11**)
- [x] A `<script>` in `label` comes out escaped
- [x] `npm run check` green

**Commit:** `feat: add message formatting with full degradation handling`

---

## T6 · Wire it up 🎯

**~1.5 h** · depends on: T2, T5

```
████████████████████  100%   15/15
```

**Milestone: the actual product.** Real prices, real button, real refresh.

**Build**

- [x] `src/keyboard.ts` — `📈 View on TradingView` URL button → `https://www.tradingview.com/symbols/XAUUSD/` (**FR-5**)
- [x] `🔄 Refresh` callback button, data `"refresh"` (**FR-6**)
- [x] `/price` now calls `getSnapshot()` + `formatMessage()` + keyboard (**FR-2**)
- [x] `callbackQuery("refresh")` — re-fetch, `editMessageText`, keep the keyboard
- [x] `answerCallbackQuery()` always, so the spinner clears (**FR-7**)
- [x] Catch **only** `message is not modified` and treat it as success (**FR-8**). No blanket catch
- [x] **BUG-009** — extract `COMMAND_LIST` and the reply strings into a testable module so `index.ts` stays thin wiring, and cover them with tests

**Verify** — manual, on a device

- [x] `/price` shows a plausible USD spot price **and** VND in the hundred-millions. **If VND reads `14.420 ₫`, Trap 1 regressed** (**AC-4**)
- [x] Tapping *View on TradingView* opens the XAU/USD chart (**AC-5**)
- [x] Tapping *Refresh* updates in place, no error toast, spinner clears (**AC-6**)
- [x] Tap *Refresh* twice quickly with an unchanged price → still no error (**FR-8**)
- [x] Vietnam section names PNJ and the branch (**AC-11**)
- [x] Vietnam timestamp equals the raw `updateDate` — cross-check against `/gold-bot-check` (**AC-12**)
- [x] If it's a weekend, the `⚠️ not updated today` flag shows (**AC-13**)
- [x] `npm run check` green

**Commit:** `feat: wire /price to live data with tradingview and refresh buttons`

---

# Phase 4 — Scheduling

## T7 · Scheduled push

**~1 h** · depends on: T6

```
████████████████████  100%   12/12
```

**Build** — `src/scheduler.ts`

- [x] `cron.schedule(config.scheduleCron, task, { timezone: config.timezone })` — node-cron v4 signature
- [x] Sends the identical message and keyboard as `/price` (**FR-10**) — reuse `getSnapshot`/`formatMessage`, don't duplicate
- [x] Registered from `index.ts` only when `SCHEDULE_ENABLED` **and** `CHAT_ID` is set (**FR-9**)
- [x] Enabled but no `CHAT_ID` → log a warning and start anyway (**FR-11**)
- [x] A failure inside the job logs and does not kill the process

**Verify**

- [x] Set `SCHEDULE_CRON` two minutes ahead, restart → push arrives unprompted (**AC-7**)
- [x] The pushed message is identical to `/price`, keyboard included (**FR-10**)
- [x] Buttons on the pushed message work
- [x] Unset `CHAT_ID` → warning logged, bot still starts, `/price` still works (**FR-11**)
- [x] `SCHEDULE_ENABLED=false` → no job registered
- [x] **Restore `SCHEDULE_CRON` to `0 9 * * *`** before committing
- [x] `npm run check` green

**Commit:** `feat: add scheduled daily price push`

---

# Phase 5 — Hardening

## T8 · Degradation, for real

**~1 h** · depends on: T6

```
████████████████████  100%   10/10
```

T5 proved degradation against fixtures. This proves it against the running bot — the integration wiring is a separate failure surface from the formatting logic, and only this task covers it.

**Build**

- [x] Fix whatever the fault injection below surfaces (often nothing new is needed)

**Verify** — inject faults through `getSnapshot`'s `fetchFn`

> **Method changed during T8.** The plan originally said to point source URLs at bad hosts.
> `getSnapshot` gained an injectable `fetchFn` in T5, after this task was written, and
> injecting faults there exercises the same integration path — both source modules, their
> validation and fallbacks, `allSettled`, and the formatter — with no source edits to
> revert. It also leaves permanent regression tests rather than a one-off manual pass.

- [x] gold-api unreachable → `/price` still replies via the Yahoo fallback (**AC-8**)
- [x] Yahoo unreachable → price shown, day change silently omitted (**FR-18**)
- [x] PNJ unreachable → world renders, Vietnam marked unavailable (**AC-9**)
- [x] All three unreachable → explanatory message, no crash, no silence (**FR-22**)
- [x] Bot still alive and responsive after every case above (**FR-23**)
- [x] Simulate a slow source → reply within ~8s, no indefinite hang (**FR-20**)
- [x] A 200 with unexpected JSON degrades rather than rendering `undefined`
- [x] **No source URLs edited** — faults are injected, so there is nothing to revert. Confirm with `git diff`
- [x] `npm run check` green

**Commit:** `fix: harden degradation paths surfaced by fault injection`

---

## T9 · README and final acceptance sweep

**~1 h** · depends on: T7, T8

```
████████████████████  100%   14/14
```

**Build** — `README.md`

- [x] What the bot does, in three lines
- [x] Setup: BotFather → token → `.env` → `npm install` → `npm start`
- [x] **How to get your chat id** via `/start` — the one non-obvious step
- [x] Env var table, linking PRD §8 rather than duplicating it
- [x] `npm run check` before committing
- [x] Deploy notes: one instance only, and **drop `--env-file=.env`** on hosts that inject env vars
- [x] Windows note: PowerShell's default `Restricted` policy blocks `npm.ps1`. Offer `node --env-file=.env src/index.ts`, `npm.cmd start`, or `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`
- [x] Links to PRD, guidelines, this plan, and `/gold-bot-check`

**Verify**

> **Walkthrough method, and what it found.** The from-scratch check was run against a clean
> `git clone` into a scratch directory rather than by deleting the real `.env` — same cold
> start (no `node_modules`, no `.env`), stricter, and it never puts the live token at risk.
> It found a genuine defect: with `core.autocrlf=true` and no `.gitattributes`, a fresh clone
> on Windows checks out CRLF, and `npm run check` failed with 21 Biome formatter errors before
> anyone had touched the code. Fixed here by adding `.gitattributes` (`* text=auto eol=lf`);
> the re-checked-out clone then passed `npm run check` 95/95.
>
> **AC sweep, 2026-08-18.** AC-0, AC-1, AC-4 (data), AC-8, AC-9, AC-10, AC-11, AC-12 and
> AC-13 verified mechanically — live fetch cross-checked against the raw PNJ response, and
> AC-8/AC-9 against T8's fault-injection suite. AC-2, AC-3, AC-4, AC-5 and AC-6 confirmed on
> device by the owner. AC-7 carries T7's device verification rather than a second cron edit.

- [x] Run `/gold-bot-check` first, so a red AC means our bug and not an upstream outage
- [x] Walk **AC-0 through AC-13** in PRD §10 top to bottom — every one passes
- [x] Follow your own README from scratch: delete `.env`, recreate from `.env.example`, confirm the instructions suffice
- [x] PRD status changed from `Approved, not yet implemented` to `Implemented`
- [x] `git log --oneline` reads as a coherent history
- [x] No secret anywhere in the repo or its history

**Commit:** `docs: add README and complete acceptance sweep`

---

# Phase 6 — Vietnam–world gap

## T10 · The gap ⚠️

**~2.5 h** · depends on: T9 · adds **Trap 4**

```
████████████████████  100%   27/27
```

The feature the owner actually wants: how far PNJ's price sits above world import parity.
**Read PRD §4.4 and Trap 4 before starting.** The formula is arithmetically trivial; what is
not trivial is that the result amplifies input error — a 1.46% difference in the exchange rate
moves the gap by 68% of its own size, and every wrong answer still looks like a plausible price.

```
theoretical = [(spot + 1) × 1.01 ÷ 0.82945 × usdRate] + 40.000 ₫
gap         = PNJ SJC sell − theoretical
```

**Build**

- [x] `src/sources/fx.ts` — `fetchUsdVndRate()` from `https://www.vietcombank.com.vn/api/exchangerates?date=now`, selecting `Data[]` where `currencyCode === "USD"` and reading **`sell`** (**FR-29**)
- [x] Rates arrive as **strings** — `Number()` before validating, or every valid response is rejected
- [x] `asOf` from `UpdatedDate`, which **is** ISO-8601 — `new Date()` is correct here, unlike PNJ's field. Comment why, so nobody routes it through the Trap 3 parser
- [x] Magnitude guard: reject a rate outside 15.000–50.000 ₫/USD
- [x] Reuse `getJson` from `sources/http.ts` — timeout and User-Agent come free (**FR-20**, **FR-21**)
- [x] `src/types.ts` — `FxRate`, `GoldGap`, and `fx: FxRate | null` on `PriceSnapshot`
- [x] `src/gap.ts` — `computeGap(world, vietnam, fx)`, pure maths, no HTTP. Returns `null` if **any** input is null (**FR-31**)
- [x] Constants named and cited, not inline magic numbers (**PRD §4.4**)
- [x] `fromFallbackPrice` flag when the price came from Yahoo futures (**FR-28**)
- [x] Buy-side gap computed and warned on when implausible, but **not displayed** (**FR-32**)
- [x] `src/format.ts` — `fetchUsdVndRate` as a third `Promise.allSettled` entry (**FR-16**), gap section, and a compact `formatGapMessage`
- [x] `src/messages.ts` — `/gap` added to `COMMANDS`, so `/help` updates itself
- [x] `src/keyboard.ts` — `gapKeyboard()` and `GAP_REFRESH_CALLBACK`, a **distinct** callback id so refreshing a gap message re-renders the gap
- [x] `src/index.ts` — `/gap` handler and its refresh callback, following the `/price` pattern exactly (answer first per **BUG-017**, swallow only `message is not modified` per **FR-8**)

**Out of scope:** alerts on the gap, gap history, displaying the theoretical price or the buy-side gap, making the constants configurable.

**Verify**

- [x] Test: the AC-15 fixture — spot `4395`, rate `26380`, sell `144_300_000` → theoretical `141.249.410 ₫`, gap `+3.050.590 ₫` (+2.16%)
- [x] Test: feeding the futures price instead of spot **fails** — the guard that makes Trap 4 real
- [x] Test: `computeGap` returns `null` when world, vietnam or fx is null, each in turn (**FR-31**)
- [x] Test: VCB fixture parses; string rates converted; missing USD row throws; implausible rate rejected; non-2xx throws; timeout and User-Agent asserted
- [x] Test: `fx: null` still renders both price sections with the gap unavailable (**FR-22a**)
- [x] Test: the buy-side guard fires on a deliberately wrong rate (**FR-32**)
- [x] Extend `src/degradation.test.ts` from two sources to three
- [x] **Mutation check** — break `÷ 0.82945` and the spot-vs-futures selection, confirm red, restore. Verify with `git diff`
- [x] Device: `/gap` returns a signed gap with the USD rate shown (**AC-14**)
- [x] Device: `/price` shows the gap section, and the 09:00 push therefore carries it (**FR-30**)
- [x] Live cross-check: compute the formula by hand against live VCB, gold-api and PNJ figures, and confirm the bot agrees (**AC-15**)
- [x] Live fault injection as in BUG-020: point the VCB URL at an invalid host, confirm `/price` degrades and `/gap` explains itself; revert and confirm with `git diff` (**AC-16**)
- [x] `npm run check` green

**Commit:** `feat: add vietnam-world gap with vietcombank exchange rate`

---

# Phase 7 — Coverage

## T11 · Close the T10 coverage gaps

**~30 min** · depends on: T10 · absorbs **BUG-024**, **BUG-025**

```
████████████████████  100%   8/8
```

Both findings are the same shape: a green suite hiding a real defect. Neither is a bug in the
shipped behaviour — the code is correct today — but nothing stops it becoming wrong tomorrow,
and in both cases the mutation that breaks it leaves 132/132 passing.

**Out of scope:** BUG-026 and BUG-027. They are a design decision about labelling the gap, not
a coverage gap, and need the owner's call on the PRD first.

**Build**

- [x] **BUG-024** — cover `gapKeyboard` in `src/keyboard.test.ts`: the TradingView button, a fresh instance per call, and its callback data
- [x] **BUG-024** — assert `GAP_REFRESH_CALLBACK !== REFRESH_CALLBACK`, the property whose loss silently turns a `/gap` refresh into a price message
- [x] **BUG-025** — assert the FR-32 buy-side warning **fires** for a wrong rate, capturing `console.warn` and restoring it in a `finally`
- [x] **BUG-025** — assert it **stays silent** at the correct rate. A guard that always warns is noise, and would be ignored exactly when it mattered

**Verify**

- [x] Mutation: point `gapKeyboard` at `REFRESH_CALLBACK` → the new test goes red. Restore
- [x] Mutation: delete the `BUY_GAP_WARN_PCT` block from `computeGap` → the new test goes red. Restore
- [x] `git diff` clean of both mutations afterwards
- [x] `npm run check` green

**Commit:** `test: cover the gap keyboard and the buy-side warning`

---

# Phase 8 — Honest staleness

## T12 · Label a stale gap

**~30 min** · depends on: T11 · absorbs **BUG-026**, **BUG-028**

```
████████████████████  100%   9/9
```

The gap compares a possibly-stale Vietnamese price against a live world price, and says nothing
about it. A 1% world move while Vietnamese counters are shut shifts the gap ~42% — the same
order as the futures distortion FR-28 already flags. Owner's decision (2026-08-18): keep
computing it, but label it.

BUG-028 rides along because it is one fixture in the same file, and leaving a known hole in the
FR-32 guard while editing its neighbours would be the wrong order to do things in.

**Out of scope:** BUG-027 (`FxRate.asOf`). This label keys off `vietnam.isStale`, so it gives
`asOf` no reader and does not settle that question. Changing `SCHEDULE_CRON` is also out —
see the Verify note below.

**Build**

- [x] **BUG-026** — `gapBlock` takes the staleness flag and appends `⚠️ not updated today` to the figure line, wording matched to the Vietnam section so both refer to one fact (**FR-33**)
- [x] Keyed to `vietnam.isStale`, never to a weekday check — weekends are the common cause, not the only one
- [x] The gap is still computed and displayed; only the label is added
- [x] Works in both `/price` and `/gap`
- [x] **BUG-028** — a `computeGap` fixture whose buy and sell straddle `BUY_GAP_WARN_PCT`, so only a buy-side guard stays silent

**Verify**

- [x] Test: `isStale: true` renders the notice in the gap section; `isStale: false` does not
- [x] Test: the notice appears in `formatGapMessage` too, not just `formatMessage`
- [x] Mutation: repoint the FR-32 guard at the sell side → the new BUG-028 fixture goes red. Restore, and confirm the mutation actually applied before trusting the result
- [x] `npm run check` green

> **Push timing, deliberately not changed here.** PNJ's observed quote times — `09:59` and
> `13:17` — both fall after the 09:00 push, which suggests every daily push may read yesterday's
> Vietnamese price rather than only weekend ones. Two data points is a hypothesis, not a fact.
> This task makes that visible in the message; whether `SCHEDULE_CRON` should move later is a
> separate decision, and wants a few mornings of evidence first.

**Commit:** `feat: label the gap when the vietnamese price is stale`

---

# Phase 9 — Hosting

## T13 · Host the bot 🎯

**~1 h** · depends on: T12

```
████████░░░░░░░░░░░░  42%   6/14
```

**Milestone: the push finally fires on its own.** The bot has only ever run while a terminal
on the owner's laptop was open, so the 09:00 push — half of what the product is for (G2) — has
never actually arrived unprompted. `/price` and `/gap` working on demand has masked that.

No `src/` changes. PRD §7.2 made this cheap on purpose; the work is in the three ways it can
silently not work.

**Build**

- [x] `.node-version` containing `24` — `engines` alone is ignored by several hosts, which read this file instead and otherwise default to Node 20/22, where native TypeScript execution fails at startup
- [x] `package.json` — `start` becomes `node --env-file-if-exists=.env src/index.ts`, so one command works locally *and* on a host with no `.env`. `dev` keeps `--env-file`
- [x] Update `README.md` §Deployment, `PRD.md` §7.2 and `TECHNICAL_GUIDELINES.md` §12 — all three currently say to drop `--env-file` on deploy, which this change makes obsolete

**Out of scope:** CI; changing `SCHEDULE_CRON` pre-emptively; BUG-027 and BUG-029; anything under `src/`.

**Verify** — ordered so a failure points at one cause

- [x] Fresh clone, **no `.env`**, env vars exported, `npm start` → the bot starts. Proves the start command before any platform variable is involved
- [x] `npm run check` green on that clone
- [x] The same clone with **no env vars at all** → fails fast naming `TELEGRAM_BOT_TOKEN` (**FR-24**), rather than starting broken
- [ ] Service created as a **Background Worker**, not a Web Service — a sleeping web tier would suspend the process and the push would never fire, with nothing to notice
- [ ] All five PRD §8 variables set in the dashboard; token never committed (**FR-25**)
- [ ] Host logs show `Bot @… is running.` and `[schedule] push scheduled: 0 9 * * * (Asia/Ho_Chi_Minh)`
- [ ] Local instance stopped for good — two processes on one token fight over updates
- [ ] Device: `/price` and `/gap` answered by the hosted instance with nothing running locally
- [ ] Device: both buttons and Refresh work on the hosted messages
- [ ] No 409 in the host logs over a few minutes of use
- [ ] **Next morning:** the 09:00 push arrives unprompted, carrying the gap section (**AC-7**, **FR-30**)

> **What the first push settles.** PNJ's observed quote times — `09:59` and `13:17` — both fall
> after 09:00, so the pushed message may routinely carry `⚠️ not updated today` on both the
> Vietnam section and the gap (FR-33). Watch two or three mornings. If it shows every day, move
> `SCHEDULE_CRON` to `0 11 * * *` — one variable in the dashboard, no code, no redeploy. Two
> data points is a hypothesis; the real push is evidence.

**Commit:** `chore: make the start command host-safe and pin node 24`

---

## Coverage matrix

Every requirement maps to the task that delivers it. Nothing orphaned.

| Task | Functional requirements | Acceptance criteria |
|---|---|---|
| T0 | — | AC-0, AC-1 |
| T1 | FR-24, FR-25 | — |
| T2 | FR-1, FR-3, FR-4, FR-23 | AC-2, AC-3 |
| T3 | FR-17, FR-18, FR-20, FR-21 | AC-10 |
| T4 | FR-20, FR-21 (+ Traps 1, 3) | — |
| T5 | FR-12, FR-13, FR-14, FR-15, FR-15a, FR-15b, FR-15c, FR-16, FR-19, FR-22 | — |
| T6 | FR-2, FR-5, FR-6, FR-7, FR-8 | AC-4, AC-5, AC-6, AC-11, AC-12, AC-13 |
| T7 | FR-9, FR-10, FR-11 | AC-7 |
| T8 | FR-22 end-to-end | AC-8, AC-9 |
| T9 | — | full AC-0…AC-13 sweep |
| T10 | FR-26, FR-27, FR-28, FR-29, FR-30, FR-31, FR-32, FR-15d, FR-22a (+ Trap 4) | AC-14, AC-15, AC-16, AC-17, AC-18 |
| T11 | FR-26, FR-32 coverage (BUG-024, BUG-025) | — |
| T12 | FR-33 (+ BUG-026, BUG-028) | — |
| T13 | — (deploy; G2 finally satisfied) | AC-7 re-verified on the host |

---

## Risks

| Risk | Likelihood | Mitigation |
|---|---|---|
| An upstream changes shape mid-build | Medium | `/gold-bot-check` tells you in seconds whether it's them or you. Run it before debugging anything |
| Trap 1 regresses silently | Medium | Unit test in T4 plus the magnitude guard; visual check in T6 and AC-4 |
| PNJ weekend staleness read as a bug | Medium | Documented in PRD Trap 3; T4 tests it; the `⚠️` flag makes it visible rather than mysterious |
| Two bot instances polling at once | Low | Called out in T2 and the README. Symptom is messages arriving erratically or not at all |
| Timezone handling wrong on a cloud host | Low | Every `Intl` call takes an explicit `timeZone`; never rely on host default. T4 tests with a fixed clock |
| `tsc` skipped, types become decoration | Low | `npm run check` gates every commit; AC-0 makes it an acceptance criterion |
| The gap is computed from the wrong exchange rate | **High** | Trap 4. Every candidate rate yields a plausible number, so this cannot be caught by eye. The buy-side gap is the tell — it sits within 0.04% of parity when the rate is right and ~1M ₫ out when it isn't (FR-32, AC-17) |
| The gap is computed from futures instead of spot | Medium | Would skew it ~40%. T10 carries an explicit test that fails when the fallback price reaches the formula (FR-28, AC-18) |
| Vietcombank changes its JSON shape or blocks us | Medium | Validate before trusting, as with every source. On failure the gap alone goes unavailable — no substitute rate, because a wrong rate is worse than no number (FR-22a) |

---

## Task tracker

| | Task | Progress | Done | Est. |
|---|---|---|---|---|
| T0 | Scaffold | `████████████████████` | 14/14 | ~45 min |
| T1 | Config + types | `████████████████████` | 15/15 | ~1 h |
| T2 | Walking skeleton bot 🎯 | `████████████████████` | 14/14 | ~1 h |
| T3 | World source | `████████████████████` | 14/14 | ~1.5 h |
| T4 | Vietnam source ⚠️ | `████████████████████` | 16/16 | ~1.5 h |
| T5 | Format + degradation | `████████████████████` | 20/20 | ~2 h |
| T6 | Wire it up 🎯 | `████████████████████` | 15/15 | ~1.5 h |
| T7 | Scheduler | `████████████████████` | 12/12 | ~1 h |
| T8 | Degradation hardening | `████████████████████` | 10/10 | ~1 h |
| T9 | README + sweep | `████████████████████` | 14/14 | ~1 h |
| T13 | Host the bot 🎯 | `████████░░░░░░░░░░░░` | 6/14 | ~1 h |
| T12 | Label a stale gap | `████████████████████` | 9/9 | ~30 min |
| T11 | Close T10 coverage gaps | `████████████████████` | 8/8 | ~30 min |
| T10 | Vietnam–world gap ⚠️ | `████████████████████` | 27/27 | ~2.5 h |
| | **Total** | `███████████████████░` | **194/202** | **~14.5 h** |
