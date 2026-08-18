# Technical Guidelines — Gold Price Telegram Bot

| | |
|---|---|
| **Status** | Active |
| **Last updated** | 2026-08-18 |
| **Applies to** | `D:\Gold-price-telegram-bot` |
| **Companion docs** | [`PRD.md`](./PRD.md) — what & why<br>[`DEVELOPMENT_PLAN.md`](./DEVELOPMENT_PLAN.md) — task breakdown, T0–T10 |

> **Read `PRD.md` first.** That document defines *what* we're building and *why*, and owns all product decisions, functional requirements (FR-*), and acceptance criteria (AC-*). This document defines *how* we build it: stack, architecture, conventions, and workflow. Where the two overlap, the PRD wins on behaviour and this doc wins on implementation.

---

## 1. Tech stack

| Layer | Choice | Version | Why |
|---|---|---|---|
| Runtime | Node.js | `>=24` | Already installed (v24.12.0). Native `fetch`, native `--env-file`, native TypeScript execution |
| Language | TypeScript | `^7.0.2` | The degradation spec produces a large nullable-state matrix; `strictNullChecks` is what keeps it honest |
| Bot framework | grammY | `^1.45.1` | TypeScript-first, clean inline-keyboard API, long polling built in |
| Scheduler | node-cron | `^4.6.0` | v4 is a TypeScript rewrite with zero dependencies and ships its own types |
| Tests | `node:test` | built-in | Zero dependencies, runs `.ts` natively |
| Lint + format | Biome | `^2.5.8` | One dev dependency covering both jobs, native TypeScript support |
| Types for Node | `@types/node` | `^26.2.0` | Required for `tsc` to understand Node globals |

**Runtime dependencies are exactly two: `grammy` and `node-cron`.** Node 24 covers `fetch` and `.env` natively, so there is no axios and no dotenv. Adding a third runtime dependency requires a new entry in the PRD's §13 decision log.

Dev dependencies (`typescript`, `@biomejs/biome`, `@types/node`) are separate and do not count against that rule. PRD AC-1 refers to runtime `dependencies` only.

---

## 2. The runtime model — read this before writing a line

Node 24 runs TypeScript directly. There is **no build step and no `dist/` directory**. `npm start` executes `src/index.ts` as written.

That convenience comes with three behaviours that were each verified on this machine, and each of which will waste an afternoon if you don't know it up front.

### 2.1 Node strips types — it does not check them

Node deletes type annotations and runs the remaining JavaScript. It performs **zero** type checking. This file runs to completion with no error:

```ts
const sell: number = "this is definitely not a number";
```

**Therefore `tsc --noEmit` is not optional.** It is the only thing that makes TypeScript worth having here. Run `npm run typecheck` before every commit; CI must run it too. Without it the annotations are decoration.

### 2.2 Relative imports must carry the `.ts` extension

```ts
import { loadConfig } from "./config.ts";   // ✅ works
import { loadConfig } from "./config";      // ❌ ERR_MODULE_NOT_FOUND at runtime
```

This is the opposite of most TypeScript projects, and `tsc` only tolerates it because `allowImportingTsExtensions` is enabled (which in turn requires `noEmit`). Always write the extension.

### 2.3 Erasable syntax only

Type stripping removes annotations without rewriting code, so any TypeScript feature that *emits* JavaScript is unavailable:

- ❌ `enum` — use `as const` objects or string union types
- ❌ `namespace`
- ❌ constructor parameter properties (`constructor(private x: number)`)
- ❌ experimental decorators

`"erasableSyntaxOnly": true` in `tsconfig.json` turns each of these into a compile error, so you find out from `tsc` rather than from a crash.

---

## 3. System architecture

```mermaid
flowchart TD
    U[Telegram user] -->|/price · /gap| BOT
    CRON[node-cron<br/>SCHEDULE_CRON in TIMEZONE] -->|scheduled push| BOT

    BOT[index.ts<br/>grammY long polling] --> FMT[format.ts]

    FMT -->|Promise.allSettled| W[sources/world.ts]
    FMT -->|Promise.allSettled| V[sources/vietnam.ts]
    FMT -->|Promise.allSettled| FX[sources/fx.ts]

    W -->|primary| GA[(gold-api.com<br/>spot XAU/USD)]
    W -->|fallback + day change| YH[(Yahoo GC=F)]
    V --> PNJ[(PNJ edge-api<br/>SJC bar @ HCM)]
    FX --> VCB[(Vietcombank<br/>USD sell rate)]

    FMT --> GAP[gap.ts<br/>import parity, pure maths]
    FMT --> KB[keyboard.ts<br/>TradingView + Refresh]
    KB --> BOT
    BOT -->|HTML message| U
```

Long polling only — no webhook, no public URL, no inbound port. This works identically on your laptop and on a cloud host, which is what makes PRD goal G5 cheap.

### 3.1 File layout

```
D:\Gold-price-telegram-bot\
├─ PRD.md                     product source of truth
├─ TECHNICAL_GUIDELINES.md    this document
├─ DEVELOPMENT_PLAN.md        task breakdown T0–T10
├─ bug_finding.md             review findings (created by /review)
├─ README.md                  setup + run instructions
├─ package.json
├─ tsconfig.json
├─ biome.json
├─ .env                       real secrets — GITIGNORED
├─ .env.example               committed template
├─ .gitignore
├─ .claude\skills\
│  └─ gold-bot-check\         /gold-bot-check — upstream health check
├─ scripts\
│  └─ update-progress.mjs     recomputes DEVELOPMENT_PLAN.md progress bars
└─ src\
   ├─ index.ts                bot wiring, handlers, scheduler start
   ├─ config.ts               env parsing + validation, fail fast
   ├─ types.ts                shared domain types
   ├─ format.ts               orchestrates fetches, composes the message
   ├─ gap.ts                  import-parity maths (PRD §4.4) — pure, no HTTP
   ├─ keyboard.ts             inline keyboard
   ├─ messages.ts             every reply string the bot sends
   ├─ scheduler.ts            cron push
   ├─ telegram-errors.ts      the one error we swallow, plus startup diagnostics
   └─ sources\
      ├─ http.ts              shared getJson: timeout + User-Agent in one place
      ├─ world.ts             gold-api primary, Yahoo fallback
      ├─ world.test.ts        colocated tests
      ├─ vietnam.ts           PNJ, masp === "SJC", ×10,000, updateDate
      ├─ vietnam.test.ts
      ├─ fx.ts                Vietcombank USD sell rate
      └─ fx.test.ts
```

Tests live next to the code they test, not in a separate `test/` tree.

### 3.2 Layering rules

One direction of dependency, no cycles:

```
index.ts  →  format.ts  →  sources/*.ts   (world, vietnam, fx)
     ↘         ↘   ↘
    scheduler  keyboard  gap.ts    (all may read config.ts and types.ts)
```

- `sources/*` know about HTTP and upstream JSON. They know **nothing** about Telegram or message formatting.
- `format.ts` knows about domain types and presentation. It performs no HTTP of its own.
- `gap.ts` knows only arithmetic over domain types — no HTTP, no formatting, no Telegram. Keeping the PRD §4.4 formula in a pure function is what lets Trap 4 be tested against fixed numbers instead of a live market.
- `index.ts` is the only file that touches the grammY `Bot` instance.
- `config.ts` and `types.ts` are leaves — they import nothing from the project.

Keeping `sources/*` Telegram-free is what makes them unit-testable without a bot token.

---

## 4. Domain types

These live in `src/types.ts` and are the contract between layers. The nullability here is the whole reason we chose TypeScript — get it right and the compiler enforces the PRD's degradation rules for you.

```ts
/** World gold price. See PRD §6, FR-14, FR-17, FR-18. */
export type WorldPrice = {
  /** USD per troy ounce. Spot from gold-api, or futures if we fell back. */
  price: number;
  /** null when Yahoo is unavailable — FR-18 says omit the change, don't fake it. */
  /** Percentage only: the futures ABSOLUTE move must never sit beside a spot price. */
  changePct: number | null;
  /** Which upstream actually produced `price`. Drives honest labelling. */
  source: "gold-api" | "yahoo-fallback";
  /** OUR fetch time — FR-14. */
  asOf: Date;
};

/** Vietnamese gold, as quoted by PNJ. See PRD §6.1 Trap 3, FR-15. */
export type VietnamPrice = {
  /** VND per lượng, multiplier ALREADY APPLIED. Never the raw feed value. */
  buy: number;
  sell: number;
  /** From `tensp`, e.g. "Vàng miếng SJC 999.9". */
  label: string;
  /** From `chinhanh`, e.g. "hochiminh". Prices are branch-specific. */
  branch: string;
  /** PNJ's OWN quote time, parsed from `updateDate`. Never our fetch time — FR-15. */
  updatedAt: Date;
  /** True when `updatedAt` is not today in TIMEZONE — FR-15a. */
  isStale: boolean;
};

/** USD/VND from Vietcombank, for the §4.4 gap. See PRD Trap 4, FR-29. */
export type FxRate = {
  /** Vietcombank's SELL rate — what an importer pays for dollars. Never the interbank rate. */
  rate: number;
  /** Only one source, deliberately: a substituted rate would be worse than none (FR-22a). */
  source: "vcb-sell";
  /** From `UpdatedDate`, which IS ISO-8601 — unlike PNJ's field. See PRD §6. */
  asOf: Date;
};

/** Import-parity comparison. See PRD §4.4, FR-27, FR-32. */
export type GoldGap = {
  /** VND per lượng the formula implies. Computed, never displayed. */
  theoretical: number;
  /** Displayed: PNJ sell minus theoretical, and the same as a percentage. */
  sellGap: number;
  sellGapPct: number;
  /** NOT displayed. The correctness guard — should sit near parity (FR-32, Trap 4). */
  buyGap: number;
  buyGapPct: number;
  /** The rate used, so the message can show which number produced this. */
  rate: number;
  /** True when `price` came from the Yahoo futures fallback, which skews the gap ~40% (FR-28). */
  fromFallbackPrice: boolean;
};

/** Any part may be null; the message must still render — FR-15c, FR-22, FR-22a. */
export type PriceSnapshot = {
  world: WorldPrice | null;
  vietnam: VietnamPrice | null;
  fx: FxRate | null;
};
```

**Optional hardening for Trap 1.** Plain `number` cannot distinguish raw feed units from VND. A branded type can:

```ts
export type Vnd = number & { readonly __brand: "VND-per-luong" };
export const toVnd = (raw: number): Vnd => (raw * 10_000) as Vnd;
```

Typing `buy`/`sell` as `Vnd` makes it a compile error to assign a raw `giaban` straight through. Worth it if the multiplier ever bites twice; the unit tests in §7 are the baseline defence either way.

---

## 5. Coding standards

**Modules.** ESM only (`"type": "module"`). Named exports; no default exports except where a library requires it. One primary responsibility per file.

**Async.** `async`/`await` throughout, never raw `.then()` chains. Any parallel work that must tolerate partial failure uses `Promise.allSettled` — never `Promise.all`, which fails the whole batch and violates FR-16.

**Naming.** `camelCase` for values and functions, `PascalCase` for types, `SCREAMING_SNAKE_CASE` for env var names. Source modules export a single verb-named function: `fetchWorldPrice()`, `fetchVietnamPrice()`.

**Numbers.** Use numeric separators for magnitudes: `10_000`, `50_000_000`. It makes the ×10,000 multiplier legible at a glance.

**Formatting.** Never hand-roll number or date formatting. `Intl.NumberFormat` and `Intl.DateTimeFormat` with an explicit locale and an explicit `timeZone`, always. Relying on the host's default locale means the output changes when we deploy.

**Comments.** Comment *why*, not *what*. Any code implementing a PRD trap or a non-obvious requirement cites its ID:

```ts
// Trap 1 (PRD §6.1): feed value is in units of 10,000 VND per lượng.
const sell = Number(row.giaban) * 10_000;
```

**Dates.** Never pass an upstream string to `new Date()` without checking its format. PNJ's `updateDate` is `DD/MM/YYYY HH:mm:ss`, which `new Date()` misparses into `Invalid Date` — and `Invalid Date` is still typed `Date`, so the compiler will not save you. Parse it explicitly.

**Secrets.** Never log the token, never interpolate it into a message, never commit `.env` (FR-25).

---

## 6. Error handling

The governing rule from the PRD (FR-22): **a reply is always produced.** Silence and stack traces are both failures.

**Sources throw; callers degrade.** Each `sources/*` function throws on any failure — non-2xx, timeout, or unexpected shape. It never returns a partial or sentinel value. `format.ts` catches via `Promise.allSettled` and decides what to render.

**Validate the shape, not just the status.** A 200 response with changed JSON is the realistic failure mode. Check the fields you actually use before trusting them:

```ts
const data = await res.json();
const row = data?.data?.find((r: { masp?: string }) => r.masp === "SJC");
if (!row) throw new Error('PNJ: no row with masp === "SJC"');
```

**Every fetch gets a timeout and a User-Agent** (FR-20, FR-21):

```ts
const res = await fetch(url, {
  signal: AbortSignal.timeout(8_000),
  headers: { "User-Agent": UA },
});
if (!res.ok) throw new Error(`HTTP ${res.status}`);
```

**Fail fast only on config.** A missing `TELEGRAM_BOT_TOKEN` exits at startup with a clear message (FR-24). Everything else logs a warning and continues — a missing `CHAT_ID` disables the scheduled push but must not prevent the bot from starting (FR-11).

**Register `bot.catch()`** so a transient error logs and the process survives (FR-23).

**`bot.catch()` covers update handling only.** Errors from the polling loop — a 401 from a bad
token, a 409 when a second instance starts — reject `bot.start()` instead, and an unhandled
rejection there kills the process with a raw stack trace. `bot.start()` needs its own
`try/catch`; see `src/index.ts`.

**Swallow exactly one Telegram error.** `message is not modified` on Refresh is a no-op, not a failure (FR-8). Do not blanket-catch other Telegram errors.

---

## 7. Testing

```bash
npm test          # node --test "src/**/*.test.ts"
```

> **Gotcha:** `node --test src/` silently matches no `.ts` files. The glob form is required. Verified on this machine.

**Types cannot catch the PRD's four traps** — a missed ×10,000 is `number` either way, spot and futures are both `number`, a misparsed date is still a `Date`, and a gap computed from the wrong exchange rate is a perfectly ordinary `number` that happens to be wrong by 68%. Tests are the only defence. These cases are mandatory:

| Test | Guards |
|---|---|
| `toVnd(14420) === 144_200_000` | Trap 1 — the multiplier |
| Sell price falls in 50M–500M | Trap 1 — magnitude sanity |
| `parsePnjDate("17/08/2026 13:17:24")` yields 17 Aug 2026, not `Invalid Date` | Trap 3 — DD/MM/YYYY |
| `isStale` true for yesterday, false for today, evaluated in `TIMEZONE` | FR-15a |
| `(4437.3 - 4420.4) / 4420.4` renders `+0.38%` | FR-13, AC-10 |
| `changePct: null` renders no day-change line | FR-18 |
| `world: null` still renders the Vietnam section, and vice versa | FR-15c, FR-19 |
| Gap fixture: spot `4395`, rate `26380`, sell `144_300_000` → `+3_050_590` | Trap 4, FR-27, AC-15 |
| The gap uses spot; feeding it the futures fallback price fails the test | Trap 4, FR-28 |
| `computeGap` returns `null` when world, vietnam **or** fx is null | FR-31 |
| `fx: null` still renders both price sections, gap unavailable | FR-22a |

**Stub the network; never hit live APIs in tests.** Tests must pass offline and must not flake because gold moved. Keep captured JSON fixtures from the real endpoints (the samples in PRD §6 are a good starting point) and inject them.

**Live checking is a separate job.** Use `/gold-bot-check` — or `node .claude/skills/gold-bot-check/check-sources.mjs` — to verify the real upstreams. Run it before debugging a failing acceptance criterion, so you can tell an upstream outage apart from a bug in our code.

---

## 8. Tooling and scripts

`package.json`:

```json
{
  "name": "gold-price-telegram-bot",
  "private": true,
  "type": "module",
  "engines": { "node": ">=24" },
  "scripts": {
    "start": "node --env-file=.env src/index.ts",
    "dev": "node --env-file=.env --watch src/index.ts",
    "test": "node --test \"src/**/*.test.ts\"",
    "typecheck": "tsc --noEmit",
    "lint": "biome check src",
    "lint:fix": "biome check --write src",
    "check": "npm run typecheck && npm run lint && npm test",
    "progress": "node scripts/update-progress.mjs",
    "progress:check": "node scripts/update-progress.mjs --check"
  }
}
```

`npm run check` is the gate. It must pass before every commit and in CI.

Lint covers `src` and `scripts` — the code we ship and the tooling we maintain.
`.claude/skills/**` is deliberately excluded: those scripts are agent tooling with their
own conventions, and pulling them in would couple skill edits to the build gate.

`engines` is `>=24`, not `>=20`, because native TypeScript execution requires it.

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "esnext",
    "module": "nodenext",
    "moduleResolution": "nodenext",
    "lib": ["esnext"],
    "types": ["node"],
    "strict": true,
    "noEmit": true,
    "erasableSyntaxOnly": true,
    "allowImportingTsExtensions": true,
    "verbatimModuleSyntax": true,
    "noUncheckedIndexedAccess": true,
    "skipLibCheck": true
  },
  "include": ["src/**/*.ts"]
}
```

`strict` and `noUncheckedIndexedAccess` are the settings that make the nullable matrix in §4 actually enforced. Do not relax them.

**Never `git push` a red `npm run check`.** If `tsc` reports an error you don't understand, ask — do not add `any` or `@ts-expect-error` to move on.

---

## 9. Git workflow

```bash
git init
git add .
git commit -m "chore: initial project scaffold"
```

`.gitignore` must include, at minimum:

```gitignore
node_modules/
.env
*.log
.DS_Store
```

`.env.example` **is** committed, with placeholder values and every variable listed. `.env` never is.

**Branches.** `main` stays working. Feature work happens on `feat/<short-name>`, fixes on `fix/<short-name>`.

**Conventional Commits.** `<type>: <imperative summary>` — types: `feat`, `fix`, `docs`, `test`, `refactor`, `chore`.

```
feat: add /price command with TradingView button
fix: apply x10,000 multiplier to PNJ values
docs: record PNJ-vs-SJC attribution in PRD
```

**Commit `PRD.md` and this file alongside the code they describe.** If a commit changes behaviour the PRD specifies, it updates the PRD in the same commit.

---

## 10. Configuration

Full table in [PRD §8](./PRD.md#8-configuration). Implementation rules:

- Every variable is read **once**, in `config.ts`, and exported as a typed frozen object. No `process.env` access anywhere else.
- `config.ts` validates on load: token present, cron expression parseable, timezone a valid IANA name.
- Defaults live in `config.ts`, not scattered at call sites.

```ts
export type Config = {
  telegramBotToken: string;
  chatId: string | null;
  scheduleEnabled: boolean;
  scheduleCron: string;
  timezone: string;
};
```

`--env-file=.env` is a local-development convenience. Cloud hosts inject environment variables directly, so the start command drops that flag on deploy — note this in the README.

---

## 11. Getting started

```bash
git clone <repo> && cd Gold-price-telegram-bot
npm install

cp .env.example .env
# Create a bot: message @BotFather on Telegram → /newbot → copy the token
# Paste it into .env as TELEGRAM_BOT_TOKEN

npm run check     # typecheck + lint + tests must pass before you start
npm start
```

Then message your bot `/start`. **The chat id is printed to your terminal** (FR-1) — copy it into `.env` as `CHAT_ID` to enable the scheduled push.

Use `npm run dev` while working; `--watch` restarts on save.

---

## 12. Deployment

Nothing to change in the code. Long polling needs no inbound port, and there is no persisted state or disk write anywhere (PRD §7.2).

1. Push to GitHub.
2. Point Railway / Render / Fly at the repo, as a **background worker** — not a web service.
3. Set the same environment variables in the host's dashboard.
4. Build command `npm ci`, start command `npm start`.

Three things that make a deploy fail quietly rather than loudly:

- **The service type.** This bot receives no inbound traffic, only outbound calls. A free web tier that sleeps when idle will suspend the process, and the scheduled push then never fires with nothing to notice.
- **The Node version.** Native TypeScript execution needs 24+. `.node-version` pins it; `engines` alone is ignored by several platforms, which fall back to Node 20 or 22 and fail at startup.
- **The start command.** `start` uses `--env-file-if-exists`, so it works with a local `.env` and without one on a host. Do not "fix" it back to `--env-file`: that crashes anywhere the file is absent.

Run exactly one instance. Telegram long polling does not tolerate two processes polling the same token; the second will fight the first for updates.

---

## 13. Definition of done

A change is done when all of these hold:

- [ ] `npm run check` passes — typecheck, lint, and tests all green
- [ ] New behaviour has a test, and any PRD trap it touches has a regression test
- [ ] Code implementing a requirement cites its FR/AC id in a comment
- [ ] No new runtime dependency (or the PRD §13 decision log records why)
- [ ] `PRD.md` updated in the same commit if behaviour changed
- [ ] Relevant PRD acceptance criteria verified manually against a real bot
- [ ] No secret in the diff
