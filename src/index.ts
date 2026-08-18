import { Bot, GrammyError } from "grammy";
import { loadConfig } from "./config.ts";

/**
 * Entry point. The only file that touches the grammY `Bot`
 * (TECHNICAL_GUIDELINES.md §3.2).
 *
 * T2 is the walking skeleton: real Telegram transport, placeholder data. `/price`
 * returns a stub until T6 wires it to the live sources, so that a wrong price later
 * can never be confused with a broken connection now.
 */

const config = loadConfig();
const bot = new Bot(config.telegramBotToken);

/** Shown by /start and /help so the two never drift apart. */
const COMMAND_LIST = ["/price — current gold price", "/help — show this list"].join("\n");

/**
 * FR-1. The welcome, plus the chat id logged to the console.
 *
 * Logging the id is the only way to discover it: Telegram never shows it in the
 * client, and CHAT_ID is required for the scheduled push in T7.
 */
bot.command("start", async (ctx) => {
  console.log(`[chat id] ${ctx.chat.id}  — copy this into .env as CHAT_ID`);
  await ctx.reply(["Gold price bot.", "", COMMAND_LIST].join("\n"));
});

/** FR-3. */
bot.command("help", async (ctx) => {
  await ctx.reply(COMMAND_LIST);
});

/** Placeholder until T6. Deliberately not wired to any source yet. */
bot.command("price", async (ctx) => {
  await ctx.reply("Price data coming soon.");
});

/**
 * FR-4. Anything that is not a known command gets a nudge, never an error.
 *
 * Registered last so it only sees messages no command handler claimed.
 */
bot.on("message:text", async (ctx) => {
  await ctx.reply("Unknown command. Send /help to see what I can do.");
});

/**
 * FR-23. A transient failure — a network blip, a Telegram 5xx — must log and let
 * the process keep polling rather than take the bot down.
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
