import assert from "node:assert/strict";
import { test } from "node:test";
import type { Config } from "./config.ts";
import { type ScheduleFn, startScheduledPush } from "./scheduler.ts";

/** A complete config, spread and overridden per case. */
const CONFIG: Config = {
  telegramBotToken: "1:abc",
  chatId: "6851544638",
  scheduleEnabled: true,
  scheduleCron: "0 9 * * *",
  timezone: "Asia/Ho_Chi_Minh",
};

/** Records what was registered and lets the test run the job on demand. */
function recorder() {
  const calls: { expression: string; timezone?: string }[] = [];
  let task: (() => void | Promise<void>) | undefined;
  let destroyed = 0;
  const scheduleFn: ScheduleFn = (expression, fn, options) => {
    calls.push({ expression, timezone: options?.timezone });
    task = fn;
    return { destroy: () => void destroyed++ };
  };
  return { calls, scheduleFn, run: () => task?.(), destroyed: () => destroyed };
}

test("registers the job with the configured expression and zone", () => {
  // FR-9. The timezone must reach node-cron, or 09:00 means 09:00 somewhere else.
  const { calls, scheduleFn } = recorder();
  const result = startScheduledPush(CONFIG, async () => {}, scheduleFn);

  assert.equal(result.started, true);
  assert.deepEqual(calls, [{ expression: "0 9 * * *", timezone: "Asia/Ho_Chi_Minh" }]);
});

test("does not register when scheduling is disabled", () => {
  const { calls, scheduleFn } = recorder();
  const result = startScheduledPush(
    { ...CONFIG, scheduleEnabled: false },
    async () => {},
    scheduleFn,
  );

  assert.equal(result.started, false);
  assert.equal(calls.length, 0, "no job may be registered");
  assert.match(result.reason, /SCHEDULE_ENABLED/);
});

test("does not register when CHAT_ID is absent, and says why", () => {
  // FR-11. This is the case that must not become a crash: losing the unattended
  // feature must not cost the interactive one.
  const { calls, scheduleFn } = recorder();
  const result = startScheduledPush({ ...CONFIG, chatId: null }, async () => {}, scheduleFn);

  assert.equal(result.started, false);
  assert.equal(calls.length, 0);
  assert.match(result.reason, /CHAT_ID/);
  assert.match(result.reason, /\/start/, "the reason should say how to fix it");
});

test("passes the validated chat id to the sender", async () => {
  const { scheduleFn, run } = recorder();
  const sentTo: string[] = [];
  startScheduledPush(CONFIG, async (chatId) => void sentTo.push(chatId), scheduleFn);

  await run();
  assert.deepEqual(sentTo, ["6851544638"]);
});

test("a failing push is logged and does not escape the job", async () => {
  // Tomorrow's push must still get a chance, and the bot must keep polling.
  const { scheduleFn, run } = recorder();
  startScheduledPush(
    CONFIG,
    async () => {
      throw new Error("Telegram is down");
    },
    scheduleFn,
  );

  const errors: unknown[] = [];
  const original = console.error;
  console.error = (...args: unknown[]) => void errors.push(args);
  try {
    await assert.doesNotReject(() => Promise.resolve(run()));
  } finally {
    console.error = original;
  }
  assert.equal(errors.length, 1, "the failure must be logged");
});

test("an empty-string chat id counts as absent", () => {
  // Belt and braces alongside BUG-001: config normalises "" to null, and the scheduler
  // must not register a job against a falsy id even if that ever regressed.
  const { calls, scheduleFn } = recorder();
  const result = startScheduledPush(
    { ...CONFIG, chatId: "" as unknown as string },
    async () => {},
    scheduleFn,
  );
  assert.equal(result.started, false);
  assert.equal(calls.length, 0);
});

test("a started schedule can be stopped, destroying the timer", async () => {
  // BUG-018. node-cron's timer holds the event loop open, so without this the process
  // never exits after bot.stop() — Ctrl+C prints "stopping…" and then hangs.
  const { scheduleFn, destroyed } = recorder();
  const result = startScheduledPush(CONFIG, async () => {}, scheduleFn);

  assert.equal(result.started, true);
  assert.equal(destroyed(), 0, "not destroyed before shutdown");
  if (result.started) await result.stop();
  assert.equal(destroyed(), 1, "shutdown must destroy the cron task");
});

test("a schedule that never started exposes no stop to call", () => {
  // The discriminated union means index.ts cannot forget the started check.
  const { scheduleFn } = recorder();
  const result = startScheduledPush({ ...CONFIG, chatId: null }, async () => {}, scheduleFn);
  assert.equal(result.started, false);
  assert.ok(!("stop" in result), "no stop on a schedule that was never registered");
});
