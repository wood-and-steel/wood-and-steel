# Starting pairs experiment

**Question:** with equal players, does the Starting Segment a player takes change their chance of winning? The experiment measures that with bots, and is the check for any change to the starting pairs, their starting cash bonuses and penalties, or starting contracts.

## Where things stand

The game has five starting pairs (Philadelphia–Washington was removed in December 2026) and starting cash bonuses and penalties by player count (`STARTING_CASH_BONUSES` in `src/rules/rulesData.ts`, the rulebook's Setup table; a negative amount is a penalty taken from starting cash):

| Starting Segment | 3 players | 4 players | 5 players |
|---|---|---|---|
| Montreal – Quebec City | $4,000 | $4,000 | $4,000 |
| Boston – Portland ME | −$3,000 | −$2,000 | — |
| New York – Philadelphia | — | $3,000 | $4,000 |
| Norfolk – Raleigh | — | — | $3,000 |
| Charleston – Savannah | $5,000 | $4,000 | $3,000 |

Latest win rates with these amounts, no breadth and depth bonuses. All Builder, assigned pairs, 960 games per player count on seed 3, ±95% clustered by seed; reports `current-3p.md`, `current-4p.md`, `current-5p.md`. Fair is 33.3%, 25% and 20%. In parentheses, the previous run on the same seeds (the `current-*` reports' earlier versions in git history), before Boston–Portland ME's penalty and with Charleston–Savannah at $2,000 at 5 players.

| Pair | 3 players | 4 players | 5 players |
|---|---|---|---|
| Boston–Portland ME | 37.5% ±4.0 (41.7) | **29.0%** ±3.0 (31.2) | 21.6% ±2.4 (21.7) |
| Montreal–Quebec City | 35.7% ±4.3 (32.2) | 23.1% ±3.0 (21.4) | 19.6% ±2.3 (18.8) |
| Norfolk–Raleigh | 33.7% ±4.3 (31.4) | 25.1% ±3.2 (25.7) | 20.6% ±2.5 (19.9) |
| Charleston–Savannah | 29.8% ±3.8 (30.9) | 22.4% ±2.8 (23.4) | 17.7% ±2.5 (17.1) |
| New York–Philadelphia | 30.0% ±4.2 (30.5) | 25.5% ±3.1 (23.4) | 20.5% ±2.6 (22.6) |
| Best minus worst | 8 points (11) | 7 points (10) | 4 points (6) |

Bold: the win-rate interval excludes the fair share. Margins (final ties minus the table average) clear of zero: Montreal–Quebec City +0.9 ±0.6 at 3 players; Boston–Portland ME +0.8 ±0.5 at 4 (so "favored") and +0.5 ±0.4 at 5; Norfolk–Raleigh −0.7 to −0.8 at 3 and 4 and −0.4 at 5; Charleston–Savannah −0.5 ±0.4 at 5. Before any bonuses the spread was 28 points at 3 players and 14 at 5. Final ties average 35–40 a seat.

Turn position shows nothing at any player count (3 players 33.2 / 35.6 / 31.2%; 4 players 23.4 / 27.5 / 25.0 / 24.1%; 5 players 20.1 / 19.5 / 21.5 / 19.4 / 19.5%), which settles the 5-player first-seat edge an earlier run showed.

### Open items

1. **Boston–Portland ME at 4 players** is still the one pair clearly ahead (+4 points, margin +0.8). The −$2,000 penalty moved it only about 2 points; try −$3,000 to −$4,000.
2. **At 3 players** −$3,000 brought Boston–Portland ME to about fair on margin (+0.5 ±0.6) while still 4 points high on win rate; Montreal–Quebec City rose to lean ahead (+0.9 ±0.6 margin), so its $4,000 may now be a little generous. Neither is clear of noise; recheck after the 4-player change, ideally on another `--seed`.
3. **Charleston–Savannah** is now the lowest pair at every player count, though nowhere clear of fair on win rate. At 5 players $3,000 lifted it less than a point (17.1 → 17.7%); its margin still leans behind.
4. **Human playtests** are the real check: the turn log ([TURN_LOG.md](TURN_LOG.md)) records each player's cities.

## What we've learned

- **The pair matters about as much as strategy.** Without bonuses, Boston–Portland ME won about twice as often as Montreal–Quebec City (48% vs 21% at 3 players). Builder and Express bots agreed on the ranking.
- **Geography, not the starting contract's size.** Starting contracts needing one segment do a little better than two (38% vs 31% at 3 players), and a round's delay costs only about half a tie. What matters more is where the first track goes: contracts into the middle of the map win (to Atlanta or Tallahassee, over 50%) even when expensive; contracts to the edges lose (Montreal–Quebec City to Sudbury, 12%; Charleston–Savannah to New Orleans, 18%). Tie values don't track this. Biasing weak pairs' starting contracts inland is an untried alternative to cash.
- **Cash bonuses work but move everyone.** A bonus lifts its pair and the others pay for it; New York–Philadelphia, mid-table without help, dropped hardest when others got bonuses. Each change needs a rerun at every player count it touches.
- **Roughly what cash buys at 3 players:** $5,000 lifted Montreal–Quebec City about 13 points and Charleston–Savannah about 7.
- **Penalties work like bonuses in reverse, but weakly for a strong pair:** −$3,000 cut Boston–Portland ME about 4 points at 3 players and −$2,000 about 2 points at 4, with the freed share going mostly to Montreal–Quebec City and Norfolk–Raleigh at 3 players and New York–Philadelphia at 4.
- **Neighbors matter:** a pair's chances depend on which pairs sit next to it (at 5 players, Norfolk–Raleigh did much worse beside Philadelphia–Washington than beside New York–Philadelphia).
- **Breadth and depth didn't drive pair balance:** every pair earned about the same from them, and removing them moved pair win rates by 2 points or less.

## How to run it

```bash
npm run bots:tournament -- --experiment starting-pairs --players 3 --strategy builder --seeds 16 --seed 3 --name current-3p
```

The setup used for the latest runs, at about 960 games each: 3 players with all turn orders and `--seeds 16`; 4 and 5 players with `--orders rotations` and `--seeds 48` and `--seeds 192`. A 960-game run takes about 25 minutes on one process at 3 players and an hour at 5. Split it with `--shard k/n` (one process each) and then `--merge n`; the merge uses the options the shards ran with. `--bonus 5000 --bonus-cities Montreal,Charleston` adds an experimental bonus on top of the game's. The report (`src/bots/tournament/results/<name>.md`) lists the game's bonuses and penalties for that player count; the CSV keeps every seat (starting pair, turn position, starting contract and the round it was delivered, and more).

**Design.**

- Pairs are assigned, not chosen; every seat plays one strategy (Builder, the strongest; Express as a check).
- Every legal set of pairs is played in every turn order, or every rotation, so each pair sits in each position equally often.
- All turn orders of a set share one seed, so differences come from seating rather than luck.
- Games end as the rulebook says: the round in which a seat reaches 40 is played out.

**Reading a report.**

- Win rate counts a shared win as a share. Margin is a seat's final ties minus its table's average; it detects smaller edges than win rate.
- Intervals are clustered by seed (games on one seed aren't independent) and use Student's t, so more seeds tighten them; more turn orders don't.
- "Favored" or "handicapped" means win rate and margin are both clear of fair; "leans" means only one is.
- A gap of about 5 win-rate points at 3 players is worth acting on; smaller is within what other randomness already gives players.

**Caveats.**

- These are bots sharing one route and contract heuristic.
- The market generator anchors new contracts on the worst-served seat, which already compensates a poorly placed pair somewhat. That's part of the game, so it stays on.

## Reports

In `src/bots/tournament/results/`. Each run used the code of its time.

| Reports | What |
|---|---|
| `current-3p`, `current-4p`, `current-5p` | Current bonuses and penalties, no breadth and depth |
| `rebalanced-3p`, `rebalanced-4p` | Current bonuses at 3 and 4 players without Boston–Portland ME's penalty, with breadth and depth |
| `tuned-3p`, `tuned-4p`, `tuned-5p` | Older bonuses, with breadth and depth; `tuned-5p` matches the current 5-player amounts except Charleston–Savannah at $2,000 |
| `five-pairs-*` | Five pairs, no bonuses, and an experimental $5,000 for Montreal–Quebec City and Charleston–Savannah |
| `starting-pairs-*` | The first run: six pairs, no bonuses, Builder and Express |
| `breadth-depth`, `mixed-*` | Mixed-strategy tournament at 3–5 players, rescored without breadth and depth |
