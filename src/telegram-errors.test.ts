import assert from "node:assert/strict";
import { test } from "node:test";
import { GrammyError } from "grammy";
import { isNotModified, startupErrorMessage } from "./telegram-errors.ts";

/** Build a GrammyError the way grammY does when the API rejects a call. */
function apiError(error_code: number, description: string): GrammyError {
  return new GrammyError(
    `Call to 'x' failed!`,
    { ok: false, error_code, description },
    "editMessageText",
    {},
  );
}

// ---- FR-8: swallow only "message is not modified" -----------------------------------

test("recognises Telegram's not-modified complaint", () => {
  assert.equal(
    isNotModified(
      apiError(400, "Bad Request: message is not modified: specified new message content..."),
    ),
    true,
  );
});

test("does not swallow other 400s", () => {
  // The whole point of FR-8's narrowness: a real failure must still reach bot.catch.
  for (const description of [
    "Bad Request: chat not found",
    "Bad Request: message to edit not found",
    "Bad Request: message can't be edited",
  ]) {
    assert.equal(isNotModified(apiError(400, description)), false, description);
  }
});

test("does not swallow a plain Error", () => {
  // Without the instanceof check a network error whose text happened to match would be
  // discarded silently.
  assert.equal(isNotModified(new Error("message is not modified")), false);
  assert.equal(isNotModified(new TypeError("boom")), false);
});

test("does not swallow non-errors", () => {
  for (const value of [null, undefined, "message is not modified", 400, {}]) {
    assert.equal(isNotModified(value), false, JSON.stringify(value));
  }
});

// ---- FR-24 / BUG-007 / BUG-008: startup explanations --------------------------------

test("explains a rejected token", () => {
  const message = startupErrorMessage(apiError(401, "Unauthorized"));
  assert.match(message ?? "", /TELEGRAM_BOT_TOKEN/);
  assert.match(message ?? "", /BotFather/);
});

test("explains a second instance", () => {
  const message = startupErrorMessage(apiError(409, "Conflict: terminated by other getUpdates"));
  assert.match(message ?? "", /already polling/);
});

test("returns null for anything it cannot improve on", () => {
  // null means "rethrow" — we must not swallow an unrecognised startup failure.
  assert.equal(startupErrorMessage(apiError(500, "Internal Server Error")), null);
  assert.equal(startupErrorMessage(new Error("network down")), null);
  assert.equal(startupErrorMessage(undefined), null);
});
