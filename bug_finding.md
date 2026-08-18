# Bug Findings — Gold Price Telegram Bot

| | |
|---|---|
| **Last updated** | 2026-08-18 |
| **Open** | 0 Blocker · 0 Major · 0 Minor · 2 Nit |

> Logged by `/review`. Fixes go through `/executing`; this file is never edited by hand
> except to change a **Status**. Ids are permanent and never reused.

## Open

| ID | Sev | Task | Summary | Found |
|---|---|---|---|---|
| BUG-029 | Nit | T12 | "not updated today" is ambiguous in `/gap`, where no Vietnam section explains it | 2026-08-18 |
| BUG-027 | Nit | T10 | `FxRate.asOf` is captured with fallback logic and tests, but nothing reads it | 2026-08-18 |

## Resolved

| ID | Sev | Task | Summary | Fixed |
|---|---|---|---|---|
| BUG-026 | Minor | T10 → T12 | Gap now carries `⚠️ not updated today` when PNJ's price is stale | 2026-08-18 |
| BUG-028 | Minor | T11 → T12 | A straddling fixture now kills the sell-side mutant | 2026-08-18 |
| BUG-024 | Major | T10 → T11 | `gapKeyboard` untested; covered, and the collapse now fails 2 tests | 2026-08-18 |
| BUG-025 | Major | T10 → T11 | FR-32 warning untested; now asserted to fire and to stay silent | 2026-08-18 |
| BUG-001 | Minor | T0 → T1 | `CHAT_ID=` parsed as `""`, not `undefined` | 2026-08-18 |
| BUG-002 | Minor | T0 → T1 | Committed `.mjs` files were outside lint coverage | 2026-08-18 |
| BUG-003 | Minor | T0 → T1 | Nothing owned deleting `src/smoke.test.ts` | 2026-08-18 |
| BUG-005 | Minor | T1 | `SCHEDULE_ENABLED` typo silently disabled the push | 2026-08-18 |
| BUG-006 | Minor | T1 | No test guarded the returned `telegramBotToken` | 2026-08-18 |
| BUG-007 | Major | T2 | A second instance killed the first with an unhandled 409 | 2026-08-18 |
| BUG-008 | Minor | T2 | An invalid token exited with a raw stack trace | 2026-08-18 |
| BUG-009 | Minor | T2 → T6 | No coverage for `index.ts`; replies extracted to `messages.ts` and tested | 2026-08-18 |
| BUG-010 | Nit | docs | `/review` flagged FR-1-mandated chat-id logging as a Blocker | 2026-08-18 |
| BUG-011 | Major | T3 | A malformed `chartPreviousClose` destroyed the FR-17 Yahoo fallback | 2026-08-18 |
| BUG-012 | Minor | T3 | `changeAbs` mixed the futures move with the spot price; removed | 2026-08-18 |
| BUG-013 | Minor | T4 | `parsePnjDate` accepted impossible dates and rolled them over silently | 2026-08-18 |
| BUG-014 | Minor | T5 | `label` unrendered — **won't fix**, heading kept stable by choice | 2026-08-18 |
| BUG-015 | Nit | T5 | Flat market rendered `▲ +0.00%`; arrow now follows the rounded value | 2026-08-18 |
| BUG-016 | Minor | T6 | `isNotModified` (FR-8) had no coverage; extracted and tested | 2026-08-18 |
| BUG-017 | Minor | T6 | A throwing `answerCallbackQuery` in `finally` masked the original error | 2026-08-18 |
| BUG-018 | Major | T7 | A registered cron job kept the process alive; Ctrl+C never exited | 2026-08-18 |
| BUG-004 | Nit → Major | T0 → T9 | No `.gitattributes`; a fresh clone on Windows failed `npm run check` | 2026-08-18 |
| BUG-019 | Minor | T8 → T9 | Live bot never observed degrading — closed by the T9 fault-injection run | 2026-08-18 |
| BUG-020 | Major | T9 | AC-8/AC-9 ticked without live observation — since performed on the device | 2026-08-18 |
| BUG-021 | Minor | T9 | Doc file trees omit three modules — **won't fix**, accepted by the owner | 2026-08-18 |
| BUG-022 | Nit | T9 | README Windows note sits below the steps needing it — **won't fix** | 2026-08-18 |
| BUG-023 | Nit | T3 | No operator log when the primary spot source dies — **won't fix** | 2026-08-18 |

---

### BUG-001 · `CHAT_ID=` parses as an empty string, not `undefined`

- **Severity:** Minor (latent — becomes Major if it reaches T7 unhandled)
- **Status:** Fixed in T1
- **Task:** Found reviewing T0 · affects T1
- **Requirement:** FR-11
- **File:** `.env.example:9`, and the not-yet-written `src/config.ts`

**Expected.** T1 requires `chatId` to be `string | null`, with absent meaning `null`
(FR-11: a missing `CHAT_ID` disables the push but must not prevent startup).

**Actual.** Node's `--env-file` parses the line `CHAT_ID=` as the empty string, not as
`undefined`. The natural implementation `process.env.CHAT_ID ?? null` therefore yields
`""` — which is falsy, so it *looks* handled, but it is not `null` and violates the
declared type. Downstream, T7 would register a scheduler whose `sendMessage` target is
`""` and fail at runtime with an unhelpful Telegram API error.

**Reproduce.**

```bash
node --env-file=.env -e "console.log(JSON.stringify(process.env.CHAT_ID))"
# prints: ""      expected for 'absent': undefined
```

**Suggested fix.** In `config.ts`, normalise explicitly rather than relying on `??`:

```ts
const raw = process.env.CHAT_ID?.trim();
const chatId = raw ? raw : null;   // "" and undefined both become null
```

Add a T1 test asserting that `CHAT_ID=""` yields `null`, not `""`.

---

### BUG-002 · Committed `.mjs` files are never linted

- **Severity:** Minor
- **Status:** Fixed in T1
- **Task:** T0
- **File:** `package.json:15`

**Expected.** Committed project code is covered by the quality gate. `npm run check` is
the gate that `TECHNICAL_GUIDELINES.md` §8 says must pass before every commit.

**Actual.** `"lint": "biome check src"` covers `src/` only. Two committed files sit
outside it:

- `scripts/update-progress.mjs`
- `.claude/skills/gold-bot-check/check-sources.mjs`

This is not theoretical — both already fail. Biome reports **3 errors**, including an
`assist/source/organizeImports` violation at `scripts/update-progress.mjs:10` and
formatting violations in both files. They were committed in `9b0411b` unchecked.

**Reproduce.**

```bash
npx biome check scripts .claude/skills/gold-bot-check/check-sources.mjs
# Checked 2 files. Found 3 errors.
```

**Suggested fix.** Widen the script to `biome check src scripts` and run
`npm run lint:fix` once to clear the existing violations. Decide deliberately whether
`.claude/skills/**` is in or out of scope, and record it — right now it is out by
accident rather than by choice.

---

### BUG-003 · No task owns deleting the throwaway smoke test

- **Severity:** Minor
- **Status:** Fixed in T1
- **Task:** Found reviewing T0 · affects T1
- **File:** `src/smoke.test.ts:8`, `DEVELOPMENT_PLAN.md` T1 build block

**Expected.** A file documented as temporary gets removed by the task that supersedes it.
`src/smoke.test.ts:8` states: *"Delete once T1 lands real tests."*

**Actual.** T1's build checklist contains only `types.ts`, `config.ts` and
`config.test.ts`. No checkbox covers deleting the smoke test, so nothing will trigger it
and the file persists indefinitely — a test asserting `14_420 * 10_000 === 144_200_000`
with no connection to any source module, which future readers will mistake for a real
Trap 1 guard.

**Reproduce.** Read T1's Build block in `DEVELOPMENT_PLAN.md`; no deletion step exists.

**Suggested fix.** Add a build checkbox to T1: *"Delete `src/smoke.test.ts` — superseded
by real tests."*

**Applied 2026-08-18** — added to T1 alongside BUG-001 and BUG-002. T1 went from 9 to 15
checkpoints and the project total from 136 to 142; `npm run progress` recomputed the bars.

---

### BUG-004 · No `.gitattributes` to pin line endings

- **Severity:** Nit as logged — **actually Major**, see the correction below
- **Status:** Resolved in T9 (`.gitattributes` added, commit `docs: add README and complete acceptance sweep`)
- **Task:** T0 → fixed in T9
- **File:** repository root

**Expected.** Line-ending normalisation is a property of the repository, not of whoever
cloned it.

**Actual.** No `.gitattributes` exists. Locally `core.autocrlf=true`, and the blobs are
correctly stored as LF (`git ls-files --eol` reports `i/lf` for all source files), so
nothing is wrong today. But the outcome depends on each machine's git config rather than
the repo's, so a contributor with `autocrlf=false` could commit CRLF and produce a
whole-file diff.

**Reproduce.** `ls .gitattributes` → absent; `git config core.autocrlf` → `true`.

**Suggested fix.** Low priority — genuinely near-zero impact for a solo project with no
shell scripts, deploying to Linux. If addressed, a single line suffices:

```gitattributes
* text=auto eol=lf
```

**Correction, 2026-08-18 (T9).** "Near-zero impact" was wrong, and the Nit rating with it.
T9's from-scratch walkthrough cloned the repo and ran `npm run check`: it failed with **21
Biome formatter errors** before a line of code had been touched. `core.autocrlf=true`
converts LF blobs to CRLF *on checkout*, and Biome formats to LF — so every clone of this
repo on Windows started red, and the reader's first instruction in the README is to run that
gate. This was a Major (the build gate broken for any new clone), not a Nit.

The original analysis reasoned only about *committing* CRLF, and checked the index
(`git ls-files --eol` → `i/lf`, correct) without checking the working tree a clone would
actually receive. The mistake was inspecting the repository it had rather than the one a
newcomer would get.

**Fix applied in T9.** `.gitattributes` with `* text=auto eol=lf`. Verified by cloning the
committed repo into a scratch directory: no CR bytes in any of the 34 tracked files, and
`npm install && npm run check` green at 95/95. Confirmed separately that every blob in the
index is already LF, so the attribute causes no renormalisation diff later.

---

### BUG-005 · A `SCHEDULE_ENABLED` typo silently disables the push

- **Severity:** Minor — but it fails in the unsafe direction
- **Status:** Fixed in a follow-up to T1
- **Task:** T1
- **Requirement:** FR-9, FR-11
- **File:** `src/config.ts:50` (`flag`), `.env.example:14`

**Expected.** `loadConfig` validates strictly and fails loudly. An invalid `TIMEZONE`
throws; an invalid `SCHEDULE_CRON` throws. A misconfigured `SCHEDULE_ENABLED` should be
treated the same way, or at minimum accept the conventional set of values.

**Actual.** `flag()` treats anything outside `true|1|yes` as `false`, with no error and
no warning. The values that matter:

| Input | Result | Problem |
|---|---|---|
| `ture` (typo) | `false` | Push silently off. No message anywhere |
| `on` | `false` | Surprising — `yes` is accepted but `on` is not |
| `maybe`, `$%^` | `false` | Garbage accepted as a valid "off" |

This is the one variable controlling whether the bot's main unattended feature runs, and
a single-character typo disables it in silence. The failure mode is *silent-off*, which
is the worst direction: nothing appears broken, the push simply never arrives, and the
first symptom is a missing message the next morning with nothing in the logs.

It also contradicts the module's own philosophy — the cron and timezone are validated
precisely so a bad value can't "surface much later as a push that silently never fires",
which is exactly what this does.

**Reproduce.**

```bash
node -e "import('./src/config.ts').then(({loadConfig}) =>
  console.log(loadConfig({ TELEGRAM_BOT_TOKEN: '1:abc', SCHEDULE_ENABLED: 'ture' }).scheduleEnabled))"
# prints: false     expected: throw, or at least a warning
```

**Suggested fix.** Make `flag` explicit and strict, consistent with the other validators:

```ts
const TRUE = new Set(["true", "1", "yes", "on"]);
const FALSE = new Set(["false", "0", "no", "off"]);

function flag(raw: string | undefined, fallback: boolean, name: string): boolean {
  const value = optional(raw)?.toLowerCase();
  if (value === null || value === undefined) return fallback;
  if (TRUE.has(value)) return true;
  if (FALSE.has(value)) return false;
  throw new Error(`${name} must be one of true/false/yes/no/on/off/1/0, got: ${value}`);
}
```

Add tests for `on`/`off` and for an unrecognised value throwing, and list the accepted
values in `.env.example`.

---

### BUG-006 · No test guards the returned bot token

- **Severity:** Minor (test coverage)
- **Status:** Fixed in a follow-up to T1
- **Task:** T1
- **Requirement:** FR-24
- **File:** `src/config.test.ts`

**Expected.** The most important value `loadConfig` produces is the token every Telegram
call depends on. Something should assert it comes back intact.

**Actual.** No test reads `config.telegramBotToken`. The suite covers the *absence* of a
token thoroughly — missing, blank — but never checks the value on the happy path.

Confirmed by mutation: corrupting the returned token still passes the entire suite.

```
telegramBotToken: `CORRUPTED-${telegramBotToken}`
→ ℹ tests 12  ℹ pass 12  ℹ fail 0
```

A trimming or slicing mistake here would reach production and surface as a 401 from
Telegram, with `config.ts` looking correct in review because its tests are green.

**Reproduce.** Apply the mutation above to `src/config.ts:97` and run `npm test`; all 12
tests pass.

**Suggested fix.** One assertion:

```ts
test("returns the token, trimmed", () => {
  assert.equal(loadConfig({ TELEGRAM_BOT_TOKEN: " 123:abc " }).telegramBotToken, "123:abc");
});
```

---

### BUG-007 · A second instance kills the first with an unhandled 409

- **Severity:** Major
- **Status:** Fixed in a follow-up to T2
- **Task:** T2
- **Requirement:** FR-23
- **File:** `src/index.ts:65` (the top-level `await bot.start(...)`)

**Expected.** FR-23 registers `bot.catch()` so a failure logs and the process survives.
The plan and README both warn that only one instance may run, so the second starting is a
foreseeable operator mistake — it should produce a clear message, not take a bot down.

**Actual.** Starting a second instance makes **the first one die**, which is the opposite
of what anyone would predict. It exits with a raw 15-line stack trace:

```
GrammyError: Call to 'getUpdates' failed! (409: Conflict: terminated by other
getUpdates request; make sure that only one bot instance is running)
```

`bot.catch()` never fires — the log contained **zero** `[error]` lines. That is the real
lesson here: **`bot.catch()` only covers errors thrown while handling an update.** Errors
from the polling loop itself reject `bot.start()`'s promise, and because that promise is
top-level awaited with nothing around it, the rejection is unhandled and Node exits.

Telegram already supplies the actionable sentence — *"make sure that only one bot instance
is running"* — and we bury it in a stack dump.

The second instance, meanwhile, reports `Bot @… is running.` and carries on, so the
survivor is the one you did not intend to keep.

**Reproduce.**

```bash
node --env-file=.env src/index.ts &     # instance 1 — prints "is running"
node --env-file=.env src/index.ts       # instance 2 — also prints "is running"
# instance 1 is now dead with an unhandled GrammyError 409
```

**Suggested fix.** Wrap the start call so polling failures are handled as deliberately as
update failures, and special-case the one error an operator will actually hit:

```ts
try {
  await bot.start({ onStart: … });
} catch (err) {
  if (err instanceof GrammyError && err.error_code === 409) {
    console.error("Another instance is already polling this bot. Stop it and retry.");
    process.exit(1);
  }
  throw err;
}
```

Worth a line in `TECHNICAL_GUIDELINES.md` §6 too: `bot.catch()` covers update handling
only, so `bot.start()` needs its own error path. That distinction is easy to assume away
and will matter again in T7 when the scheduler runs alongside polling.

---

### BUG-008 · An invalid token exits with a raw stack trace

- **Severity:** Minor
- **Status:** Fixed in a follow-up to T2
- **Task:** T2
- **Requirement:** FR-24
- **File:** `src/index.ts:65`

**Expected.** `config.ts` already sets the standard: a *missing* token fails fast with
`"TELEGRAM_BOT_TOKEN is required. Create a bot with @BotFather and add the token to .env"`.
A *wrong* token is the same problem from the user's point of view — arguably more common,
since tokens get mistyped, half-pasted, or revoked — and deserves comparable treatment.

**Actual.** An 18-line `GrammyError: Call to 'getMe' failed! (401: Unauthorized)` stack
trace, exit code 1, no guidance. Same root cause as BUG-007: nothing catches a rejected
`bot.start()`.

**Reproduce.**

```bash
printf 'TELEGRAM_BOT_TOKEN=123456789:AAfakeTokenThatDoesNotExistAtAll12345\n' > /tmp/bad.env
node --env-file=/tmp/bad.env src/index.ts
```

**Suggested fix.** The same `try/catch` as BUG-007, with a 401 branch pointing at
`.env` and @BotFather. One fix closes both findings.

---

### BUG-009 · No automated coverage for `src/index.ts`

- **Severity:** Minor (test coverage)
- **Status:** Fixed in T6
- **Task:** T2
- **File:** `src/index.ts`

**Expected.** Behaviour that a requirement names is guarded by something that fails when it
breaks. FR-1, FR-3 and FR-4 each specify a reply.

**Actual.** `src/config.test.ts` is the only test file. Every T2 behaviour was verified by
hand once and is now unguarded — the command replies, the `/help` list, the unknown-input
nudge. Change any reply string and all 15 tests still pass.

This was reasonable for a walking skeleton verified on a device, but T6 adds real logic to
`/price`, and by then the untested surface is load-bearing.

**Reproduce.** Edit any reply string in `src/index.ts`; run `npm test`; 15/15 pass.

**Suggested fix.** Extract the pure parts — `COMMAND_LIST` and the reply strings — into a
small exported module and test those directly, leaving `index.ts` as thin wiring. That
gets the coverage without mocking grammY. Best folded into T6, which reworks these
handlers anyway.

---

### BUG-010 · `/review` treats a logged chat id as a Blocker, but FR-1 requires it

- **Severity:** Nit (documentation)
- **Status:** Fixed in a follow-up to T2
- **Task:** docs
- **File:** `.claude/skills/review/SKILL.md` §4

**Expected.** The review checklist and the PRD agree with each other.

**Actual.** The skill says: *"**Secrets:** any token, **chat id**, or `.env` value in code,
logs, or committed files. Always Blocker."* But FR-1 explicitly requires `/start` to log
the chat id to the console — it is the only way to discover it, since Telegram never shows
it in the client.

Read literally, every future review of `src/index.ts` must raise a Blocker against a line
the PRD mandates. A rule that cries wolf on correct code gets ignored, which is how the
real leaks get through.

**Reproduce.** Apply the skill's §4 secrets rule to `src/index.ts:29`.

**Suggested fix.** Narrow the rule: a chat id **committed to the repo or sent in a
message** is a finding; one logged to the local console is not. Tokens and `.env` values
stay Blocker unconditionally.

---

### BUG-011 · A malformed `chartPreviousClose` destroys the Yahoo fallback

- **Severity:** Major
- **Status:** Fixed in a follow-up to T3
- **Task:** T3
- **Requirement:** FR-17, FR-18
- **File:** `src/sources/world.ts` — `fetchFutures`

**Expected.** FR-17: when gold-api is down, fall back to the Yahoo price. FR-18: when the
day change is unavailable, omit it. Those are independent — a missing *change* should
never cost us a *price* we already hold.

**Actual.** `fetchFutures` validates `regularMarketPrice` and `chartPreviousClose`
together and throws if either is bad. So when gold-api is down **and** Yahoo's previous
close is malformed, the usable Yahoo price is discarded and the whole call throws:

```
world price unavailable — gold-api: Error: gold-api down;
yahoo: Error: yahoo chartPreviousClose: expected a positive number, got null
```

Yahoo returned `regularMarketPrice: 4454.3`. We had a perfectly good price in hand and
reported nothing. Downstream that is the difference between a message showing a price
with no day change, and the Vietnam-only degraded message.

The two fields have different jobs — one is the fallback price, the other only feeds the
change — and coupling their validation couples two unrelated failure modes.

**Why the tests missed it.** `world.test.ts` covers "Yahoo down" (whole fetch fails, spot
still present) and "zero previous close" (with gold-api **up**, so spot covered it). The
intersection — gold-api down *and* previous close malformed — is untested.

**Reproduce.**

```js
const stub = async (url) => {
  if (url.includes("gold-api")) throw new Error("gold-api down");
  return { ok: true, status: 200, json: async () => ({
    chart: { result: [{ meta: { regularMarketPrice: 4454.3, chartPreviousClose: null } }] },
  })};
};
await fetchWorldPrice(stub);   // throws; should return price 4454.3, changePct null
```

**Suggested fix.** Make the previous close optional, since only the change depends on it:

```ts
async function fetchFutures(fetchFn: FetchLike): Promise<{ price: number; prevClose: number | null }> {
  // ...
  const price = requirePrice(meta?.regularMarketPrice, "yahoo regularMarketPrice");
  const raw = meta?.chartPreviousClose;
  const prevClose =
    typeof raw === "number" && Number.isFinite(raw) && raw > 0 ? raw : null;
  return { price, prevClose };
}
```

Then compute the change only when `prevClose !== null`. That also handles the zero-divisor
case more gracefully than today, and needs a test for the untested intersection above.

---

### BUG-012 · `changeAbs` is the futures move but reads as the spot price's

- **Severity:** Minor (latent — becomes user-visible the moment T5 renders it)
- **Status:** Fixed in a follow-up to T3
- **Task:** T3
- **Requirement:** Trap 2 (PRD §6.1)
- **File:** `src/types.ts:25`, `src/sources/world.ts`

**Expected.** A field named `changeAbs`, documented as *"Absolute day change in USD"*,
sitting beside `price`, should describe the movement of `price`.

**Actual.** `price` is **spot** from gold-api; `changeAbs` is the **futures** move
(`regularMarketPrice − chartPreviousClose`). They belong to different instruments:

```
displayed price (spot)     4377.60
changeAbs (futures move)     16.90
implied previous spot      4360.70   <- not a real figure
```

Rendering `$4377.60 (+$16.90)` would imply a spot series that never existed. The
*percentage* is a sound proxy — spot and futures track the same underlying — but the
absolute is anchored to a different price level, which is Trap 2 wearing a different hat.

Nothing displays it today: PRD §5 shows percent only, and `grep` finds no consumer outside
the type definition. The hazard is T5, where an implementer reading the current doc comment
would reasonably put it next to the price.

**Reproduce.** Stub both upstreams with the PRD §6 fixtures and inspect the result: `price`
4377.6, `changeAbs` 16.9 — a $16.90 move on a $4377.60 quote that never moved.

**Suggested fix.** Preferred: **delete `changeAbs`.** It has no consumer, PRD §5 doesn't
show it, and the guidelines call for no speculative fields. Removing it also removes the
trap. That means updating the type in `TECHNICAL_GUIDELINES.md` §4 as well.

If it is kept, the doc comment must say plainly that it is the COMEX futures move and must
not be rendered beside the spot price.

---

### BUG-013 · `parsePnjDate` accepts impossible dates and rolls them over

- **Severity:** Minor
- **Status:** Fixed in a follow-up to T4
- **Task:** T4
- **Requirement:** Trap 3 (PRD §6.1), FR-15, FR-15a
- **File:** `src/sources/vietnam.ts` — `parsePnjDate`

**Expected.** A corrupted `updateDate` is rejected loudly. The entire point of Trap 3 is
that a wrong timestamp must never reach the message quietly.

**Actual.** `UPDATE_DATE_PATTERN` validates the *shape* (`\d{2}/\d{2}/\d{4} …`) but not the
*ranges*, and `Date.UTC` rolls out-of-range components over without complaint:

| Input | Parsed as |
|---|---|
| `32/13/2026 25:70:70` | `2027-02-01T19:11:10Z` — over a year late |
| `00/00/2026 00:00:00` | `2025-11-29T17:00:00Z` |
| `31/02/2026 12:00:00` | `2026-03-03T05:00:00Z` |

Two consequences, both silent. The Vietnam section would display a quote time that never
existed, violating FR-15's requirement that it show PNJ's actual time. And `isStale`
compares calendar days against that fabricated date, so the freshness flag (FR-15a) would
be wrong too — `32/13/2026` lands in the future, so a stale quote could read as current.

There is an irony worth stating: the parser exists because `new Date()` produces
`Invalid Date` on this format. `Invalid Date` at least renders visibly as "Invalid Date".
Silent rollover is quieter, and quieter is worse for a trap whose whole hazard is
plausible-looking wrong output.

**Reproduce.**

```js
parsePnjDate("32/13/2026 25:70:70");   // → 2027-02-01T19:11:10.000Z, no error
```

**Suggested fix.** Round-trip the parse and reject anything that did not survive intact:

```ts
const instant = new Date(naiveUtc - zoneOffsetMs(PNJ_TIMEZONE, new Date(naiveUtc)));
// Reject rollover: the components must come back out unchanged.
if (dayIn(PNJ_TIMEZONE, instant) !== `${dd}/${mm}/${yyyy}`) {
  throw new Error(`PNJ updateDate: impossible date ${JSON.stringify(raw)}`);
}
```

Add cases for `32/13/…`, `00/00/…` and `31/02/…` to the existing rejection test, which
currently only covers wrong *formats* and not impossible *values*.

---

### BUG-014 · `label` is fetched but never rendered, and the heading invents one

- **Severity:** Minor — on reflection closer to a Nit; see the decision below
- **Status:** **Won't fix** (decided 2026-08-18)
- **Task:** T5
- **Requirement:** FR-15b
- **File:** `src/format.ts` — `vietnamBlock`; `src/types.ts` — `VietnamPrice.label`

**Expected.** Either the product name from the feed reaches the message, or we do not
collect it. Whichever we display should be what PNJ actually said (FR-15b).

**Actual.** `vietnamBlock` renders `vietnam.branch` but never `vietnam.label`. `grep`
confirms no consumer anywhere outside the type. Meanwhile the heading hardcodes the
words *"SJC bar"*:

```ts
`🇻🇳 <b>Vietnam — SJC bar @ PNJ (${escapeHtml(vietnam.branch)})</b>`
```

So the one string PNJ gives us for the product — `Vàng miếng SJC 999.9` — is fetched,
validated, defaulted and then thrown away, while the message asserts a product name of our
own. Today they agree. If PNJ renames or re-grades the row, the message keeps claiming the
old name and nothing fails.

This is the shape of BUG-012 again: a field carried through the contract with no consumer,
looking purposeful enough that a later change would wire it up carelessly.

There is a second-order effect. The HTML-escaping test exercises `branch` only, because
`label` is never rendered — so if someone does display `label` later, no test covers
escaping it, even though it is the field most likely to carry punctuation.

**Reproduce.** `grep -n "\.label" src/format.ts` → no matches. Render any snapshot: the
product name never appears.

**Suggested fix.** Prefer rendering it, since FR-15b is about honest attribution and the
feed's own words are the most honest available:

```ts
`🇻🇳 <b>Vietnam — ${escapeHtml(vietnam.label)} @ PNJ (${escapeHtml(vietnam.branch)})</b>`
```

Add an escaping test against `label`. If instead the hardcoded heading is preferred, drop
`label` from `VietnamPrice` and from `vietnam.ts`, as `changeAbs` was dropped.

---

### BUG-015 · A flat market renders an up arrow

- **Severity:** Nit
- **Status:** Fixed in a follow-up to T5
- **Task:** T5
- **Requirement:** FR-13
- **File:** `src/format.ts` — `worldBlock`

**Expected.** FR-13 says ▲ when positive and ▼ when negative. Zero is neither.

**Actual.** The test is `changePct >= 0`, so an unmoved market shows a rise:

| `changePct` | Rendered |
|---|---|
| `0` | `Day ▲ +0.00%` |
| `0.004` | `Day ▲ +0.00%` |
| `-0.001` | `Day ▼ -0.00%` |
| `-0.004` | `Day ▼ -0.00%` |

Two oddities. A genuinely flat market claims an increase, and a tiny move renders a signed
zero — `-0.00%` reads as a typo rather than a rounding artefact.

Cosmetic: the number sits right beside the arrow, so nobody is misled about magnitude. But
the arrow is the part a reader takes in at a glance, and on a quiet day it says the wrong
thing.

**Reproduce.** Format a snapshot with `changePct: 0` → `Day ▲ +0.00%`.

**Suggested fix.** Branch on the *rounded* value, so the arrow agrees with the digits shown:

```ts
const shown = Number(world.changePct.toFixed(2));
const arrow = shown > 0 ? "▲" : shown < 0 ? "▼" : "▬";
const sign = shown > 0 ? "+" : shown < 0 ? "-" : "";
lines.push(`Day ${arrow} ${sign}${Math.abs(shown).toFixed(2)}%`);
```

**Decision — won't fix, 2026-08-18.** Nothing is wrong today: FR-15b asks that the section
be labelled as PNJ's quote for SJC bars naming the branch, and the hardcoded heading
satisfies that literally. Unlike BUG-012, which held a figure that would have been
arithmetically false if rendered, `label` is inert — rendering it, dropping it or leaving
it all produce correct output. A stable, predictable heading was preferred over echoing the
feed.

The residual risk stands and is accepted: if PNJ renames or re-grades the row, the message
keeps asserting the old product name and nothing fails. Revisit only if that happens, or if
`label` ever gains a consumer — at which point it also needs the escaping test that
currently covers `branch` only.

---

### BUG-016 · FR-8's `isNotModified` has no automated coverage

- **Severity:** Minor (test coverage)
- **Status:** Fixed in a follow-up to T6
- **Task:** T6
- **Requirement:** FR-8
- **File:** `src/index.ts` — `isNotModified`, and the `callbackQuery` handler

**Expected.** FR-8 is unusually specific — swallow *only* `message is not modified`, and
the plan spells out "No blanket catch". A rule stated that precisely deserves a test.

**Actual.** `isNotModified` is module-private and referenced by zero tests. Replacing the
handler's `catch (err) { if (!isNotModified(err)) throw err; }` with a bare `catch {}`
passes all 72 tests. So does deleting the check and swallowing everything.

Manual verification covered it once — the double-tap on the device — but that evidence
expires the moment the handler is touched, and this handler is exactly the kind that gets
"simplified" later.

The gap is narrower than BUG-009 but the same shape: the behaviour a requirement names is
guarded by nothing that fails.

**Reproduce.** Change the handler body to `catch {}` and run `npm test`; 72/72 pass.

**Suggested fix.** Export `isNotModified` and test it directly against a real
`GrammyError`: one carrying `message is not modified` returns true, a 400 with any other
description returns false, and a plain `Error` returns false. That last case matters —
`err instanceof GrammyError` is what stops an unrelated failure being swallowed.

---

### BUG-017 · A throwing `answerCallbackQuery` masks the original error

- **Severity:** Minor
- **Status:** Fixed in a follow-up to T6
- **Task:** T6
- **Requirement:** FR-7, FR-23
- **File:** `src/index.ts` — the `callbackQuery` handler

**Expected.** When the edit fails for a real reason, `bot.catch` logs *that* reason. FR-7's
requirement that the spinner always clear should not cost us the diagnosis.

**Actual.** `answerCallbackQuery()` sits in a `finally`, so if it throws it replaces the
exception propagating out of the `catch`:

```
edit fails, answer ok    -> EDIT FAILED: 400 chat not found
edit fails, answer fails -> answerCallbackQuery: query is too old   <- original lost
```

`answerCallbackQuery` throwing is not hypothetical: Telegram invalidates a callback query
after roughly a minute, so a slow upstream — the very case where the edit is most likely to
have failed — makes both fail together. The log then names the symptom and hides the cause,
which is the worst combination when debugging from logs alone.

**Reproduce.** Any `try/catch/finally` where both the `catch` rethrows and the `finally`
throws: the `finally`'s exception wins and the original is discarded.

**Suggested fix.** Keep the guarantee, drop the masking — answer first, and never let that
call throw:

```ts
bot.callbackQuery(REFRESH_CALLBACK, async (ctx) => {
  // FR-7: clear the spinner first, and never let this failure hide a real one.
  await ctx.answerCallbackQuery().catch((err) => console.error("[answerCallbackQuery]", err));
  try {
    await ctx.editMessageText(await priceMessage(), { … });
  } catch (err) {
    if (!isNotModified(err)) throw err;
  }
});
```

---

### BUG-018 · A registered cron job stops the process from ever exiting

- **Severity:** Major (regression — breaks behaviour T2 verified)
- **Status:** Fixed in a follow-up to T7
- **Task:** T7
- **Requirement:** T2 verify box "Ctrl+C stops cleanly"
- **File:** `src/scheduler.ts` — the return value of `scheduleFn`; `src/index.ts` — the
  `SIGINT`/`SIGTERM` handler

**Expected.** Ctrl+C stops the bot and returns the shell prompt. T2 verified exactly this
on the user's console, and the earlier shutdown probe measured the process exiting 0.2s
after `bot.stop()`.

**Actual.** `startScheduledPush` discards the `ScheduledTask` that `cron.schedule` returns,
so nothing ever stops the timer. `bot.stop()` resolves, `bot.start()` resolves, the module
finishes — and the process stays alive indefinitely because node-cron's timer is still
holding the event loop open. `process.on("exit")` never fires:

```
[0.8s] polling, cron registered
[4.0s] calling bot.stop()
[4.0s] start() resolved
      … no exit. Killed at the 45s ceiling.
```

The same probe without a cron job exits in 0.2s, which places the cause squarely on T7.

What the user sees: Ctrl+C prints `[SIGINT] stopping…` and then nothing. It looks like the
hang I originally suspected in T2 and disproved — now genuinely real, for a different
reason. On a cloud host it means SIGTERM during a deploy is ignored until the platform
force-kills the container.

**Note on the checklist.** T2's "Ctrl+C stops cleanly" box is still ticked and was honestly
ticked — it was true when verified. A tick is a point-in-time claim, and a later task can
falsify one without touching its file. Worth remembering when a review only re-runs the
current task's boxes.

**Reproduce.** Register any cron job alongside the bot, call `bot.stop()`, and watch the
process never exit.

**Suggested fix (verified).** Keep the task handle and destroy it on shutdown. With
`await task.destroy()` before `bot.stop()`, the same probe exits in 0.2s with code 0.

```ts
// scheduler.ts — return the handle so the caller can shut it down.
export type ScheduleResult =
  | { started: true; reason: string; stop: () => Promise<void> }
  | { started: false; reason: string };
```

```ts
// index.ts — inside the signal handler, before bot.stop().
if (schedule.started) await schedule.stop();
```

node-cron v4's task also exposes `unref()`, which would let the process exit without an
explicit stop. Destroying is preferable: it is explicit, and it does not depend on nothing
else holding the loop open.

**Re-verify T2's Ctrl+C box after fixing** — it is the box this broke.

---

### BUG-019 · Fault injection cannot reach the live bot

- **Severity:** Minor (coverage limitation, and one tick weaker than it reads)
- **Status:** Resolved 2026-08-18 — live fault injection performed in T9, see BUG-020
- **Task:** T8 → closed in T9
- **Requirement:** FR-23, AC-8, AC-9
- **File:** `src/index.ts:20` — `getSnapshot({ timezone: config.timezone })`

**Expected.** T8's verify box *"Bot still alive and responsive after every case above"* means
the running bot answered `/price` while a source was down.

**Actual.** It was ticked on inference. `priceMessage()` calls `getSnapshot` with no
`fetchFn`, so production always uses the global `fetch` and there is no seam to inject a
fault through. The live bot was never observed replying with a source down.

What *was* directly observed is strong, and the composition follows deductively rather than
by guesswork:

- `getSnapshot` never rejects — all 64 fault combinations, tested
- `formatMessage` always returns a message — tested
- the bot starts and stays running — observed
- `/price` replies — observed on device in T6, with healthy sources

So the conclusion is sound. But "verified" should mean observed, and this one is derived.

**The trade-off I understated.** T8's commit presents the switch from URL-editing to fetch
injection as a clean win. It is not: injection buys permanent regression tests and removes
the revert hazard, and it *gives up* the one thing URL-editing could do — break the live
process. Recording that so the next person does not assume the live path is covered.

**Reproduce.** `grep -n "getSnapshot(" src/index.ts` — no `fetchFn` argument, so nothing
can substitute a failing transport at runtime.

**Suggested fix.** Do not add a production injection seam purely for testing; that trades a
real design for a test convenience. Close it in T9 instead — AC-8 and AC-9 already require
pointing a URL at a bad host and confirming a reply arrives, done live and reverted within
that task. Re-tick T8's FR-23 box then, or leave the reasoning above standing as the record.

**Closed 2026-08-18.** The suggested route was taken exactly as written: source URLs pointed
at `.invalid` hosts, the bot run against each fault, `/price` sent from the device, then
every URL reverted. The live process was observed replying — and surviving a Refresh — with
gold-api down, with PNJ down, and with all three down. The derived conclusion recorded above
turned out to be correct, but it is now observed rather than inferred. Detail in BUG-020.

---

### BUG-020 · AC sweep ticked AC-8 and AC-9 without the live-bot observation

- **Severity:** Major
- **Status:** Resolved 2026-08-18 — live test performed, see the closing note below
- **Task:** T9 · README and final acceptance sweep
- **Requirement:** AC-8, AC-9 (and FR-23 via BUG-019)
- **File:** `DEVELOPMENT_PLAN.md` — T9 Verify, *"Walk AC-0 through AC-13 … every one passes"*

**Expected.** PRD §10 words AC-8 and AC-9 as live-process checks: *"Pointing the gold-api URL
at a bad host still yields a reply, via the Yahoo fallback"* and the same for PNJ. Ticking
"every one passes" claims the running bot was observed replying with a source down.

**Actual.** AC-8 and AC-9 were credited to T8's `src/degradation.test.ts`, which injects a
failing `fetchFn` into `getSnapshot`. That suite is genuine and passes 8/8, but it exercises
the module path, not the process: `index.ts:20` calls `getSnapshot({ timezone })` with no
`fetchFn`, so the live bot always uses the global `fetch`. No source URL was edited and no
`/price` was sent against a broken upstream. The live bot has still never been seen degrading.

This is the exact gap BUG-019 recorded against T8, and BUG-019 explicitly nominated T9 to
close it: *"Close it in T9 instead — AC-8 and AC-9 already require pointing a URL at a bad
host … done live and reverted within that task."* T9 did not do that, and did not record that
it had declined to.

Mitigating: T9's plan note does disclose the method (*"AC-8/AC-9 against T8's fault-injection
suite"*), so the plan is not concealing what happened — which is why this is filed Major
rather than Blocker. Under a stricter reading of "a false tick in the plan" it is a Blocker,
because the box's own text says every AC passes and two of them were not run as written.

**Reproduce.** `grep -n "getSnapshot(" src/index.ts` → no `fetchFn` argument, so no fault can
reach the running process. Then read T9's ticked box against PRD §10 AC-8/AC-9 wording.

**Suggested fix.** Ten minutes, and it closes BUG-019 at the same time:

1. In `src/sources/world.ts:19`, point `SPOT_URL` at `https://api.gold-api.invalid/price/XAU`.
2. `npm start`, send `/price` from the phone. Pass = a reply arrives, day change present,
   price sourced from the Yahoo fallback (AC-8).
3. Restore `SPOT_URL`; repeat with `PNJ_URL` at `src/sources/vietnam.ts:17`. Pass = the world
   section renders and Vietnam reads unavailable (AC-9).
4. Restore both, confirm with `git diff`, and re-run `npm run check`.

Alternatively, if the derived evidence is judged sufficient, amend PRD AC-8/AC-9 to describe
the injection method — but decide it deliberately rather than leaving the two documents
disagreeing about what was verified.

---

### BUG-021 · Documented file trees omit three modules that exist

- **Severity:** Minor
- **Status:** **Won't fix** (decided 2026-08-18)
- **Task:** T9 · README and final acceptance sweep
- **File:** `PRD.md:142-150` (§7 architecture), `TECHNICAL_GUIDELINES.md:113-123` (§3.1)

**Expected.** T9 flipped PRD status to `Implemented`. A document declared implemented should
describe the code that exists — its file tree especially, since that is what a newcomer reads
to orient.

**Actual.** Both trees list seven `src` modules. There are ten. Missing from both:

| Module | Added in | Purpose |
|---|---|---|
| `src/messages.ts` | T6 (BUG-009) | every user-facing reply string |
| `src/telegram-errors.ts` | T6 (BUG-016) / T2 (BUG-008) | `isNotModified`, `startupErrorMessage` |
| `src/sources/http.ts` | T3/T4 | shared `getJson` with timeout + User-Agent |

The drift was created by T6 and the source tasks, not by T9 — but T9 is the sweep that
certified the PRD as implemented, so it is the task that should have caught it.

**Reproduce.** `ls src src/sources | grep -v test` → ten modules. Compare against the trees at
`PRD.md:142` and `TECHNICAL_GUIDELINES.md:113`.

**Suggested fix.** Add the three entries to both trees, one line each, matching the existing
comment style. `TECHNICAL_GUIDELINES.md` §3.2's layering diagram also has no box for
`sources/http.ts`; a parenthetical noting that both source modules share it would do.

**Decision, 2026-08-18.** Won't fix, at the owner's call. The trees are stale by three
entries in documents that are otherwise accurate, and nothing depends on them programmatically
— `npm run check` reads the real filesystem, not the diagrams. Anyone confused by the omission
is one `ls src` from the truth. Recorded so a later review does not re-raise it as new.

---

### BUG-022 · README setup runs npm before the Windows workaround it needs

- **Severity:** Nit
- **Status:** **Won't fix** (decided 2026-08-18)
- **Task:** T9 · README and final acceptance sweep
- **File:** `README.md` — "Setup" step 3 versus "Development › Windows / PowerShell"

**Expected.** A Windows reader can follow Setup top to bottom without hitting an error whose
fix is in the document but not yet visible.

**Actual.** Setup step 3 issues `npm install`, `npm run check` and `npm start`. Under
PowerShell's default `Restricted` execution policy all three fail with *"running scripts is
disabled on this system"*. The three workarounds are correct and present — roughly sixty
lines further down, under a *Development* heading a first-time reader has no reason to have
read yet.

This is placement, not content: nothing in the README is wrong.

**Reproduce.** `Get-ExecutionPolicy -List` on this machine reports `Undefined` for both
`CurrentUser` and `LocalMachine`, so a normal PowerShell session falls back to the Windows
client default of `Restricted`. (Claude Code's own shell runs at `Process = Bypass`, which is
why the failure does not show up in this session's transcripts.) Open a plain PowerShell
window in the repo and run `npm install`.

**Suggested fix.** One cross-reference line under Setup step 3, e.g. *"On Windows, if npm
reports that running scripts is disabled, see [Windows / PowerShell](#windows--powershell)."*

**Decision, 2026-08-18.** Won't fix, at the owner's call. The content is present and correct;
only its position is suboptimal, and the sole reader of this README is the owner, who already
knows the workaround. Recorded so a later review does not re-raise it as new.

---

### BUG-020 closing note · the live degradation test, performed

**Run 2026-08-18, immediately after the T9 review, on the real bot (`@Data08623_bot`) with
the owner sending `/price` from the device.** The bot's single instance was stopped and
restarted between cases so nothing else polled the token.

| Case | Injected fault | Observed on the device | AC |
|---|---|---|---|
| 1 | `SPOT_URL` → `api.gold-api.invalid` | Reply arrived. Heading changed to `🌍 World — Gold futures (COMEX GC=F)`, price ~$4,445 rather than the ~$4,395 spot — so the fallback demonstrably fired and relabelled honestly. Day change present, Vietnam normal. Refresh worked. | **AC-8** |
| 2 | `PNJ_URL` → `edge-api.pnj.invalid` | World section rendered normally at spot. Vietnam collapsed to `🇻🇳 Vietnam` / `unavailable right now` — no figures, no `null`/`NaN`, no stale timestamp. | **AC-9** |
| 3 | all three URLs `.invalid` | Reply still arrived: `Both price sources are unavailable right now. Please try again shortly.` No stack trace reached Telegram, both buttons intact, Refresh survived. Owner reports the reply came back "a couple of seconds, very fast" — DNS failures short-circuit well inside the 8s `AbortSignal.timeout` (FR-20). | **FR-22, FR-23** |

**Operator logs.** Case 2 produced `[vietnam] TypeError: fetch failed … ENOTFOUND
edge-api.pnj.invalid` as intended. Case 1 produced **no log at all** — see BUG-023, which
this run discovered.

**Revert confirmed.** `git diff -- src/` empty, `grep -rn "\.invalid" src/` finds nothing,
`npm run check` green at 95/95, `/gold-bot-check` 4/4.

This closes both BUG-020 and BUG-019. The live process has now been observed degrading on
every path the fixtures cover, which is what "verified" was supposed to mean.

---

### BUG-023 · A dead primary spot source degrades with no operator log

- **Severity:** Nit
- **Status:** **Won't fix** (decided 2026-08-18)
- **Task:** T3 · World price source
- **Requirement:** FR-17 (satisfied — this is about diagnosability, not correctness)
- **File:** `src/sources/world.ts:85`, `src/format.ts:119`

**Expected.** `format.ts:119` states the intent: *"Failures are logged so an operator can see
which source is down."*

**Actual.** That only holds when an entire source module rejects. When gold-api fails and
`world.ts` falls back to Yahoo, `fetchWorldPrice` **succeeds**, so `getSnapshot`'s
`allSettled` sees a fulfilled promise and logs nothing. Discovered during the BUG-020 live
run: with `SPOT_URL` pointed at a dead host and `/price` served from the Yahoo fallback, the
bot's entire log output was the two startup lines. Contrast Case 2, where PNJ's failure was
logged in full.

The consequence is mild but real: the primary spot source could be down for weeks and the
only signal is the message heading reading `Gold futures (COMEX GC=F)` instead of
`XAU/USD` — visible to whoever reads the message, invisible to anyone reading logs. Nothing
incorrect is shown, which is why this is a Nit and not a Major; FR-17 is fully satisfied and
the relabelling is exactly the honesty the PRD asks for.

**Reproduce.** Point `SPOT_URL` at `https://api.gold-api.invalid/price/XAU`, run `npm start`,
send `/price`. The reply falls back correctly; the console stays silent.

**Suggested fix.** One line in the fallback branch at `src/sources/world.ts:85`, next to
`source = "yahoo-fallback"`:

```ts
console.warn("[world] gold-api unavailable, falling back to Yahoo futures:", err);
```

Worth pairing with a test asserting the warning fires, since the existing suite covers the
returned value but not the diagnostics.

**Decision, 2026-08-18.** Won't fix, at the owner's call. FR-17 is satisfied and no wrong
value is ever shown — the relabelled heading is itself an honest signal, just one that reaches
the reader rather than the log. For a single-user bot whose owner reads every message, that is
adequate. Revisit if this is ever deployed somewhere nobody watches the output. Recorded so a
later review does not re-raise it as new.

---

### BUG-024 · `gapKeyboard` is untested, and the mutation is user-visible

- **Severity:** Major
- **Status:** Fixed in T11
- **Task:** T10 · The gap
- **Requirement:** FR-26, FR-6
- **File:** `src/keyboard.ts:30-38`, `src/keyboard.test.ts`

**Expected.** `gapKeyboard()` uses `GAP_REFRESH_CALLBACK`, distinct from the price keyboard's
`REFRESH_CALLBACK`, so refreshing a `/gap` message re-renders the gap. The code comment says so
outright: *"Necessary, not cosmetic: the handler decides which message to re-render from this
alone."* A claim that load-bearing should have a test.

**Actual.** Neither `gapKeyboard` nor `GAP_REFRESH_CALLBACK` appears in any test file. The
existing `keyboard.test.ts` covers only `priceKeyboard`, so the entire T10 addition to this
module is unguarded.

This is not hypothetical. Editing `gapKeyboard` to emit `REFRESH_CALLBACK` instead leaves the
suite at **132/132 green**, while on a device it silently breaks `/gap`: tapping Refresh routes
to `bot.callbackQuery(REFRESH_CALLBACK)`, which calls `refreshInPlace(ctx, priceMessage,
priceKeyboard)` and replaces the gap message with the full price message. The user watches their
gap view turn into something else, with no error to explain it.

**Reproduce.**

    sed -i 's|GAP_REFRESH_CALLBACK);|REFRESH_CALLBACK);|' src/keyboard.ts
    npm test     # 132/132 pass — the bug is invisible

**Suggested fix.** Extend `keyboard.test.ts` with the mirror of the existing price-keyboard
tests, plus the assertion that actually matters — that the two callback ids differ, and that
each keyboard carries the id its own handler is registered for, so the pairing cannot drift.

---

### BUG-025 · "buy-side guard fires" is ticked, but only the metric is tested

- **Severity:** Major
- **Status:** Fixed in T11
- **Task:** T10 · The gap
- **Requirement:** FR-32
- **File:** `src/gap.ts:74-80`, `src/gap.test.ts` — *"Yahoo's interbank rate visibly breaks the buy-side guard"*

**Expected.** T10's ticked Verify box reads *"Test: the buy-side guard fires on a deliberately
wrong rate (FR-32)"*. FR-32 says the buy-side gap is *"computed as a correctness guard and
logged when implausible"*. The guard is the `console.warn` in `computeGap`; "fires" means it
emits.

**Actual.** The test asserts only that `buyGapPct` exceeds 0.5% when given Yahoo's rate. It never
observes the warning. Deleting the entire `if (Math.abs(buyGapPct) > BUY_GAP_WARN_PCT)` block
leaves the suite at **132/132 green** — so the detection half of FR-32, the half that makes a
wrong rate noticeable to an operator, has no coverage at all.

The substantive claim is true: a wrong rate does move the buy side, and that is tested. What is
untested is that the code *acts* on it. Filed Major on that basis; under a strict reading of "a
ticked box that does not hold" it is a Blocker, and that call belongs to the user. It matters
more than a routine coverage gap because FR-32 is one of only two defences against Trap 4, the
highest-rated risk in the plan.

**Reproduce.** Delete the warn block from `computeGap`, run `npm test` — all green.

**Suggested fix.** Capture `console.warn` in the test and assert it fires for a wrong rate *and
stays silent for the correct one*. The second half matters as much as the first: a guard that
always warns is noise, and would be ignored exactly when it mattered.

---

### BUG-026 · The gap section carries no timestamp or staleness caveat

- **Severity:** Minor
- **Status:** Fixed in T12 (staleness labelled; the timestamp half stays open as BUG-027)
- **Task:** T10 · The gap
- **Requirement:** FR-15a, PRD §5, §6.1 Trap 4
- **File:** `src/format.ts` — `gapBlock`

**Expected.** PRD §5 states the principle explicitly: *"Each price section carries its own
timestamp, because the two sources update on different clocks."* The gap depends on **three**
clocks — gold-api's live spot, PNJ's `updateDate`, and Vietcombank's `UpdatedDate` — so it is
the section most exposed to them diverging.

**Actual.** `gapBlock` renders a heading, a figure and the rate. No timestamp, no staleness
notice. On a weekend the message reads:

    🇻🇳 Vietnam — SJC bar @ PNJ (hochiminh)
    ...
    🕐 16/08/2026 09:59 · PNJ ⚠️ not updated today     <- warned

    📊 Vietnam vs World — SJC sell
    +3.381.450 ₫   (+2.40%)                           <- same stale input, unqualified

The Vietnam block warns that its number is old; the gap block, computed *from that very number*
against a live world price, presents its result with no caveat. Vietcombank does not quote at
weekends either, so the rate may be Friday's as well.

The distortion is the same order as one we already flag:

| World moves over the weekend | Gap shifts by |
|---|---|
| 0.5% | 704.232 ₫ — 21% of the gap |
| 1% | 1.408.464 ₫ — 42% of the gap |
| 2% | 2.816.929 ₫ — 83% of the gap |

FR-28 flags a futures-derived gap because it distorts by ~40%. A 1% weekend move distorts by
42% and says nothing. That inconsistency is the finding.

The owner did decide (2026-08-18) that the gap should still be *computed* normally at weekends
rather than suppressed, and that decision stands. What was never decided is whether the result
should be *labelled* — and the PRD records neither the decision nor its rationale.

**Reproduce.** Render a snapshot with `isStale: true` and an `updatedAt` two days back; the gap
block is identical to the fresh case apart from the arithmetic.

**Suggested fix.** Pass `vietnam.isStale` into `gapBlock` and append the same
`⚠️ not updated today` marker the Vietnam section already uses, so one stale input is disclosed
in each place it affects. Record the decision in PRD §13 either way. This would also give
`FxRate.asOf` a consumer — see BUG-027.

---

### BUG-027 · `FxRate.asOf` has no reader

- **Severity:** Nit
- **Status:** Open
- **Task:** T10 · The gap
- **File:** `src/types.ts` (`FxRate.asOf`), `src/sources/fx.ts` — `parseUpdatedDate`

**Expected.** Fields exist because something consumes them. `WorldPrice.asOf` drives the world
timestamp (FR-14); `VietnamPrice.updatedAt` drives the Vietnam one (FR-15).

**Actual.** `FxRate.asOf` is declared, populated by a `parseUpdatedDate` helper with its own
fallback branch, and covered by two tests — then read by nothing outside those tests. The gap
section displays no timestamp (BUG-026), so the value never reaches a user.

Small, but it is the speculative-field smell TECHNICAL_GUIDELINES §5 warns against, and carrying
a fallback path for a value nobody reads is maintenance cost with no return.

**Reproduce.** `grep -rn "asOf" src/` — every `fx` hit is inside `fx.ts` or `fx.test.ts`.

**Suggested fix.** Decide it together with BUG-026. If the gap section gains a timestamp, `asOf`
earns its place and `parseUpdatedDate` becomes load-bearing. If not, drop both the field and the
helper — Vietcombank's rate would then be stamped by nothing, which is honest, since we would
not be showing a time.

---

### T11 closing notes on BUG-024 and BUG-025

**Both fixed 2026-08-18** in `test: cover the gap keyboard and the buy-side warning`. Neither
was a defect in shipped behaviour — the code was correct — but in both cases the mutation that
would break it left the suite green, so nothing stopped it becoming wrong later.

| Guard added | Mutation | Result |
|---|---|---|
| `gapKeyboard` covered; the two callback ids asserted distinct | `gapKeyboard` emits `REFRESH_CALLBACK` | **2 tests red** |
| `console.warn` captured; asserted to fire on a wrong rate and stay silent on the right one | the `BUY_GAP_WARN_PCT` block deleted | **1 test red** |

Both mutations were reverted and `git diff -- src/` confirmed clean; 139/139 green.

**Correction — BUG-024's reproduction step was invalid.** It gave this command:

    sed -i 's|.text("🔄 Refresh", GAP_REFRESH_CALLBACK);|...|' src/keyboard.ts

That `sed` **never matches**. The pattern contains an emoji, which does not survive to the
regex, so the command exits 0 having changed nothing. The "132/132 still green" evidence quoted
in the original entry therefore came from a mutation that never happened.

The finding itself was sound, because it rested on different evidence — `grep` confirming that
neither `gapKeyboard` nor `GAP_REFRESH_CALLBACK` appeared in any test file. T11 re-ran the
mutation properly, applying it with a node script keyed on `GAP_REFRESH_CALLBACK` alone, and
confirmed the pre-T11 suite would indeed have stayed green. So the conclusion held; one of the
two supporting facts did not.

**The wider lesson, worth keeping.** A mutation test that silently fails to apply reports
exactly the same thing as a test suite that cannot fail: everything green. The two are
indistinguishable unless the mutation is verified to have landed. Any future mutation testing in
this project should assert the file actually changed before drawing a conclusion — a `diff`
check, or a script that throws when the replacement is a no-op, as T11's did.

---

### BUG-028 · The FR-32 warning tests do not pin which side is measured

- **Severity:** Minor
- **Status:** Fixed in T12
- **Task:** T11 · Close the T10 coverage gaps
- **Requirement:** FR-32, PRD §6.1 Trap 4
- **File:** `src/gap.ts:77`, `src/gap.test.ts` — the `captureWarnings` tests

**Expected.** FR-32 exists because the **buy** side is the tell. PRD Trap 4 spells out why: at
the correct rate PNJ's buy price sits within ~0.04% of parity, while the sell side is dominated
by PNJ's ~3M ₫ dealer spread and is *expected* to sit around 2%. A guard on the sell side would
be measuring the retailer's margin, not the exchange rate. The tests added in T11 should
therefore fail if the guard is pointed at the wrong quantity.

**Actual.** They do not. Rewriting the condition in `computeGap` from `buyGapPct` to the
sell-side percentage leaves the suite at **139/139 green**:

```ts
if (Math.abs((sellGap / theoretical) * 100) > BUY_GAP_WARN_PCT) {
```

The pair passes because both percentages happen to fall on the same side of the threshold in
each fixture:

| Fixture | buy | sell | threshold | both tests still pass? |
|---|---|---|---|---|
| correct rate 26,380 | 0.04% | 2.16% | 3% | silent either way — yes |
| wrong rate 24,000 | large | larger | 3% | warns either way — yes |

So the two tests pin *that* the guard fires and *that* it stays silent, but not *what it
measures*. This is the seam between two guards that each look well covered on their own — the
same shape as BUG-011.

It is not merely theoretical. A sell-side guard sits only 0.84 percentage points below the
threshold at the correct rate, so it would start warning about a perfectly good exchange rate
the moment PNJ widened its spread past ~3% — noise on the exact signal FR-32 exists to keep
trustworthy.

The shipped code is correct; this is a gap in tests written specifically to close a gap.

**Reproduce.**

    node -e "const fs=require('fs');let s=fs.readFileSync('src/gap.ts','utf8');
    fs.writeFileSync('src/gap.ts', s.replace('if (Math.abs(buyGapPct) > BUY_GAP_WARN_PCT)',
      'if (Math.abs((sellGap / theoretical) * 100) > BUY_GAP_WARN_PCT)'));"
    npm test          # 139/139 green
    git checkout -- src/gap.ts

**Suggested fix.** Add one fixture where the two sides straddle the threshold, so only a
buy-side guard stays silent — a Vietnam quote with a deliberately wide spread, e.g. buy at
+0.5% of theoretical and sell at +5%. The correct implementation is silent; the sell-side
mutant warns. Assert silence for that case, and the mutant dies.

Cheaper alternative, if the fixture feels contrived: assert the warning text names the buy
side, which it already does (`buy-side gap ...`). That pins the intent in the message rather
than in the arithmetic, and would need updating if the guard were ever legitimately re-pointed.

---

### BUG-029 · "not updated today" is ambiguous in `/gap`

- **Severity:** Nit
- **Status:** Open
- **Task:** T12 · Label a stale gap
- **Requirement:** FR-33, FR-26
- **File:** `src/format.ts` — `gapBlock`, and `PRD.md` §5 / FR-33 wording

**Expected.** A warning should say what is wrong without the reader needing context that may not
be on screen.

**Actual.** The wording was chosen to match the Vietnam section, which works well in `/price`
because the identical phrase appears two lines above, attached to PNJ's timestamp — the reader
sees the same words twice and connects them to one fact. That was the deliberate trade-off.

`/gap` renders the same block **without** the Vietnam section, and the phrase loses its referent:

```
🥇 Gold Price

📊 Vietnam vs World — SJC sell
+3.381.450 ₫   (+2.40%)  ⚠️ not updated today
💵 USD 26.380 (Vietcombank)

🕐 18/08/2026 21:18 (GMT+7)
```

Nothing on screen says *what* was not updated. The most available reading is the wrong one —
that the gap itself is stale — which is contradicted by the current timestamp directly beneath
it. The gap was in fact computed seconds ago from a live world price and a live exchange rate;
the only old input is PNJ's quote, and it is not named.

No wrong number is shown, and `/price` reads correctly, which is why this is a Nit.

This is a specification oversight rather than an implementation deviation: FR-33 says the gap
carries *"the same `⚠️ not updated today` notice the Vietnam section uses"*, and the code does
exactly that. The wording was chosen against a `/price` preview; `/gap` was not part of that
comparison.

**Reproduce.**

    node --input-type=module -e "
    import { formatGapMessage } from './src/format.ts';
    console.log(formatGapMessage({
      world:{price:4384.7,changePct:-0.57,source:'gold-api',asOf:new Date()},
      vietnam:{buy:141300000,sell:144300000,label:'x',branch:'hochiminh',
               updatedAt:new Date('2026-08-16T02:59:20Z'),isStale:true},
      fx:{rate:26380,source:'vcb-sell',asOf:new Date()},
    },{timezone:'Asia/Ho_Chi_Minh'}));"

**Suggested fix.** Name the subject in the gap's copy — `⚠️ VN price not updated today` — and
use it in both messages. It stays close enough to the Vietnam section's wording to still read as
one fact in `/price`, while standing on its own in `/gap`. Three words, one string, and FR-33
updated to match.

The alternative — different wording per message — is worse: it doubles the strings to keep in
step for no gain, and the owner's reason for matching the Vietnam section was precisely that one
fact should not look like two problems.
