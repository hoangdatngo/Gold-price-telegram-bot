import { validate as isValidCron } from "node-cron";

/**
 * Environment configuration.
 *
 * `process.env` is read here and nowhere else in the project
 * (TECHNICAL_GUIDELINES.md §3.2), so there is exactly one place to look when a
 * setting misbehaves and exactly one place that needs a test.
 *
 * @see PRD.md §8
 */

/** Defaults for every optional variable. Deliberately not spread across call sites. */
const DEFAULTS = {
  scheduleEnabled: true,
  scheduleCron: "0 9 * * *",
  timezone: "Asia/Ho_Chi_Minh",
} as const;

/** Values accepted for a boolean variable. Anything else is a configuration error. */
const TRUE_VALUES = new Set(["true", "1", "yes", "on"]);
const FALSE_VALUES = new Set(["false", "0", "no", "off"]);

export type Config = {
  /** Bot token from @BotFather. The only variable whose absence is fatal (FR-24). */
  telegramBotToken: string;
  /** Scheduled-push destination. `null` when unset — the push is skipped, not fatal (FR-11). */
  chatId: string | null;
  /** Master switch for the scheduled push. */
  scheduleEnabled: boolean;
  /** Cron expression for the push, validated at load. */
  scheduleCron: string;
  /** IANA zone for the cron schedule and every displayed timestamp. */
  timezone: string;
};

/** A source of environment variables. Injectable so tests need no global mutation. */
type Env = Record<string, string | undefined>;

/**
 * Trim a variable and treat blank as absent.
 *
 * BUG-001: Node's `--env-file` parses a bare `CHAT_ID=` as `""`, not `undefined`,
 * and `.env.example` ships exactly that line. `env.CHAT_ID ?? null` would therefore
 * yield `""` — falsy, so it looks handled, but it is not `null` and would leave the
 * scheduler sending to an empty chat id (FR-11).
 */
function optional(raw: string | undefined): string | null {
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

/**
 * Parse a boolean variable, falling back to `fallback` when it is absent.
 *
 * BUG-005: an unrecognised value throws rather than silently reading as false. A typo
 * in SCHEDULE_ENABLED would otherwise disable the scheduled push in silence — exactly
 * the "surfaces much later as a push that never fires" failure that the cron and
 * timezone checks exist to prevent.
 */
function flag(raw: string | undefined, fallback: boolean, name: string): boolean {
  const value = optional(raw);
  if (value === null) return fallback;

  const normalised = value.toLowerCase();
  if (TRUE_VALUES.has(normalised)) return true;
  if (FALSE_VALUES.has(normalised)) return false;

  throw new Error(`${name} must be one of true/false/yes/no/on/off/1/0, got: ${value}`);
}

/** True when the runtime recognises `zone` as an IANA timezone. */
function isValidTimezone(zone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: zone });
    return true;
  } catch {
    // Intl throws RangeError for an unknown zone; anything unparseable is invalid.
    return false;
  }
}

/**
 * Read, validate and freeze the configuration.
 *
 * Fails fast only on a missing token (FR-24); every other problem is a hard error
 * too, because a malformed cron, timezone or boolean would otherwise surface much
 * later as a push that silently never fires.
 *
 * @param env Variable source. Defaults to `process.env`; tests pass a fixture.
 * @throws Error naming the offending variable.
 */
export function loadConfig(env: Env = process.env): Readonly<Config> {
  const telegramBotToken = optional(env.TELEGRAM_BOT_TOKEN);
  if (!telegramBotToken) {
    throw new Error(
      "TELEGRAM_BOT_TOKEN is required. Create a bot with @BotFather and add the token to .env",
    );
  }

  const timezone = optional(env.TIMEZONE) ?? DEFAULTS.timezone;
  if (!isValidTimezone(timezone)) {
    throw new Error(`TIMEZONE is not a valid IANA zone: ${timezone}`);
  }

  const scheduleCron = optional(env.SCHEDULE_CRON) ?? DEFAULTS.scheduleCron;
  if (!isValidCron(scheduleCron)) {
    throw new Error(`SCHEDULE_CRON is not a valid cron expression: ${scheduleCron}`);
  }

  return Object.freeze({
    telegramBotToken,
    chatId: optional(env.CHAT_ID),
    scheduleEnabled: flag(env.SCHEDULE_ENABLED, DEFAULTS.scheduleEnabled, "SCHEDULE_ENABLED"),
    scheduleCron,
    timezone,
  });
}
