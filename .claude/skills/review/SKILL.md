---
name: review
description: Review a completed DEVELOPMENT_PLAN.md task for the gold price Telegram bot — run the automated suite, re-test the ticked checkboxes to catch false claims, inspect the code against the PRD traps and the guidelines' conventions, walk manual device tests with the user, and log every finding to bug_finding.md. Use when asked to review, audit, QA, check, or verify a task or the codebase, or after /executing finishes a task.
---

# Review a completed task

**This skill finds and documents. It does not fix.**

Report findings to `bug_finding.md` and stop. Fixes go through `/executing` so they're implemented and verified under the same rules. A pass that both writes and grades its own repairs grades generously — keeping them separate is the point.

## Step 1 — Scope

- `/review` with no argument → the most recently completed task (the last one whose boxes are all ticked in `DEVELOPMENT_PLAN.md`)
- `/review T3` → that task
- `/review all` → every task completed so far, plus cross-task integration

State which scope you're using before starting.

Then read: the task in `DEVELOPMENT_PLAN.md`, every FR and AC it cites in `PRD.md`, and `TECHNICAL_GUIDELINES.md` §2–§7.

## Step 2 — Automated verification

Run, and record actual output — never assume:

```bash
npm run check                    # typecheck + lint + tests
node .claude/skills/gold-bot-check/check-sources.mjs
node scripts/update-progress.mjs --check
```

Run `/gold-bot-check` **before** investigating any data-related failure. An upstream outage looks exactly like a bug, and mistaking one for the other wastes the whole session.

### Are the tests real?

A green suite proves nothing if the tests can't fail. For each significant test in scope, **break the implementation deliberately, confirm the test goes red, then restore it.**

Prioritise the trap guards: remove the `× 10_000`, swap spot for futures, feed `updateDate` a stale date. Any test that stays green against broken code is itself a finding — severity Major, because it's a false safety signal that will let a real regression through.

Restore every deliberate break before finishing. Verify with `git diff`.

## Step 3 — Audit the ticks

A ticked box is a claim that something was verified. Re-run the automatable Verify boxes in scope and confirm each claim holds.

A tick that doesn't hold is a **Blocker** finding — it means the plan is lying about the state of the code, which is worse than the underlying bug because it hides it.

Manual-only boxes (device taps) can't be re-run here; carry them into Step 5 instead.

## Step 4 — Code inspection

Read the actual diff or files in scope. Check against the requirements that matter here.

**The three traps — PRD §6.1:**

| Check | Failure looks like |
|---|---|
| Trap 1 | VND rendering as `14.420 ₫` instead of `144.200.000 ₫`; a raw `giaban` reaching the formatter |
| Trap 2 | Spot and futures conflated; Yahoo's price displayed as spot; the ~$60 basis "corrected" |
| Trap 3 | Our fetch time on the Vietnam section; `new Date()` on PNJ's `updateDate`; `isStale` computed in the host timezone |

**Layering — guidelines §3.2:**

- Does anything in `sources/*` import grammY or know about Telegram? It must not
- Does `format.ts` perform HTTP? It must not
- Is `process.env` read anywhere but `config.ts`?
- Any import cycle?

**Conventions — guidelines §5:**

- `Promise.all` where `Promise.allSettled` is required (breaks FR-16)
- `Intl` calls missing an explicit `timeZone` or locale
- Missing `AbortSignal.timeout(8_000)` or `User-Agent` on a fetch
- Missing `.ts` on a relative import
- Non-erasable syntax — `enum`, `namespace`, parameter properties
- `any` or `@ts-expect-error` used to silence something
- A blanket catch around Telegram calls instead of only `message is not modified`

**Requirements:** for each FR the task claims, find the code that satisfies it. A requirement with no implementation is a Major finding even when tests pass.

**Quality:** dead code, a helper with one caller, speculative abstraction, a comment explaining *what* instead of *why*, a missing FR citation on trap code, an added runtime dependency without a PRD §13 entry.

**Secrets:** any token or `.env` value in code, logs, or committed files — always Blocker. A chat
id is a finding only when **committed to the repo or sent in a message**; FR-1 requires `/start`
to log it to the local console, so that line is correct and must not be flagged.

## Step 5 — Manual tests

**When invoked automatically by `/executing`, skip this step.** That run has just walked
the user through the same checklist; asking them to tap through Telegram twice in one
session buys nothing. Record what `/executing` confirmed and move on.

Otherwise: automated checks can't tap a button. When the task has device-level behaviour:

1. Present a numbered checklist: what to do, and what a pass looks like
2. **Stop and wait.** Do not guess outcomes, do not proceed
3. Record what the user reports — a failure becomes a finding like any other

Keep it short and concrete:

> 1. Send `/price`. Pass = a USD price and a VND figure in the hundred-millions.
> 2. Tap **View on TradingView**. Pass = the XAU/USD chart opens.
> 3. Tap **Refresh** twice quickly. Pass = message updates, no red error toast.

## Step 6 — Log findings

Write to `bug_finding.md` at the project root. Create it with the template below if absent; otherwise **append and update — never rewrite the file and never renumber existing entries.**

If a finding already exists, don't create a duplicate id. Update the existing entry and note the recurrence.

### Severity

| Level | Means |
|---|---|
| **Blocker** | Wrong data shown to the user, a crash, a leaked secret, or a false tick in the plan |
| **Major** | A stated requirement unmet, a broken degradation path, or a test that can't fail |
| **Minor** | Convention or layering violation, weak test coverage, missing trap citation |
| **Nit** | Naming, formatting, wording — no behavioural impact |

### Template — use exactly this shape

```markdown
# Bug Findings — Gold Price Telegram Bot

| | |
|---|---|
| **Last updated** | YYYY-MM-DD |
| **Open** | 0 Blocker · 0 Major · 0 Minor · 0 Nit |

> Logged by `/review`. Fixes go through `/executing`; this file is never edited by hand
> except to change a **Status**. Ids are permanent and never reused.

## Open

| ID | Sev | Task | Summary | Found |
|---|---|---|---|---|
| BUG-001 | Major | T4 | Staleness computed in host timezone, not Asia/Ho_Chi_Minh | 2026-08-20 |

## Resolved

| ID | Sev | Task | Summary | Fixed |
|---|---|---|---|---|

---

### BUG-001 · Staleness computed in host timezone

- **Severity:** Major
- **Status:** Open
- **Task:** T4 · Vietnam price source
- **Requirement:** FR-15a
- **File:** `src/sources/vietnam.ts:42`

**Expected.** `isStale` compares PNJ's `updateDate` against today in `TIMEZONE`
(`Asia/Ho_Chi_Minh`), per FR-15a.

**Actual.** Compared against the host's local date, so the flag is wrong for any
host not on GMT+7 — including every cloud region we'd realistically deploy to.

**Reproduce.** Set `TZ=America/New_York`, run the T4 suite with `updateDate` at
`17/08/2026 13:17:24` and a fixed clock of 17 Aug 2026 02:00 GMT+7. `isStale`
returns `true`; it should be `false`.

**Suggested fix.** Derive today's date with
`Intl.DateTimeFormat("en-GB", { timeZone: config.timezone })` and compare the
formatted `DD/MM/YYYY` strings, as `check-sources.mjs` already does.
```

Every entry needs: expected, actual, a concrete reproduction, and a suggested fix. "Looks wrong" is not a finding — if you can't state what should happen and how to trigger what does, you haven't finished investigating.

Keep the counts in the header and the summary tables in sync with the detail sections.

## Step 7 — Report

- Scope reviewed
- What was actually run, and the result
- Findings by severity, with ids — or plainly that there were none
- Whether any ticked box turned out to be false
- Recommended next step

**Say so clearly when the code is clean.** Inventing a Nit to look thorough wastes the user's attention and devalues real findings.

## Never

- Fix anything — document and stop
- Rewrite `bug_finding.md` or renumber existing ids
- Report a finding without expected, actual, and a reproduction
- Assume a command's output instead of running it
- Guess the result of a manual test
- Leave a deliberate test-breaking edit in the working tree
- Tick or untick a checkbox — that's `/executing`'s job
