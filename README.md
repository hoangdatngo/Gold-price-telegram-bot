# Gold Price Telegram Bot

A personal Telegram bot that reports the world gold price (XAU/USD) and the Vietnamese
price (PNJ's counter quote for SJC bars) in one glanceable message.
Pull it any time with `/price`, or let it arrive on its own each morning.
Every message carries a tap-through button to the XAU/USD chart on TradingView.

```
🥇 Gold Price

🌍 World — XAU/USD
$4,391.80 /oz
Day ▼ -0.59%
🕐 18/08/2026 16:59 (GMT+7)

🇻🇳 Vietnam — SJC bar @ PNJ (hochiminh)
Buy   141.300.000 ₫
Sell  144.300.000 ₫
per lượng
🕐 18/08/2026 09:59 · PNJ
```

---

## Requirements

- **Node.js 24 or newer** (`node --version`). The project runs TypeScript directly with no
  build step, which needs v24 — and it uses Node's own `fetch` and `--env-file`, so there is
  nothing else to install beyond the two runtime dependencies.

## Setup

**1. Create the bot.** Message [@BotFather](https://t.me/BotFather) on Telegram, send
`/newbot`, follow the prompts, and copy the token it gives you.

**2. Configure.** Copy the template and paste your token in:

```bash
cp .env.example .env      # PowerShell: Copy-Item .env.example .env
```

```dotenv
TELEGRAM_BOT_TOKEN=123456789:AA...your-token-here
```

**3. Install and run.**

```bash
npm install
npm run check     # typecheck + lint + tests — all three should be green
npm start
```

The console prints `Bot @yourbot is running.` Message the bot `/price` and you have prices.

### Getting your chat id

`CHAT_ID` is only needed for the scheduled push, and Telegram never shows it in the app —
so **the bot logs it for you**:

1. With the bot running, send it `/start`.
2. Your terminal prints `[chat id] 123456789  — copy this into .env as CHAT_ID`.
3. Paste that number into `.env` as `CHAT_ID` and restart.

Without `CHAT_ID` the bot still starts and `/price` still works; it just logs a warning and
skips the push.

## Commands

| Command | What it does |
|---|---|
| `/start` | Welcome message, and logs your chat id to the console |
| `/price` | Current prices, with the TradingView and Refresh buttons |
| `/help` | Lists the commands |

**📈 View on TradingView** opens the XAU/USD chart. **🔄 Refresh** re-fetches and edits the
message in place.

## Configuration

Full descriptions, defaults and rationale live in [PRD §8](./PRD.md#8-configuration) — this
table is just the index.

| Variable | Required | Default |
|---|---|---|
| `TELEGRAM_BOT_TOKEN` | Yes — the bot exits without it | — |
| `CHAT_ID` | Push only | — |
| `SCHEDULE_ENABLED` | No | `true` |
| `SCHEDULE_CRON` | No | `0 9 * * *` |
| `TIMEZONE` | No | `Asia/Ho_Chi_Minh` |

`.env` is gitignored and must never be committed. `.env.example` is the committed template.

## Development

```bash
npm run dev       # --watch, restarts on save
npm run check     # typecheck + lint + tests — run this before every commit
```

Tests stub the network, so they pass offline and never flake on a moving gold price. To check
the **live** upstreams — before you go debugging a price that looks wrong — run the
`/gold-bot-check` skill, or directly:

```bash
node .claude/skills/gold-bot-check/check-sources.mjs
```

It tells you in seconds whether gold-api, Yahoo and PNJ are healthy, which separates an
upstream outage from a bug here.

### Windows / PowerShell

PowerShell's default `Restricted` execution policy blocks `npm.ps1`, so `npm start` fails with
*"running scripts is disabled on this system"*. Any one of these fixes it:

```powershell
node --env-file=.env src/index.ts              # skip npm entirely
npm.cmd start                                  # the .cmd shim is not blocked
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned   # permanent, per-user
```

## Deployment

There is nothing to change in the code. Long polling needs no public URL and no inbound port,
and the bot writes nothing to disk.

1. Push the repo to GitHub.
2. Point Railway / Render / Fly at it, as a **background worker** — not a web service. This bot
   receives no inbound traffic, so a tier that sleeps idle web services would suspend it and the
   scheduled push would simply never arrive, with nothing to signal it.
3. Set the same environment variables in the host's dashboard.
4. Build command `npm ci`, start command `npm start`. No change needed: `start` uses
   `--env-file-if-exists`, so it reads `.env` locally and falls back to the host's injected
   variables when there isn't one.

`.node-version` pins Node 24, which is required — this project executes TypeScript with no build
step, and that only works on 24+. `engines` alone is not enough, because several hosts ignore it
and read `.node-version` instead, defaulting to an older Node where startup fails.

> **Run exactly one instance.** Telegram long polling does not tolerate two processes on the
> same token — they fight over updates, and the symptom is messages arriving erratically or
> not at all. That includes leaving a local `npm start` running while a deployed copy polls.

## Documentation

| Document | Contents |
|---|---|
| [`PRD.md`](./PRD.md) | What and why — requirements, data sources, the three traps, acceptance criteria |
| [`TECHNICAL_GUIDELINES.md`](./TECHNICAL_GUIDELINES.md) | How — stack, architecture, conventions, testing |
| [`DEVELOPMENT_PLAN.md`](./DEVELOPMENT_PLAN.md) | Task breakdown T0–T10 and progress |
| [`bug_finding.md`](./bug_finding.md) | Review findings, open and resolved |
| `/gold-bot-check` | Skill that verifies the three upstream sources are live |

## Data sources and one warning

- **[gold-api.com](https://api.gold-api.com/price/XAU)** — spot XAU/USD, the price displayed.
- **Yahoo Finance `GC=F`** — day change only, and the price fallback if gold-api is down.
  Futures run roughly $50–60 above spot; that gap is contango, not a bug (PRD Trap 2).
- **PNJ** — Vietnamese gold. This is **PNJ's own counter price for SJC-brand bars** at the
  branch named in the message, *not* SJC's official published price. Vietnamese counters do
  not quote at weekends, so the message flags `⚠️ not updated today` when PNJ's own timestamp
  is not today's (PRD Trap 3).

If a source is down the message degrades rather than failing: the other section still renders,
and a total outage produces an explanatory reply instead of silence.
