import { Bot } from "grammy";
import { loadConfig } from "./config.ts";
import { formatMessage, getSnapshot } from "./format.ts";
import { priceKeyboard, REFRESH_CALLBACK } from "./keyboard.ts";
import { COMMAND_LIST, UNKNOWN_INPUT, WELCOME } from "./messages.ts";
import { startScheduledPush } from "./scheduler.ts";
import { isNotModified, startupErrorMessage } from "./telegram-errors.ts";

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
  /**
   * BUG-017: answer first, and never let that call throw. It used to sit in a `finally`,
   * where its own failure replaced whatever the edit had thrown — and Telegram expires a
   * callback query after about a minute, so a slow upstream made both fail together and
   * the log named the symptom while hiding the cause.
   */
  await ctx.answerCallbackQuery().catch((err) => console.error("[answerCallbackQuery]", err));

  try {
    await ctx.editMessageText(await priceMessage(), {
      parse_mode: "HTML",
      reply_markup: priceKeyboard(),
    });
  } catch (err) {
    // FR-8: a price that has not moved is a no-op, not a failure. Nothing else is swallowed.
    if (!isNotModified(err)) throw err;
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

/**
 * FR-9, FR-10. The push reuses the exact `/price` path — same message, same keyboard —
 * so the two cannot drift. FR-11: when it cannot run, that is a logged warning and the
 * bot starts anyway.
 */
const schedule = startScheduledPush(config, async (chatId) => {
  await bot.api.sendMessage(chatId, await priceMessage(), {
    parse_mode: "HTML",
    reply_markup: priceKeyboard(),
  });
});
// FR-11: a push that cannot run is a warning, not a failure — hence warn, not error.
if (schedule.started) console.log(`[schedule] ${schedule.reason}`);
else console.warn(`[schedule] ${schedule.reason}`);

/** Stop polling on Ctrl+C so the process exits cleanly instead of being killed. */
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, async () => {
    console.log(`\n[${signal}] stopping…`);
    // BUG-018: node-cron's timer keeps the event loop alive, so the job must be
    // destroyed too — otherwise bot.stop() resolves and the process never exits.
    if (schedule.started) await schedule.stop();
    await bot.stop();
  });
}

try {
  await bot.start({
    onStart: (botInfo) => console.log(`Bot @${botInfo.username} is running. Ctrl+C to stop.`),
  });
} catch (err) {
  const known = startupErrorMessage(err);
  if (!known) throw err;
  console.error(`\n${known}`);
  process.exit(1);
}
