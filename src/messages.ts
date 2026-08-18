/**
 * Every string the bot says back to a user.
 *
 * BUG-009: these lived inline in `index.ts`, where nothing could test them — changing a
 * reply left all tests green. Holding them here keeps `index.ts` as thin wiring and lets
 * the requirements they encode be asserted directly.
 *
 * @see PRD.md FR-1, FR-3, FR-4
 */

/** The commands the bot answers. `index.ts` registers a handler for each `name`. */
export const COMMANDS = [
  { name: "price", description: "current gold price" },
  { name: "gap", description: "vietnam vs world gold price" },
  { name: "help", description: "show this list" },
] as const;

/** FR-3. Derived from `COMMANDS`, so the list cannot drift from what is registered. */
export const COMMAND_LIST = COMMANDS.map((c) => `/${c.name} — ${c.description}`).join("\n");

/** FR-1. Shown by `/start`, and deliberately includes the same list `/help` gives. */
export const WELCOME = ["Gold price bot.", "", COMMAND_LIST].join("\n");

/** FR-4. Unrecognised input gets a nudge, never an error. */
export const UNKNOWN_INPUT = "Unknown command. Send /help to see what I can do.";
