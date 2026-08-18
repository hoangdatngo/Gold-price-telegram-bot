# Bug Findings — Gold Price Telegram Bot

| | |
|---|---|
| **Last updated** | 2026-08-18 |
| **Open** | 0 Blocker · 0 Major · 0 Minor · 1 Nit |

> Logged by `/review`. Fixes go through `/executing`; this file is never edited by hand
> except to change a **Status**. Ids are permanent and never reused.

## Open

| ID | Sev | Task | Summary | Found |
|---|---|---|---|---|
| BUG-004 | Nit | T0 | No `.gitattributes`; line-ending behaviour depends on each machine's config | 2026-08-18 |

## Resolved

| ID | Sev | Task | Summary | Fixed |
|---|---|---|---|---|
| BUG-001 | Minor | T0 → T1 | `CHAT_ID=` parsed as `""`, not `undefined` | 2026-08-18 |
| BUG-002 | Minor | T0 → T1 | Committed `.mjs` files were outside lint coverage | 2026-08-18 |
| BUG-003 | Minor | T0 → T1 | Nothing owned deleting `src/smoke.test.ts` | 2026-08-18 |
| BUG-005 | Minor | T1 | `SCHEDULE_ENABLED` typo silently disabled the push | 2026-08-18 |
| BUG-006 | Minor | T1 | No test guarded the returned `telegramBotToken` | 2026-08-18 |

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

- **Severity:** Nit
- **Status:** Open
- **Task:** T0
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
