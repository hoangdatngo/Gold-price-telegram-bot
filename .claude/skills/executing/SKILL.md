---
name: executing
description: Implement one task from DEVELOPMENT_PLAN.md (T0–T9) for the gold price Telegram bot, then verify it, tick its checkboxes, update the progress bars, commit, and then automatically review what was just written. Use when asked to execute, implement, build, work on, continue, or pick up the next task or a named one like T3 — or when asked to keep going with the bot after a completed task.
---

# Execute one development plan task

**One task per run.** Complete it fully, or stop and explain why you can't. Never drift into the next task — the user reviews between tasks, and that review is the point.

## Step 1 — Orient

Read, in this order:

1. `DEVELOPMENT_PLAN.md` — the task and its checkboxes
2. `PRD.md` — the FR/AC ids the task cites
3. `TECHNICAL_GUIDELINES.md` — conventions, and §2 before writing any TypeScript

**Pick the target task:**

- Argument given (`/executing T3`) → that task
- No argument → the first task with any unticked box

**Check its dependencies.** Each task states `depends on:`. If an upstream task still has unticked boxes, stop and say so — don't build on an unfinished foundation. The one exception is T3 and T4, which are independent of each other.

## Step 2 — Pre-flight

- `git status` — if the tree is dirty with unrelated changes, ask before proceeding
- `npm run check` — must be green **before** you start, so any failure you see later is yours (skip if `package.json` doesn't exist yet, i.e. T0)
- For T3, T4, T5, T6 or T8, run `node .claude/skills/gold-bot-check/check-sources.mjs` first. If an upstream is down, say so now rather than debugging phantom bugs later

## Step 3 — Implement

Work only the **Build** checkboxes of this one task. The task's "Out of scope" line, where present, is binding.

### Code requirements

**Minimal.** Write the least code that satisfies the checkbox. No speculative abstraction, no config knobs nobody asked for, no helper that has one caller. Do not add a runtime dependency — the project is fixed at `grammy` and `node-cron`, and a third needs a PRD §13 decision-log entry agreed with the user first.

**Modular.** Respect the layering in guidelines §3.2, which flows one way and never cycles:

- `sources/*` know HTTP and upstream JSON. They know **nothing** about Telegram, grammY, or message formatting.
- `format.ts` knows domain types and presentation. It performs no HTTP itself.
- `index.ts` is the only file that touches the grammY `Bot`.
- `config.ts` and `types.ts` are leaves that import nothing from the project.
- `process.env` is read in `config.ts` and nowhere else.

**Conventional.** Match what's already there — guidelines §5, and the surrounding file over the guideline when they differ:

- ESM, named exports, one responsibility per file
- **Relative imports carry the `.ts` extension** (`./config.ts`). Without it, it fails at runtime
- Erasable syntax only — no `enum`, no `namespace`, no parameter properties
- `async`/`await`, never `.then()` chains
- `Promise.allSettled` for anything that must tolerate partial failure. Never `Promise.all`
- `Intl.NumberFormat` / `Intl.DateTimeFormat` with explicit locale **and** explicit `timeZone`. Never the host default
- Numeric separators for magnitudes: `10_000`, `50_000_000`
- Sources throw on failure; callers decide how to degrade
- Every fetch: `AbortSignal.timeout(8_000)` and a browser `User-Agent`

**Documented.** Comment *why*, never *what*. Any code implementing a requirement or a trap cites its id:

```ts
// Trap 1 (PRD §6.1): feed value is in units of 10,000 VND per lượng.
// A missed multiplier yields ~14,420 — wrong by 4 orders but still price-shaped.
const sell = Number(row.giaban) * 10_000;
```

Exported functions and types get a short doc comment saying what they return and which FRs they satisfy. Don't narrate obvious lines.

### If the plan is wrong

Implementation sometimes reveals the plan or PRD is mistaken. **Don't silently diverge.** Stop, explain the conflict, and propose the doc change. Once agreed, update the doc in the same commit — the docs are the source of truth and drift is what destroys that.

## Step 4 — Verify

Work the **Verify** checkboxes in order. Everything automatable must actually be run:

- `npm run check` — typecheck, lint, tests all green
- Tests written for this task actually pass, and **fail when the logic is broken**. A test that passes against wrong code is worse than none — briefly break the implementation, confirm red, restore.

> ## The one inviolable rule
>
> **Never tick a box you did not personally verify.**
>
> Not "the code looks right." Not "it should work." Ran it, saw it pass. A ticked box is a claim, and the whole plan is worthless if the claims aren't true.

If a Verify step fails, fix it and re-run. If you can't, stop and report — leave the box unticked and say exactly what failed.

## Step 5 — Manual gate

T2, T6, T7 and T8 have steps only the user can do — tapping buttons on a phone, watching a scheduled push land.

When you reach them:

1. Tick everything you verified yourself
2. Run `npm run progress` so the bars reflect real state
3. **Stop.** Present the remaining manual checks as a numbered list, with exactly what to do and what a pass looks like
4. Wait. Do not commit, do not continue
5. When the user reports back: tick what they confirmed, leave anything that failed unticked, and fix reported failures before finishing

Do not tick a manual box on the user's behalf until they've confirmed it.

## Step 6 — Update progress

```bash
npm run progress
```

Never hand-edit a bar, a percentage, or a count — the script derives all of them from the checkboxes. Confirm the output shows the counts you expect.

## Step 7 — Commit

Only when **every** box in the task is ticked.

Use the task's own `Commit:` line verbatim — the plan already specifies it, and following it keeps history aligned with the plan.

```bash
git add -A
git commit -m "feat: add typed config loader and domain types"
```

Include `DEVELOPMENT_PLAN.md` in the commit; the progress update belongs with the work it describes. If the task changed behaviour the PRD specifies, `PRD.md` goes in the same commit too.

Confirm `.env` is not staged. Check the diff for tokens or chat ids before committing (**FR-25**).

## Step 8 — Review, automatically

**Once the commit lands, review the task you just finished. Every time, without being asked.**

Invoke the `review` skill for the task you completed — `/review T3`. If the Skill tool does
not list it (a project skill added since the session started), follow
`.claude/skills/review/SKILL.md` directly instead. Say which task you are reviewing before
you begin.

Three adjustments, because this review follows immediately from your own work:

- **Skip review Step 5.** Do not walk the user through the device checklist a second time
  in the same session. Record what Step 5 of *this* skill already confirmed, and treat a
  step the user reported as verified.
- **Fix nothing.** Review documents; that rule holds hardest when reviewing yourself. A pass
  that writes, grades and repairs its own code grades generously.
- **Review adversarially.** You wrote it, so you are the reader most likely to skim it.
  Actively try to break it, and probe the seams *between* guards that each look well tested
  on their own — that is where BUG-011 lived, invisible to per-guard mutation testing.

### When the review finds something

Log it to `bug_finding.md`, summarise by severity, and **stop.** The user decides whether to
fix now, fold it into a later task, or accept it.

Do not fix, do not revert the commit, and do not start the next task. A Blocker or Major
finding goes at the top of your report, stated plainly as unfixed and on `main`.

### When it finds nothing

Say so plainly. Do not invent a Nit to look thorough — that wastes attention and devalues
real findings.

---

## Step 9 — Report

One report covering both the build and the review. Tell the user, briefly:

- Which task, and that it is complete
- What was built, in a sentence or two
- Verification actually run, and its result
- **Review outcome** — findings by severity with ids, or plainly that there were none
- Current progress, e.g. `T0 ✓ · 14/136 overall`
- What the next task is — but **do not start it**
---

## Task landmines

| Task | Watch for |
|---|---|
| **T0** | `node --test src/` matches no `.ts` files. Use the glob form. Exactly two runtime `dependencies` |
| **T1** | `chatId` is `string \| null` — absent is legal (FR-11). Only a missing token is fatal (FR-24) |
| **T2** | Never run two bot instances against one token. Real device needed |
| **T3** | Display spot from gold-api; Yahoo is **only** for day change. The ~$60 gap is contango, not a bug (Trap 2) |
| **T4** | Both Trap 1 (×10,000) and Trap 3 (`DD/MM/YYYY`). Never `new Date()` on PNJ's `updateDate` — it yields `Invalid Date`, which is still typed `Date` |
| **T5** | The nullable matrix. `Promise.allSettled`, never `Promise.all`. Both-null must still produce a reply (FR-22) |
| **T6** | Swallow **only** `message is not modified`. No blanket catch |
| **T7** | Restore `SCHEDULE_CRON` to `0 9 * * *` before committing |
| **T8** | Revert every URL you pointed at a bad host before committing |

## Never

- Skip the Step 8 review, or fix what it finds without asking
- Tick a box you didn't verify
- Start the next task in the same run
- Add a runtime dependency without an agreed PRD §13 entry
- Hand-edit progress bars instead of running `npm run progress`
- Commit a partially-ticked task
- Commit `.env` or any secret
- Use `any` or `@ts-expect-error` to silence a type error you don't understand — ask instead
