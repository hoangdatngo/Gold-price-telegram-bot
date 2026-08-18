/**
 * Shared plumbing for the source modules.
 *
 * FR-20 (timeout) and FR-21 (User-Agent) apply to every upstream call, so they live in
 * one place rather than being restated per source. A timeout that drifts out of sync
 * between two files is exactly the kind of thing nobody notices until something hangs.
 */

/** FR-20. A hung upstream must never stall a reply. */
const TIMEOUT_MS = 8_000;

/** FR-21. Yahoo is unreliable without a browser-shaped User-Agent. */
const USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64)";

/**
 * The slice of `fetch` the sources use.
 *
 * Declared structurally rather than as `typeof fetch` so tests can pass a plain stub with
 * no `Response` construction, mirroring how `loadConfig` takes its environment.
 */
export type FetchLike = (
  url: string,
  init?: { signal?: AbortSignal; headers?: Record<string, string> },
) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** GET and parse JSON, with the timeout and User-Agent every upstream call needs. */
export async function getJson(url: string, fetchFn: FetchLike): Promise<unknown> {
  const res = await fetchFn(url, {
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": USER_AGENT },
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** True for a value usable as a price or quantity: a finite, positive number. */
export function isPositiveNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * A required positive number. A 200 carrying a changed shape is the realistic upstream
 * failure — far more likely than a connection error — so callers validate before trusting.
 */
export function requirePositiveNumber(value: unknown, label: string): number {
  if (!isPositiveNumber(value)) {
    throw new Error(`${label}: expected a positive number, got ${JSON.stringify(value)}`);
  }
  return value;
}
