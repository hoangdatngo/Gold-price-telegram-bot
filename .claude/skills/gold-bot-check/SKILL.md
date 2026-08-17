---
name: gold-bot-check
description: Verify the gold price bot's three upstream data sources (gold-api spot XAU/USD, Yahoo GC=F, PNJ Vietnamese gold) are live and returning the expected JSON shape. Use when the bot reports wrong or missing prices, when a message section shows "unavailable", when the VND figure looks off by orders of magnitude, when the Vietnamese price seems stale, before deploying, or when picking up work on this project after a break.
---

# Gold bot — upstream source check

Run the bundled script. It checks all three sources, validates shape rather than mere
reachability, and enforces the traps recorded in `PRD.md` §6.1.

```bash
node .claude/skills/gold-bot-check/check-sources.mjs
```

Exits `0` when everything passes, `1` if any source fails. Each source is checked
independently, so one failure never hides the others.

## Reading the output

```
  OK    gold-api  (spot XAU/USD)
        $4394.40 · updatedAt 2026-08-17T10:04:02Z
  OK    yahoo     (GC=F day change)
        $4450.70 vs prev close 4437.30 → +0.30%
  OK    pnj       (SJC bar @ hochiminh)
        buy 141.200.000 / sell 144.200.000 ₫ per lượng
        updateDate 17/08/2026 13:17:24
  OK    basis     (futures - spot)
        $56.30 — contango is expected, not a bug
```

## What each result means

**`gold-api` FAIL** — the displayed spot price is gone. Per `PRD.md` FR-17 the bot falls
back to the Yahoo price, so it should still reply, but the figure will be futures rather
than spot and will no longer match the TradingView XAU/USD chart the button opens.

**`yahoo` FAIL** — day change is unavailable (FR-18). The bot still shows spot. Yahoo is
also unreliable without a browser `User-Agent`; check that before concluding it is down.

**`pnj` FAIL** — the Vietnam section renders as unavailable (FR-19). If the message is
`no row with masp === "SJC"`, PNJ changed its product codes: fetch the raw response and
look at what `masp` values exist now.

**`pnj` shows `[!] NOT TODAY`** — not a failure. Vietnamese gold counters do not quote at
weekends, so `updateDate` legitimately lags. This is exactly the condition FR-15a must
surface to the user. Seeing it on a Saturday or Sunday means the flag is working; seeing
it on a weekday afternoon means PNJ has genuinely stopped updating.

**`basis` FAIL** — spot and futures have diverged by more than $250. Normal contango is
roughly $50–60. A larger gap means one of the two feeds is serving stale or wrong data;
trust neither until you know which.

## Two traps this script exists to catch

Both are documented in `PRD.md` §6.1 and both produce plausible-looking wrong output
rather than an obvious error.

1. **PNJ's x10,000 multiplier.** `giaban: 14420` means `144,200,000 ₫` per lượng. The
   script rejects any sell price outside 50M–500M, because a missed multiplier yields
   `14,420 ₫` — wrong by four orders of magnitude, but still shaped like a price.

2. **Spot vs futures.** These are different numbers and both are correct. Display spot;
   use Yahoo only to derive the day change percentage. Do not "reconcile" them.

## Related

- `PRD.md` §6 — full source contracts and observed payload shapes
- `PRD.md` §6.2 — sources already tried and rejected (`sjc.com.vn` is Cloudflare-gated;
  Yahoo `XAUUSD=X` returns no data). Do not re-attempt these.
