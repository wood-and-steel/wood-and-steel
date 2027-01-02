# Turn log

**Audience:** anyone comparing human playthroughs with the bots, and AI agents changing `src/turnLog/`.

Bots are tuned against each other in the tournament, which says nothing about how they compare with people. The turn log records human games the same way, so the two can be compared: how fast each player gains railroad ties, when they buy a second engine and faster ones, and how they spend their turns.

## What is recorded

In playtest builds (`__INCLUDE_BOARD__`: `npm run dev`, and `npm run deploy -- --board`), End turn appends one row to the `turn_log` table for the player whose turn is ending, during play. The device that ends the turn writes it: a player's own phone, or the host's app for a bot. Each row is a snapshot (`TurnLogEntry` in `src/turnLog/turnLog.ts`):

- round, turn, player, name, and whether it's a bot
- cash, debt, engines, cargo, upgrades, Hub, Regional Office, Commodities Exchange, number of active cities
- railroad ties from fulfilled contracts, deliveries, and market deliveries
- the turn's money log (`G.turnLedger`): deliveries, loans, repayments, track paid for, purchases

Track and engine moves happen on the table, so the log doesn't have them; track spending and deliveries stand in for them.

Debt service is charged after the round's last snapshot is taken, so a player's next row is the first to show it (less cash, and for a player who went bankrupt, fewer ties and less track, and maybe more debt), and the final round's isn't in the log: a bankruptcy then shows only in the final scores. The money log doesn't list it.

It is a write-only record. Nothing reads it back into the game, and a failed write (say, the table doesn't exist yet) is logged once in the console and never blocks a turn. Production builds contain none of it (`npm run check:board-build` checks for the table name).

## Setup

Apply `src/turnLog/turn_log.sql` in the Supabase dashboard's SQL editor, once. Rows are deleted with their game.

## Reading a game's log

On a computer with the Supabase settings in `.env`:

```bash
npm run turnlog -- ABCDE          # report for game ABCDE
npm run turnlog -- ABCDE --json   # the raw entries
```

The report (`turnLogReport.ts`) has, per player: ties per round and the round they reached 20 and 40 ties, ties at every fifth round, the round of their second engine and each faster engine, upgrades by round, and how many turns they delivered (twice, usually both engines in one Run Trains), paid for track, bought engines and upgrades, borrowed, repaid, and acquired railroads.

Compare it with the bots' solo benchmark (`src/bots/tournament/results/solo.md`) and the Pace section of the tournament summary (`summary.md`); see [BOT_AGENT_GUIDE.md](BOT_AGENT_GUIDE.md).
