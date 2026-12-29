# Starting pairs experiment

**Question:** with equal players, does the Starting Segment a player takes change their chance of winning? The experiment measures that with bots, and is the check for any change to the starting pairs, their starting cash, or starting contracts.

## Where things stand

The game has five starting pairs (Philadelphia–Washington was removed in December 2026) and starting cash by pair and player count (`STARTING_CASH_BY_PAIR` in `src/rules/rulesData.ts`, the rulebook's Setup table; a pair or player count not listed there starts with $10,000):

| Starting Segment | 3 players | 4 players | 5 players |
|---|---|---|---|
| Montreal – Quebec City | $13,000 | $14,000 | $16,000 |
| Boston – Portland ME | $7,000 | $8,000 | $9,000 |
| New York – Philadelphia | $13,000 | $15,000 | $15,000 |
| Norfolk – Raleigh | $9,000 | $9,000 | $9,000 |
| Charleston – Savannah | $13,000 | $13,000 | $13,000 |

**The final amounts haven't been run in a tournament.** Montreal–Quebec City went from $15,000 to $16,000 at 5 players after the runs below, because it was low on both seeds. The 5-player win rates here are from when it had $15,000; the 3- and 4-player amounts are the ones that were run.

**Latest runs.** The amounts above except that one, with the current bots and rules, Builder, 960 games per run (`newbots2-*`):

| Pair | 3 players, seeds 3 / 11 | average | 4 players, seeds 3 / 11 | average | 5 players, seeds 3 / 11 | average |
|---|---|---|---|---|---|---|
| Boston–Portland ME | 34.9% / 33.2% | 34.0% | 23.8% / 23.2% | 23.5% | 18.7% / 20.2% | 19.4% |
| Montreal–Quebec City | 32.8% / 33.7% | 33.3% | 25.3% / 24.7% | 25.0% | 17.1% / 17.3% | **17.2%** |
| Norfolk–Raleigh | 33.4% / 36.0% | 34.7% | 27.6% / 26.0% | 26.8% | 22.8% / 23.0% | **22.9%** |
| Charleston–Savannah | 33.2% / 33.8% | 33.5% | 24.7% / 27.0% | 25.9% | 21.8% / 23.8% | **22.8%** |
| New York–Philadelphia | 32.3% / 30.0% | 31.2% | 23.6% / 24.1% | 23.8% | 19.7% / 15.8% | **17.7%** |
| Best minus worst | | 4 points | | 3 points | | 6 points |

At 3 and 4 players every pair is within the noise of fair. At 5, Montreal–Quebec City is low and Norfolk–Raleigh high on both seeds. New York–Philadelphia is low and Charleston–Savannah high on average, mostly from seed 11.

**One step earlier, the first runs with the newer bots.** New York–Philadelphia had $11,000, $13,000 and $14,000, and Charleston–Savannah $13,000, $14,000 and $14,000. 960 games per run (`newbots-*`), after main's bot changes (idle cash, one loan for several purchases, last round) and the rule against owning two of the same engine:

| Pair | 3 players, seeds 3 / 11 | average | 4 players, seeds 3 / 11 | average | 5 players, seed 3 |
|---|---|---|---|---|---|
| Boston–Portland ME | 35.2% / 35.8% | 35.5% | 25.3% / 21.4% | 23.3% | 18.9% |
| Montreal–Quebec City | 34.5% / 33.3% | 33.9% | 23.8% / 26.4% | 25.1% | 18.4% |
| Norfolk–Raleigh | 34.5% / 34.3% | 34.4% | 28.1% / 27.9% | **28.0%** | 22.5% |
| Charleston–Savannah | 33.0% / 35.3% | 34.2% | 28.6% / 29.0% | **28.8%** | **23.4%** |
| New York–Philadelphia | 29.3% / 28.0% | **28.7%** | 19.3% / 20.3% | **19.8%** | **16.8%** |
| Best minus worst | | 7 points | | 9 points | 7 points |

New York–Philadelphia was weak at every player count, on every run. At 4 and 5 players Charleston–Savannah was strong, and Norfolk–Raleigh somewhat. At 4 players the cash was the same as in the runs below, so the bot and engine changes moved those rates, not cash.

**Retuned (2026-12-28) for the starting contract floor, with the older bots.** Starting contracts now pay at least their cheapest track cost, which helps Norfolk–Raleigh most: 7 of its 12 possible contracts, about 78% of its draws, used to lose money. With the old cash the pairs were 14, 7 and 14 points apart at 3, 4 and 5 players (`track-floor-*`, seed 3), so starting cash changed, in three steps, to the amounts in the runs just above, except that Norfolk–Raleigh had $8,000 at 3 players (raised to $9,000 later, so it can pay for any of its starting contracts' track). Win rates with those amounts, Builder, 960 games per run (3 and 4 players: `retuned-*`, then `retuned2-*`; 5 players: `retuned3-*`); an average of two seeds has about ±3 points of noise at 3 players, ±2 at 4 and 5:

| Pair | 3 players, seeds 3 / 11 | average | 4 players, seeds 3 / 11 | average | 5 players, seeds 3 / 11 | average |
|---|---|---|---|---|---|---|
| Boston–Portland ME | 30.8% / 36.0% | 33.4% | 23.9% / 23.8% | 23.9% | 22.5% / 19.3% | 20.9% |
| Montreal–Quebec City | 32.5% / 28.4% | 30.5% | 24.0% / 27.5% | 25.8% | 18.9% / 16.5% | 17.7% |
| Norfolk–Raleigh | 32.8% / 31.8% | 32.3% | 26.2% / 24.3% | 25.3% | 18.6% / 22.2% | 20.4% |
| Charleston–Savannah | 38.1% / 34.5% | 36.3% | 26.8% / 25.5% | 26.2% | 20.2% / 22.3% | 21.3% |
| New York–Philadelphia | 32.5% / 35.9% | 34.2% | 24.1% / 23.8% | 24.0% | 19.7% / 19.7% | 19.7% |
| Best minus worst | | 6 points | | 2 points | | 4 points |

4 players is balanced. At 3 players the seeds disagree about which pairs are off, so there's no clear case for another change; Charleston–Savannah (high) and Montreal–Quebec City (low) are the ones to watch. At 5 players, $1,000 more lifted New York–Philadelphia from 17.0% to 19.7% averaged (`retuned2-5p-*` to `retuned3-5p-*`). Montreal–Quebec City is a little low there: at $15,000 it averaged 18.2%, then 17.7%, on the same two seeds, with margins of only −0.1 to −0.3.

The bots (stall fixes, end-of-game push, first engine) and parallel track costs also changed after the older runs below, so the difference from those isn't the floor's effect alone.

Before the floor, with the old cash (3, 4 and 5 players: Montreal–Quebec City $14,000 at each; Boston–Portland ME $5,000, $7,000, $8,000; New York–Philadelphia $10,000, $13,000, $13,000; Norfolk–Raleigh $10,000, $10,000, $13,000; Charleston–Savannah $15,000, $14,000, $15,000): win rates with no breadth and depth bonuses. All Builder, assigned pairs, 960 games per run, ±95% clustered by seed. Fair is 33.3%, 25% and 20%. 3 and 5 players have two runs each on different seeds (reports `current-3p.md` and `current-5p.md` on seed 3, `seed11-3p.md` and `seed11-5p.md` on seed 11); 4 players one (`current-4p.md`, seed 3).

| Pair | 3 players, seed 3 | 3 players, seed 11 | 4 players | 5 players, seed 3 | 5 players, seed 11 |
|---|---|---|---|---|---|
| Boston–Portland ME | 30.8% ±3.6 | 34.5% ±4.1 | 25.2% ±3.0 | 18.9% ±2.5 | **16.7%** ±2.2 |
| Montreal–Quebec City | 34.9% ±4.0 | 32.8% ±4.3 | 23.8% ±3.0 | 17.7% ±2.4 | 18.9% ±2.4 |
| Norfolk–Raleigh | 33.2% ±4.1 | 33.3% ±4.2 | 25.7% ±3.0 | 21.5% ±2.6 | **22.9%** ±2.5 |
| Charleston–Savannah | 34.5% ±4.0 | 33.9% ±4.3 | 24.2% ±2.8 | 22.2% ±2.6 | 22.3% ±2.6 |
| New York–Philadelphia | 33.3% ±4.1 | 32.2% ±3.9 | 26.1% ±3.2 | 19.8% ±2.6 | 19.3% ±2.5 |
| Best minus worst | 4 points | 2 points | 2 points | 5 points | 6 points |

Bold: the win-rate interval excludes the fair share. Margins (final ties minus the table average) that lean: at 3 players, Boston–Portland ME −1.0 ±0.6 on seed 3 (0.0 on seed 11) and Montreal–Quebec City +0.7 ±0.6 on seed 3 (+0.6 on seed 11); Norfolk–Raleigh −0.7 ±0.5 at 4 players; at 5 players, Boston–Portland ME −1.1 ±0.5 on seed 11 (so "handicapped" there; −0.3 on seed 3) and Charleston–Savannah +0.4 ±0.4 on both seeds. Before any starting cash changes the spread was 28 points at 3 players and 14 at 5. Final ties average 35–40 a seat.

Turn position shows nothing consistent at any player count (a 5-player fourth-seat dip in one round of runs, about 17% on both seeds, was back to 19.3% and 20.7% in the next).

### Open items

1. **Run the final 5-player amounts** on seeds 3 and 11: Montreal–Quebec City at $16,000 is untested. Watch New York–Philadelphia (17.7% averaged) too. Norfolk–Raleigh is high, but less than $9,000 wouldn't pay for its track to Cincinnati.
2. **3 and 4 players** look balanced; leave them until the bots or rules change.
3. **Human playtests** are the real check: the turn log ([TURN_LOG.md](TURN_LOG.md)) records each player's cities.

## What we've learned

- **The pair matters about as much as strategy.** Without bonuses, Boston–Portland ME won about twice as often as Montreal–Quebec City (48% vs 21% at 3 players). Builder and Express bots agreed on the ranking.
- **Geography, not the starting contract's size.** Starting contracts needing one segment do a little better than two (38% vs 31% at 3 players), and a round's delay costs only about half a tie. What matters more is where the first track goes: contracts into the middle of the map win (to Atlanta or Tallahassee, over 50%) even when expensive; contracts to the edges lose (Montreal–Quebec City to Sudbury, 12%; Charleston–Savannah to New Orleans, 18%). Tie values don't track this. Biasing weak pairs' starting contracts inland is an untried alternative to cash.
- **Cash bonuses work but move everyone.** A bonus lifts its pair and the others pay for it; New York–Philadelphia, mid-table without help, dropped hardest when others got bonuses. Each change needs a rerun at every player count it touches.
- **Roughly what cash buys at 3 players:** $5,000 lifted Montreal–Quebec City about 13 points and Charleston–Savannah about 7.
- **Less starting cash works like more in reverse:** at 4 players $8,000 cut Boston–Portland ME about 2 points and $7,000 about 6 (31.2% → 25.2%). At 3 players $7,000 cut it about 4 points (41.7% → about 38%) and $5,000 about 9 (to about 32.7% over two seeds). At 5 players $8,000 cut it about 2 points (23.4% → 21.6% averaged over two seeds).
- **At 5 players $1,000 moves a pair about 2–3 points:** $2,000 more lifted Charleston–Savannah about 4 points (17.4% → 21.5% averaged over two seeds), and $2,000 less cut New York–Philadelphia about 6 (23.5% → 17.8%).
- **Share taken from one pair goes mostly to its neighbor:** at 5 players, where every pair is in every game, cutting Boston–Portland ME lifted New York–Philadelphia about 4 points and left the pairs farther away no better off; giving New York–Philadelphia $1,000 back cut Boston–Portland ME about 3.
- **One seed can mislead by about 5 points at 3 players:** Montreal–Quebec City scored 35.7% on one seed and 29.9% on another with the same rules. Check a surprising result on a second `--seed` before acting.
- **Neighbors matter:** a pair's chances depend on which pairs sit next to it (at 5 players, Norfolk–Raleigh did much worse beside Philadelphia–Washington than beside New York–Philadelphia).
- **Breadth and depth didn't drive pair balance:** every pair earned about the same from them, and removing them moved pair win rates by 2 points or less.

## How to run it

```bash
npm run bots:tournament -- --experiment starting-pairs --players 3 --strategy builder --seeds 16 --seed 3 --name current-3p
```

The setup used for the latest runs, at about 960 games each: 3 players with all turn orders and `--seeds 16`; 4 and 5 players with `--orders rotations` and `--seeds 48` and `--seeds 192`. A 960-game run takes about 25 minutes on one process at 3 players and an hour at 5. Split it with `--shard k/n` (one process each) and then `--merge n`; the merge uses the options the shards ran with. `--bonus 5000 --bonus-cities Montreal,Charleston` adds an experimental bonus on top of the game's. The report (`src/bots/tournament/results/<name>.md`) lists the game's starting cash by pair for that player count (reports from before 2026-12-09 list bonuses and penalties against $10,000 instead); the CSV keeps every seat (starting pair, turn position, starting contract and the round it was delivered, and more).

**Design.**

- Pairs are assigned, not chosen; every seat plays one strategy (Builder, the strongest; Express as a check).
- Every legal set of pairs is played in every turn order, or every rotation, so each pair sits in each position equally often.
- All turn orders of a set share one seed, so differences come from seating rather than luck.
- Games end as the rulebook says: the round in which a seat reaches 40 is played out.

**Reading a report.**

- Win rate counts a shared win as a share. Margin is a seat's final ties minus its table's average; it detects smaller edges than win rate.
- Intervals are clustered by seed (games on one seed aren't independent) and use Student's t, so more seeds tighten them; more turn orders don't.
- "Favored" or "handicapped" means win rate and margin are both clear of fair; "leans" means only one is.
- A gap of about 5 win-rate points at 3 players is worth acting on if a second seed agrees; smaller is within what other randomness already gives players.

**Caveats.**

- These are bots sharing one route and contract heuristic.
- The market generator anchors new contracts on the worst-served seat, which already compensates a poorly placed pair somewhat. That's part of the game, so it stays on.

## Reports

In `src/bots/tournament/results/`. Each run used the code of its time.

| Reports | What |
|---|---|
| `newbots2-*` (the seed is in the name) | Current starting cash, bots and rules, except Montreal–Quebec City at $15,000 with 5 players |
| `newbots-*` | One step earlier: New York–Philadelphia $11,000, $13,000 and $14,000, Charleston–Savannah $13,000, $14,000 and $14,000 |
| `retuned-3p`, `retuned-4p` (seed 3), `retuned2-3p-seed11`, `retuned2-4p-seed11`, `retuned3-5p-seed3`, `retuned3-5p-seed11` | The `newbots` cash (Norfolk–Raleigh $8,000 at 3 players) with the older bots, with starting contracts paying at least their track cost |
| `retuned2-5p-seed3`, `retuned2-5p-seed11` | One step earlier at 5 players: New York–Philadelphia $13,000 |
| `retuned-5p` | Two steps earlier at 5 players: New York–Philadelphia $13,000, Boston–Portland ME $8,000, Norfolk–Raleigh $10,000, Charleston–Savannah $15,000 |
| `track-floor-3p`, `track-floor-4p`, `track-floor-5p` | The cash before that, with the same floor |
| `current-3p`, `current-4p`, `current-5p` | The `track-floor` cash before the floor, no breadth and depth |
| `seed11-3p`, `seed11-5p` | The `track-floor` cash before the floor, at 3 and 5 players on seed 11, the second seed for `current-3p` and `current-5p` |
| `rebalanced-3p`, `rebalanced-4p` | Current starting cash at 3 and 4 players except Boston–Portland ME at $10,000, with breadth and depth |
| `tuned-3p`, `tuned-4p`, `tuned-5p` | Older starting cash, with breadth and depth; `tuned-5p` matches the current 5-player amounts except Boston–Portland ME at $10,000 and Charleston–Savannah at $12,000 |
| `five-pairs-*` | Five pairs, no bonuses, and an experimental $5,000 for Montreal–Quebec City and Charleston–Savannah |
| `starting-pairs-*` | The first run: six pairs, no bonuses, Builder and Express |
| `breadth-depth`, `mixed-*` | Mixed-strategy tournament at 3–5 players, rescored without breadth and depth |
