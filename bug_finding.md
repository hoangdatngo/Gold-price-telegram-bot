# Bug Findings — Gold Price Telegram Bot

| | |
|---|---|
| **Last updated** | 2026-08-18 |
| **Open** | 0 Blocker · 0 Major · 3 Minor · 1 Nit |
| **Scheduled** | BUG-001, BUG-002, BUG-003 absorbed into T1 (2026-08-18) |

> Logged by `/review`. Fixes go through `/executing`; this file is never edited by hand
> except to change a **Status**. Ids are permanent and never reused.

## Open

| ID | Sev | Task | Summary | Found |
|---|---|---|---|---|
| BUG-001 | Minor | T0 → T1 | `CHAT_ID=` parses as `""`, not `undefined` — will break the `string \| null` contract | 2026-08-18 |
| BUG-002 | Minor | T0 → T1 | Committed `.mjs` files are outside lint coverage; 3 real errors already present | 2026-08-18 |
| BUG-003 | Minor | T0 → T1 | Nothing owns deleting `src/smoke.test.ts`, despite its own comment saying T1 should | 2026-08-18 |
| BUG-004 | Nit | T0 | No `.gitattributes`; line-ending behaviour depends on each machine's config | 2026-08-18 |

## Resolved

| ID | Sev | Task | Summary | Fixed |
|---|---|---|---|---|

---

### BUG-001 · `CHAT_ID=` parses as an empty string, not `undefined`

- **Severity:** Minor (latent — becomes Major if it reaches T7 unhandled)
- **Status:** Open — scheduled in T1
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
- **Status:** Open — scheduled in T1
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
- **Status:** Open — scheduled in T1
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
