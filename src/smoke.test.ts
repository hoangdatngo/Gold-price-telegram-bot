import assert from "node:assert/strict";
import { test } from "node:test";

/**
 * Throwaway T0 test. Its only job is to prove the runner discovers and executes
 * `.ts` files, so later tasks can trust a green `npm test`.
 *
 * Delete once T1 lands real tests.
 */
test("node:test executes TypeScript test files", () => {
  // Stands in for PNJ's Trap 1 arithmetic (PRD §6.1) purely as a realistic sum.
  assert.equal(14_420 * 10_000, 144_200_000);
});
