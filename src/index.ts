import { Bot, GrammyError } from "grammy";
import { loadConfig } from "./config.ts";
import { formatMessage, getSnapshot } from "./format.ts";
import { priceKeyboard, REFRESH_CALLBACK } from "./keyboard.ts";
import { COMMAND_LIST, UNKNOWN_INPUT, WELCOME } from "./messages.ts";

/**
 * Entry point. The only file that touches the grammY `Bot`
 * (TECHNICAL_GUIDELINES.md §3.2), and deliberately thin: replies live in `messages.ts`,
 * composition in `format.ts`, the keyboard in `keyboard.ts`.
 */

const config = loadConfig();
const bot = new Bot(config.telegramBotToken);

/** The price message, rendered in the configured zone. Shared by `/price` and refresh. */
async function priceMessage(): Promise<string> {
  const snapshot = await getSnapshot({ timezone: config.timezone });
  return formatMessage(snapshot, { timezone: config.timezone });
}

/** True only for Telegram's "nothing changed" complaint on an edit (FR-8). */
function isNotModified(err: unknown): boolean {
  return err instanceof GrammyError && err.description.includes("message is not modified");
}

/**
 * FR-1. The welcome, plus the chat id logged to the console.
 *
 * Logging the id is the only way to discover it: Telegram never shows it in the client,
 * and `CHAT_ID` is required for the scheduled push in T7.
 */
bot.command("start", async (ctx) => {
  console.log(`[chat id] ${ctx.chat.id}  — copy this into .env as CHAT_ID`);
  await ctx.reply(WELCOME);
});

/** FR-3. */
bot.command("help", async (ctx) => {
  await ctx.reply(COMMAND_LIST);
});

/** FR-2. Live prices plus the tap-through chart and refresh buttons. */
bot.command("price", async (ctx) => {
  await ctx.reply(await priceMessage(), {
    parse_mode: "HTML",
    reply_markup: priceKeyboard(),
  });
});

/**
 * FR-6. Re-fetch and edit in place, keeping the keyboard.
 *
 * FR-8: a price that has not moved makes Telegram reject the edit as "message is not
 * modified". That is a no-op, not a failure, so it alone is swallowed — anything else
 * still reaches `bot.catch`. FR-7: the spinner is cleared either way, which is why
 * `answerCallbackQuery` sits in `finally`.
 */
bot.callbackQuery(REFRESH_CALLBACK, async (ctx) => {
  try {
    await ctx.editMessageText(await priceMessage(), {
      parse_mode: "HTML",
      reply_markup: priceKeyboard(),
    });
  } catch (err) {
    if (!isNotModified(err)) throw err;
  } finally {
    await ctx.answerCallbackQuery();
  }
});

/**
 * FR-4. Anything that is not a known command gets a nudge, never an error.
 *
 * Registered last so it only sees messages no command handler claimed.
 */
bot.on("message:text", async (ctx) => {
  await ctx.reply(UNKNOWN_INPUT);
});

/**
 * FR-23. A transient failure — a network blip, a Telegram 5xx — must log and let the
 * process keep polling rather than take the bot down.
 */
bot.catch((err) => {
  console.error(`[error] update ${err.ctx.update.update_id}:`, err.error);
});

/** Stop polling on Ctrl+C so the process exits cleanly instead of being killed. */
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    console.log(`\n[${signal}] stopping…`);
    void bot.stop();
  });
}

/**
 * Messages for the two startup failures an operator will actually hit. Telegram already
 * describes both accurately; the job here is to surface that instead of a stack trace.
 */
const STARTUP_ERRORS: Record<number, string> = {
  401: "TELEGRAM_BOT_TOKEN was rejected by Telegram (401 Unauthorized). Check the value in .env, or get a fresh token from @BotFather.",
  409: "Another instance is already polling this bot (409 Conflict). Stop it and try again — Telegram allows only one poller per token.",
};

/**
 * BUG-007 / BUG-008: `bot.catch()` only sees errors thrown while handling an update.
 * Failures in the polling loop reject this promise instead, so without a catch here an
 * unhandled rejection kills the process with a raw stack trace — and for a 409 it is the
 * *already running* instance that dies, which is the opposite of what anyone expects.
 */
try {
  await bot.start({
    onStart: (botInfo) => console.log(`Bot @${botInfo.username} is running. Ctrl+C to stop.`),
  });
} catch (err) {
  const known = err instanceof GrammyError ? STARTUP_ERRORS[err.error_code] : undefined;
  if (!known) throw err;
  console.error(`\n${known}`);
  process.exit(1);
}
