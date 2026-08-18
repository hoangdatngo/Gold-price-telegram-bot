import { GrammyError } from "grammy";

/**
 * Telegram error classification.
 *
 * Kept out of `index.ts` because that module starts the bot on import, so nothing there
 * can be unit-tested. These two decisions — what to swallow, and what to explain — are
 * both narrow requirements worth guarding directly (BUG-016).
 *
 * @see PRD.md FR-8, FR-24
 */

/**
 * True *only* for Telegram's complaint that an edit changed nothing.
 *
 * FR-8 is deliberately narrow: this is a no-op, not a failure, and swallowing it keeps a
 * double-tap on Refresh quiet. The `instanceof` check matters as much as the description —
 * without it an unrelated error could be mistaken for this one and silently discarded.
 */
export function isNotModified(err: unknown): boolean {
  return err instanceof GrammyError && err.description.includes("message is not modified");
}

/**
 * Operator-facing explanations for the two startup failures that actually happen.
 * Telegram already describes both accurately; the job is to surface that rather than a
 * stack trace (BUG-007, BUG-008).
 */
const STARTUP_ERRORS: Record<number, string> = {
  401: "TELEGRAM_BOT_TOKEN was rejected by Telegram (401 Unauthorized). Check the value in .env, or get a fresh token from @BotFather.",
  409: "Another instance is already polling this bot (409 Conflict). Stop it and try again — Telegram allows only one poller per token.",
};

/** The explanation for a startup failure, or `null` when we have nothing useful to add. */
export function startupErrorMessage(err: unknown): string | null {
  if (!(err instanceof GrammyError)) return null;
  return STARTUP_ERRORS[err.error_code] ?? null;
}
