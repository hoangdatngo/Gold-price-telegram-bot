#!/usr/bin/env node
// Recomputes every progress bar in DEVELOPMENT_PLAN.md from its own checkboxes.
//
//   node scripts/update-progress.mjs           rewrite the file
//   node scripts/update-progress.mjs --check   exit 1 if it's out of date, change nothing
//
// Checkboxes are the source of truth; every bar, percentage and count is derived.
// Nothing else in the document is touched.

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const FILE = join(dirname(fileURLToPath(import.meta.url)), "..", "DEVELOPMENT_PLAN.md");
const CHECK_ONLY = process.argv.includes("--check");

const FULL = "█";
const EMPTY = "░";

/** Bar that only reads as complete when it genuinely is. */
function bar(done, total, width) {
  if (total === 0) return EMPTY.repeat(width);
  if (done >= total) return FULL.repeat(width);
  // Floor, capped one short of full, so 135/136 never renders as a finished bar.
  const filled = Math.min(width - 1, Math.floor((done / total) * width));
  return FULL.repeat(filled) + EMPTY.repeat(width - filled);
}

function pct(done, total) {
  if (total === 0) return 0;
  if (done >= total) return 100;
  return Math.min(99, Math.floor((done / total) * 100));
}

const isBarLine = (l) => /^[█░]{10,}\s+\d+%\s+\d+\/\d+\s*$/.test(l);
const barLine = (done, total) => `${bar(done, total, 20)}  ${pct(done, total)}%   ${done}/${total}`;

const src = await readFile(FILE, "utf8");
const eol = src.includes("\r\n") ? "\r\n" : "\n";
const lines = src.split(/\r?\n/);

// ---- Pass 1: count checkboxes per task, remember where each bar lives ----------
const tasks = [];
let currentPhase = null;
let currentTask = null;
let overallBarIndex = -1;

for (const [i, line] of lines.entries()) {
  const phase = /^# Phase (\d+)/.exec(line);
  if (phase) {
    currentPhase = Number(phase[1]);
    currentTask = null;
    continue;
  }

  const heading = /^## (.+)/.exec(line);
  if (heading) {
    const task = /^(T\d+)\b/.exec(heading[1]);
    // A non-task h2 (Coverage matrix, Risks, Task tracker) closes the current task,
    // so trailing checkboxes can never be miscounted into T9.
    currentTask = task
      ? { id: task[1], phase: currentPhase, done: 0, total: 0, barIndex: -1 }
      : null;
    if (currentTask) tasks.push(currentTask);
    continue;
  }

  if (isBarLine(line)) {
    if (currentTask) {
      if (currentTask.barIndex === -1) currentTask.barIndex = i;
    } else if (overallBarIndex === -1) {
      overallBarIndex = i;
    }
    continue;
  }

  const box = /^- \[([ xX])\]/.exec(line);
  if (box && currentTask) {
    currentTask.total++;
    if (box[1] !== " ") currentTask.done++;
  }
}

if (tasks.length === 0) {
  console.error("No task sections found — expected headings like '## T0 · ...'");
  process.exit(1);
}

const totalDone = tasks.reduce((n, t) => n + t.done, 0);
const totalAll = tasks.reduce((n, t) => n + t.total, 0);

const phases = new Map();
for (const t of tasks) {
  const p = phases.get(t.phase) ?? { done: 0, total: 0 };
  p.done += t.done;
  p.total += t.total;
  phases.set(t.phase, p);
}
const byId = new Map(tasks.map((t) => [t.id, t]));

// ---- Pass 2: rewrite every derived figure --------------------------------------
for (const t of tasks) {
  if (t.barIndex >= 0) lines[t.barIndex] = barLine(t.done, t.total);
}
if (overallBarIndex >= 0) lines[overallBarIndex] = barLine(totalDone, totalAll);

for (const [i, line] of lines.entries()) {
  // Header: | **Total** | 10 tasks · 136 checkpoints · ~12 hours |
  const header = /^\|\s*\*\*Total\*\*\s*\|\s*\d+ tasks · \d+ checkpoints · (.+?)\s*\|\s*$/.exec(
    line,
  );
  if (header) {
    lines[i] = `| **Total** | ${tasks.length} tasks · ${totalAll} checkpoints · ${header[1]} |`;
    continue;
  }

  // Phase rollup: | 0 · Foundation | `░░░░░░░░░░` | 0/23 |
  const phaseRow = /^\|\s*(\d+)\s*·\s*([^|]+?)\s*\|\s*`[█░]+`\s*\|\s*\d+\/\d+\s*\|\s*$/.exec(line);
  if (phaseRow) {
    const p = phases.get(Number(phaseRow[1])) ?? { done: 0, total: 0 };
    lines[i] =
      `| ${phaseRow[1]} · ${phaseRow[2]} | \`${bar(p.done, p.total, 10)}\` | ${p.done}/${p.total} |`;
    continue;
  }

  // Tracker row: | T0 | Scaffold | `░░░…` | 0/14 | ~45 min |
  const taskRow =
    /^\|\s*(T\d+)\s*\|\s*([^|]+?)\s*\|\s*`[█░]+`\s*\|\s*\d+\/\d+\s*\|\s*([^|]*?)\s*\|\s*$/.exec(
      line,
    );
  if (taskRow) {
    const t = byId.get(taskRow[1]);
    if (t) {
      lines[i] =
        `| ${t.id} | ${taskRow[2]} | \`${bar(t.done, t.total, 20)}\` | ${t.done}/${t.total} | ${taskRow[3]} |`;
    }
    continue;
  }

  // Tracker total: | | **Total** | `░░░…` | **0/136** | **~12 h** |
  const totalRow =
    /^\|\s*\|\s*\*\*Total\*\*\s*\|\s*`[█░]+`\s*\|\s*\*\*\d+\/\d+\*\*\s*\|\s*(.*?)\s*\|\s*$/.exec(
      line,
    );
  if (totalRow) {
    lines[i] =
      `| | **Total** | \`${bar(totalDone, totalAll, 20)}\` | **${totalDone}/${totalAll}** | ${totalRow[1]} |`;
  }
}

// ---- Report ---------------------------------------------------------------------
const out = lines.join(eol);
const changed = out !== src;

for (const t of tasks) {
  const flag = t.done === t.total && t.total > 0 ? "✓" : " ";
  console.log(
    `  ${flag} ${t.id.padEnd(3)} ${bar(t.done, t.total, 20)} ${String(t.done).padStart(3)}/${t.total}`,
  );
}
console.log(
  `\n  Total ${bar(totalDone, totalAll, 20)} ${totalDone}/${totalAll}  (${pct(totalDone, totalAll)}%)\n`,
);

if (CHECK_ONLY) {
  console.log(
    changed
      ? "DEVELOPMENT_PLAN.md is out of date — run: npm run progress"
      : "DEVELOPMENT_PLAN.md is up to date.",
  );
  process.exit(changed ? 1 : 0);
}

if (!changed) {
  console.log("Already up to date — nothing written.");
  process.exit(0);
}

await writeFile(FILE, out, "utf8");
console.log("Updated DEVELOPMENT_PLAN.md");
