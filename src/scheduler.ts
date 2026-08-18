import cron from "node-cron";
import type { Config } from "./config.ts";

/**
 * The scheduled push.
 *
 * Registration is deliberately separate from sending: this module decides *whether and
 * when*, the caller decides *what to send*. That keeps `scheduler.ts` free of grammY —
 * only `index.ts` touches the bot (TECHNICAL_GUIDELINES.md §3.2) — and makes every branch
 * here testable without a token.
 *
 * @see PRD.md FR-9, FR-10, FR-11
 */

/**
 * A registered job. node-cron's timer keeps the event loop alive, so the handle has to
 * come back to the caller — see `ScheduleResult.stop` and BUG-018.
 */
export type ScheduledJob = { destroy: () => void | Promise<void> };

/** The slice of node-cron used here, injectable so tests need no real timers. */
export type ScheduleFn = (
  expression: string,
  task: () => void | Promise<void>,
  options?: { timezone?: string },
) => ScheduledJob;

/**
 * Whether a job was registered, and if not, why. Returned so callers can log it.
 *
 * When one *was* registered, `stop` must be called on shutdown. BUG-018: node-cron's
 * timer holds the event loop open, so without it `bot.stop()` resolves and the process
 * simply never exits — Ctrl+C appears to hang.
 */
export type ScheduleResult =
  | { started: true; reason: string; stop: () => Promise<void> }
  | { started: false; reason: string };

/**
 * Register the daily push, if it is both wanted and possible.
 *
 * FR-9 requires `SCHEDULE_ENABLED` *and* a `CHAT_ID`. FR-11 is the important half: a
 * missing chat id disables the push and nothing more — the bot still starts and `/price`
 * still works, because losing an unattended feature must not cost the interactive one.
 *
 * @param send Called with the validated chat id. Passing it in avoids a non-null
 *   assertion at the call site and keeps this module unaware of how sending works.
 * @param scheduleFn Injectable for tests; defaults to node-cron.
 */
export function startScheduledPush(
  config: Config,
  send: (chatId: string) => Promise<void>,
  scheduleFn: ScheduleFn = cron.schedule,
): ScheduleResult {
  if (!config.scheduleEnabled) {
    return { started: false, reason: "SCHEDULE_ENABLED is false — no push scheduled" };
  }

  const chatId = config.chatId;
  if (!chatId) {
    // FR-11. A warning, not a failure.
    return {
      started: false,
      reason: "CHAT_ID is not set — no push scheduled. Send /start and copy the id into .env",
    };
  }

  const job = scheduleFn(
    config.scheduleCron,
    async () => {
      try {
        await send(chatId);
      } catch (err) {
        // A failed push must not take the process down: the bot keeps polling and
        // /price keeps working, and tomorrow's push gets another chance.
        console.error("[scheduled push] failed:", err);
      }
    },
    { timezone: config.timezone },
  );

  return {
    started: true,
    reason: `push scheduled: ${config.scheduleCron} (${config.timezone})`,
    stop: async () => {
      await job.destroy();
    },
  };
}
