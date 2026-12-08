# Starting pairs experiment

**Question:** with equal players, does the Starting Segment a player takes change their chance of winning? The experiment measures that with bots, and is the check for any change to the starting pairs, their starting cash bonuses, or starting contracts.

## Where things stand

The game has five starting pairs (Philadelphia–Washington was removed in December 2026) and starting cash bonuses by player count (`STARTING_CASH_BONUSES` in `src/rules/rulesData.ts`, the rulebook's Setup table):

| Starting Segment | 3 players | 4 players | 5 players |
|---|---|---|---|
| Montreal – Quebec City | $4,000 | $4,000 | $4,000 |
| Boston – Portland ME | — | — | — |
| New York – Philadelphia | — | $3,000 | $4,000 |
| Norfolk – Raleigh | — | — | $3,000 |
| Charleston – Savannah | $5,000 | $4,000 | $2,000 |

Latest win rates on current main: these bonuses, no breadth and depth bonuses (removed December 2026). All Builder, assigned pairs, 960 games per player count, ±95% clustered by seed; reports `current-3p.md`, `current-4p.md`, `current-5p.md`. Fair is 33.3%, 25% and 20%. In parentheses, the previous runs on the same seeds, which still scored breadth and depth (`rebalanced-3p`, `rebalanced-4p`, `tuned-5p`).

| Pair | 3 players | 4 players | 5 players |
|---|---|---|---|
| Boston–Portland ME | **41.7%** ±4.1 (40.8) | **31.2%** ±3.0 (29.4) | 21.7% ±2.3 (22.3) |
| Montreal–Quebec City | 32.2% ±4.1 (32.4) | **21.4%** ±2.6 (23.0) | 18.8% ±2.6 (17.2) |
| Norfolk–Raleigh | 31.4% ±4.3 (33.6) | 25.7% ±3.1 (25.1) | 19.9% ±2.6 (19.6) |
| Charleston–Savannah | 30.9% ±3.9 (29.8) | 23.4% ±2.9 (23.3) | **17.1%** ±2.5 (19.3) |
| New York–Philadelphia | 30.5% ±4.1 (30.1) | 23.4% ±3.0 (24.1) | 22.6% ±2.7 (21.6) |
| Best minus worst | 11 points | 10 points | 6 points |

Bold: the win-rate interval excludes the fair share. Before any bonuses the spread was 28 points at 3 players and 14 at 5. Final ties now average 35–40 a seat, down from about 52 with breadth and depth.

Removing breadth and depth changed little: every pair moved by 2.2 points or less, within noise. The one change that matters is Charleston–Savannah at 5 players, now clearly behind (17.1%, margin −0.8 ±0.5 ties), as the earlier rescoring predicted.

### Open items

1. **Boston–Portland ME is ahead** by about 8 points at 3 players and 6 at 4, the only pair clearly ahead. It has no bonus to remove; less starting cash for it is the remaining lever.
2. **Charleston–Savannah at 5 players** is about 3 points short. Raising its bonus from $2,000 to $3,000–4,000 is the obvious next step.
3. **Montreal–Quebec City at 4 players** is about 3.5 points short on win rate, though its margin is fair; watch it.
4. **Turn order at 5 players:** first seat 23.2% (clear of fair), last 15.9% (short on win rate); the previous run showed the same direction (22% and 17%). Both runs used the same seeds, so this isn't independent confirmation. Rerun 5 players with another `--seed` before acting. 3 and 4 players show nothing consistent.
5. **Human playtests** are the real check: the turn log ([TURN_LOG.md](TURN_LOG.md)) records each player's cities.

## What we've learned

- **The pair matters about as much as strategy.** Without bonuses, Boston–Portland ME won about twice as often as Montreal–Quebec City (48% vs 21% at 3 players). Builder and Express bots agreed on the ranking.
- **Geography, not the starting contract's size.** Starting contracts needing one segment do a little better than two (38% vs 31% at 3 players), and a round's delay costs only about half a tie. What matters more is where the first track goes: contracts into the middle of the map win (to Atlanta or Tallahassee, over 50%) even when expensive; contracts to the edges lose (Montreal–Quebec City to Sudbury, 12%; Charleston–Savannah to New Orleans, 18%). Tie values don't track this. Biasing weak pairs' starting contracts inland is an untried alternative to cash.
- **Cash bonuses work but move everyone.** A bonus lifts its pair and the others pay for it; New York–Philadelphia, mid-table without help, dropped hardest when others got bonuses. Each change needs a rerun at every player count it touches.
- **Roughly what cash buys at 3 players:** $5,000 lifted Montreal–Quebec City about 13 points and Charleston–Savannah about 7.
- **Neighbors matter:** a pair's chances depend on which pairs sit next to it (at 5 players, Norfolk–Raleigh did much worse beside Philadelphia–Washington than beside New York–Philadelphia).
- **Breadth and depth didn't drive pair balance:** every pair earned about the same from them, and removing them moved pair win rates by 2 points or less.

## How to run it

```bash
npm run bots:tournament -- --experiment starting-pairs --players 3 --strategy builder --seeds 16 --seed 3 --name current-3p
```

The setup used for the latest runs, at about 960 games each: 3 players with all turn orders and `--seeds 16`; 4 and 5 players with `--orders rotations` and `--seeds 48` and `--seeds 192`. A 960-game run takes about 25 minutes on one process at 3 players and an hour at 5. Split it with `--shard k/n` (one process each) and then `--merge n`; the merge uses the options the shards ran with. `--bonus 5000 --bonus-cities Montreal,Charleston` adds an experimental bonus on top of the game's. The report (`src/bots/tournament/results/<name>.md`) lists the game's bonuses for that player count; the CSV keeps every seat (starting pair, turn position, starting contract and the round it was delivered, and more).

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
| `current-3p`, `current-4p`, `current-5p` | Current main: current bonuses, no breadth and depth |
| `rebalanced-3p`, `rebalanced-4p` | Current bonuses at 3 and 4 players, with breadth and depth |
| `tuned-3p`, `tuned-4p`, `tuned-5p` | The previous bonuses, with breadth and depth; `tuned-5p`'s bonuses match the current ones |
| `five-pairs-*` | Five pairs, no bonuses, and an experimental $5,000 for Montreal–Quebec City and Charleston–Savannah |
| `starting-pairs-*` | The first run: six pairs, no bonuses, Builder and Express |
| `breadth-depth`, `mixed-*` | Mixed-strategy tournament at 3–5 players, rescored without breadth and depth |
