import assert from "node:assert/strict";
import { test } from "node:test";
import { loadConfig } from "./config.ts";

/**
 * `loadConfig` takes its environment as an argument, so these tests never mutate
 * `process.env` and can run in any order.
 */

/** A minimal valid environment. Spread and override to build each case. */
const VALID = { TELEGRAM_BOT_TOKEN: "123456789:AAtest-token" } as const;

test("throws when the token is missing, naming the variable", () => {
  assert.throws(
    () => loadConfig({}),
    // FR-24: the message must be actionable, not just "invalid config".
    (err: Error) => err.message.includes("TELEGRAM_BOT_TOKEN"),
  );
});

test("treats a blank token as missing", () => {
  // A whitespace-only value is a half-finished .env, not a valid token.
  assert.throws(() => loadConfig({ TELEGRAM_BOT_TOKEN: "   " }), /TELEGRAM_BOT_TOKEN/);
});

test("unset CHAT_ID yields null rather than throwing", () => {
  // FR-11: no chat id disables the push; it must not prevent startup.
  assert.equal(loadConfig({ ...VALID }).chatId, null);
});

test("empty-string CHAT_ID also yields null, not an empty string", () => {
  // BUG-001. This is the case that actually occurs: --env-file parses the bare
  // `CHAT_ID=` line in .env as "", so `?? null` would leave "" in place and the
  // scheduler would send to an empty chat id.
  const config = loadConfig({ ...VALID, CHAT_ID: "" });
  assert.equal(config.chatId, null);
  assert.notEqual(config.chatId, "");
});

test("whitespace-only CHAT_ID yields null", () => {
  assert.equal(loadConfig({ ...VALID, CHAT_ID: "  " }).chatId, null);
});

test("a real CHAT_ID is kept, trimmed", () => {
  assert.equal(loadConfig({ ...VALID, CHAT_ID: " 987654321 " }).chatId, "987654321");
});

test("applies defaults when optional variables are unset", () => {
  const config = loadConfig({ ...VALID });
  assert.equal(config.scheduleEnabled, true);
  assert.equal(config.scheduleCron, "0 9 * * *");
  assert.equal(config.timezone, "Asia/Ho_Chi_Minh");
});

test("rejects an invalid timezone", () => {
  assert.throws(() => loadConfig({ ...VALID, TIMEZONE: "Not/AZone" }), /TIMEZONE/);
});

test("accepts a valid non-default timezone", () => {
  assert.equal(loadConfig({ ...VALID, TIMEZONE: "UTC" }).timezone, "UTC");
});

test("rejects an invalid cron expression", () => {
  // Catching this at load beats a push that silently never fires.
  assert.throws(() => loadConfig({ ...VALID, SCHEDULE_CRON: "not-a-cron" }), /SCHEDULE_CRON/);
});

test("parses SCHEDULE_ENABLED as a boolean", () => {
  const enabled = (value: string) =>
    loadConfig({ ...VALID, SCHEDULE_ENABLED: value }).scheduleEnabled;
  assert.equal(enabled("true"), true);
  assert.equal(enabled("false"), false);
  assert.equal(enabled("TRUE"), true);
  assert.equal(enabled("0"), false);
});

test("the returned config is frozen", () => {
  const config = loadConfig({ ...VALID });
  // Guards against a caller mutating shared config at runtime.
  assert.throws(() => {
    (config as { timezone: string }).timezone = "UTC";
  }, TypeError);
});

test("accepts the full set of boolean spellings", () => {
  const enabled = (value: string) =>
    loadConfig({ ...VALID, SCHEDULE_ENABLED: value }).scheduleEnabled;
  for (const truthy of ["true", "1", "yes", "on", "TRUE", "On"]) {
    assert.equal(enabled(truthy), true, `${truthy} should parse as true`);
  }
  for (const falsy of ["false", "0", "no", "off", "FALSE", "Off"]) {
    assert.equal(enabled(falsy), false, `${falsy} should parse as false`);
  }
});

test("throws on an unrecognised SCHEDULE_ENABLED rather than defaulting to false", () => {
  // BUG-005. A typo previously read as false and silently disabled the push — the worst
  // failure direction, because nothing looks broken until 09:00 comes and goes.
  assert.throws(
    () => loadConfig({ ...VALID, SCHEDULE_ENABLED: "ture" }),
    (err: Error) => err.message.includes("SCHEDULE_ENABLED") && err.message.includes("ture"),
  );
  assert.throws(() => loadConfig({ ...VALID, SCHEDULE_ENABLED: "maybe" }), /SCHEDULE_ENABLED/);
});

test("returns the token, trimmed", () => {
  // BUG-006. Nothing previously asserted the happy-path token value, so a change that
  // corrupted it passed the entire suite.
  assert.equal(loadConfig({ TELEGRAM_BOT_TOKEN: " 123:abc " }).telegramBotToken, "123:abc");
});
