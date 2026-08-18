import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMAND_LIST, COMMANDS, UNKNOWN_INPUT, WELCOME } from "./messages.ts";

/**
 * BUG-009. These assert the *requirements* the strings encode, not their exact wording —
 * a change-detector test that breaks on any rephrasing would just get deleted.
 */

/**
 * The commands the PRD requires, named independently of `COMMANDS`.
 *
 * Iterating `COMMANDS` to check `COMMAND_LIST` is self-referential: delete an entry and
 * the loop simply checks less, so a removed command passes. Naming them here gives the
 * assertion a source of truth the implementation cannot quietly change.
 */
// FR-2, FR-26, FR-3 — the commands the PRD requires. Keep in step with PRD §4.
const REQUIRED_COMMANDS = ["price", "gap", "help"] as const;

test("every command the PRD requires appears in the list", () => {
  // FR-2 and FR-3.
  for (const name of REQUIRED_COMMANDS) {
    assert.ok(COMMAND_LIST.includes(`/${name} `), `must list /${name}`);
  }
});

test("COMMANDS and the required set agree, in both directions", () => {
  // Catches a command added to COMMANDS but not to the PRD's list, and vice versa.
  const declared = COMMANDS.map((c) => c.name).sort();
  assert.deepEqual(declared, [...REQUIRED_COMMANDS].sort());
});

test("the list is derived from COMMANDS, so it cannot drift", () => {
  for (const command of COMMANDS) {
    assert.ok(COMMAND_LIST.includes(`/${command.name} `), `must list /${command.name}`);
  }
});

test("the command list describes what each command does", () => {
  for (const command of COMMANDS) {
    assert.ok(COMMAND_LIST.includes(command.description), `must describe /${command.name}`);
  }
});

test("the welcome includes the same list /help gives", () => {
  // FR-1 and FR-3 must not drift apart — a user who only ever sends /start still
  // learns every command.
  assert.ok(WELCOME.includes(COMMAND_LIST));
});

test("unrecognised input points at /help", () => {
  // FR-4. The nudge is the whole point; without it the reply is a dead end.
  assert.match(UNKNOWN_INPUT, /\/help/);
});

test("no reply string is empty or whitespace", () => {
  for (const [name, value] of Object.entries({ COMMAND_LIST, WELCOME, UNKNOWN_INPUT })) {
    assert.ok(value.trim().length > 0, `${name} must not be blank`);
  }
});
