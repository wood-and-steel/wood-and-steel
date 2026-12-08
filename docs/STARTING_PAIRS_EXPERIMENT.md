# Starting pairs experiment

**Question:** with equal players, does the Starting Segment a player takes change their chance of winning? The experiment measures that with bots, and is the check for any change to the starting pairs, their starting cash bonuses and penalties, or starting contracts.

## Where things stand

The game has five starting pairs (Philadelphia–Washington was removed in December 2026) and starting cash bonuses and penalties by player count (`STARTING_CASH_BONUSES` in `src/rules/rulesData.ts`, the rulebook's Setup table; a negative amount is a penalty taken from starting cash):

| Starting Segment | 3 players | 4 players | 5 players |
|---|---|---|---|
| Montreal – Quebec City | $4,000 | $4,000 | $4,000 |
| Boston – Portland ME | −$5,000 | −$3,000 | — |
| New York – Philadelphia | — | $3,000 | $4,000 |
| Norfolk – Raleigh | — | — | $3,000 |
| Charleston – Savannah | $5,000 | $4,000 | $3,000 |

Latest win rates with these amounts, no breadth and depth bonuses. All Builder, assigned pairs, 960 games per run, ±95% clustered by seed. Fair is 33.3%, 25% and 20%. 3 and 5 players have two runs each on different seeds (reports `current-3p.md` and `current-5p.md` on seed 3, `seed11-3p.md` and `seed11-5p.md` on seed 11); 4 players one (`current-4p.md`, seed 3).

| Pair | 3 players, seed 3 | 3 players, seed 11 | 4 players | 5 players, seed 3 | 5 players, seed 11 |
|---|---|---|---|---|---|
| Boston–Portland ME | 30.8% ±3.6 | 34.5% ±4.1 | 25.2% ±3.0 | 21.6% ±2.4 | **25.1%** ±2.8 |
| Montreal–Quebec City | 34.9% ±4.0 | 32.8% ±4.3 | 23.8% ±3.0 | 19.6% ±2.3 | 17.3% ±2.3 |
| Norfolk–Raleigh | 33.2% ±4.1 | 33.3% ±4.2 | 25.7% ±3.0 | 20.6% ±2.5 | 20.6% ±2.7 |
| Charleston–Savannah | 34.5% ±4.0 | 33.9% ±4.3 | 24.2% ±2.8 | 17.7% ±2.5 | 18.0% ±2.5 |
| New York–Philadelphia | 33.3% ±4.1 | 32.2% ±3.9 | 26.1% ±3.2 | 20.5% ±2.6 | 19.0% ±2.6 |
| Best minus worst | 4 points | 2 points | 2 points | 4 points | 8 points |

Bold: the win-rate interval excludes the fair share. Margins (final ties minus the table average) that lean: Boston–Portland ME −1.0 ±0.6 at 3 players on seed 3 (0.0 on seed 11), and at 5 players +0.5 ±0.4 on seed 3 and +0.9 ±0.4 on seed 11 (so "favored"); Montreal–Quebec City +0.7 ±0.6 at 3 players on seed 3 (+0.6 on seed 11); Norfolk–Raleigh −0.7 ±0.5 at 4 players and −0.4 at 5; Charleston–Savannah at 5 players −0.5 ±0.4 on seed 3 and −1.2 ±0.5 on seed 11; New York–Philadelphia +0.5 ±0.4 at 5 players on seed 11. Before any bonuses the spread was 28 points at 3 players and 14 at 5. Final ties average 35–40 a seat.

Turn position shows nothing consistent at any player count (the first seat's 29.2% at 3 players on seed 3 was 32.8% on seed 11).

### Open items

1. **Boston–Portland ME at 5 players** is ahead on both seeds (21.6% and 25.1%, about 23% averaged; margin +0.5 and +0.9) and has no penalty there. Try −$2,000: at 4 players −$3,000 cut it about 6 points, and at 5 it needs about 3.
2. **Charleston–Savannah at 5 players** is short on both seeds (17.7% and 18.0%) and behind on margin (−0.5, −1.2). Recheck after Boston–Portland ME's 5-player penalty, which frees share for the others; if it's still short, raise its $3,000 to about $4,000.
3. **Montreal–Quebec City at 5 players** dropped to 17.3% on seed 11 (19.6% on seed 3), with a fair margin; watch it.
4. **3 and 4 players look balanced.** Every pair is within about 2.5 points of fair on every run; Boston–Portland ME at 3 players averages 32.7% over the two seeds.
5. **Montreal–Quebec City at 3 players** leans ahead on margin on both seeds (+0.7, +0.6) while its win rate is fair (34.9%, 32.8%). If it keeps showing, trim its $4,000 to about $3,000.
6. **Norfolk–Raleigh** leans behind on margin at 4 and 5 players while its win rate is fair; watch it.
7. **Human playtests** are the real check: the turn log ([TURN_LOG.md](TURN_LOG.md)) records each player's cities.

## What we've learned

- **The pair matters about as much as strategy.** Without bonuses, Boston–Portland ME won about twice as often as Montreal–Quebec City (48% vs 21% at 3 players). Builder and Express bots agreed on the ranking.
- **Geography, not the starting contract's size.** Starting contracts needing one segment do a little better than two (38% vs 31% at 3 players), and a round's delay costs only about half a tie. What matters more is where the first track goes: contracts into the middle of the map win (to Atlanta or Tallahassee, over 50%) even when expensive; contracts to the edges lose (Montreal–Quebec City to Sudbury, 12%; Charleston–Savannah to New Orleans, 18%). Tie values don't track this. Biasing weak pairs' starting contracts inland is an untried alternative to cash.
- **Cash bonuses work but move everyone.** A bonus lifts its pair and the others pay for it; New York–Philadelphia, mid-table without help, dropped hardest when others got bonuses. Each change needs a rerun at every player count it touches.
- **Roughly what cash buys at 3 players:** $5,000 lifted Montreal–Quebec City about 13 points and Charleston–Savannah about 7.
- **Penalties work like bonuses in reverse:** at 4 players −$2,000 cut Boston–Portland ME about 2 points and −$3,000 about 6 (31.2% → 25.2%). At 3 players −$3,000 cut it about 4 points (41.7% → about 38%) and −$5,000 about 9 (to about 32.7% over two seeds).
- **One seed can mislead by about 5 points at 3 players:** Montreal–Quebec City scored 35.7% on one seed and 29.9% on another with the same rules. Check a surprising result on a second `--seed` before acting.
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
- A gap of about 5 win-rate points at 3 players is worth acting on if a second seed agrees; smaller is within what other randomness already gives players.

**Caveats.**

- These are bots sharing one route and contract heuristic.
- The market generator anchors new contracts on the worst-served seat, which already compensates a poorly placed pair somewhat. That's part of the game, so it stays on.

## Reports

In `src/bots/tournament/results/`. Each run used the code of its time.

| Reports | What |
|---|---|
| `current-3p`, `current-4p`, `current-5p` | Current bonuses and penalties, no breadth and depth |
| `seed11-3p`, `seed11-5p` | Current bonuses and penalties at 3 and 5 players on seed 11, the second seed for `current-3p` and `current-5p` |
| `rebalanced-3p`, `rebalanced-4p` | Current bonuses at 3 and 4 players without Boston–Portland ME's penalty, with breadth and depth |
| `tuned-3p`, `tuned-4p`, `tuned-5p` | Older bonuses, with breadth and depth; `tuned-5p` matches the current 5-player amounts except Charleston–Savannah at $2,000 |
| `five-pairs-*` | Five pairs, no bonuses, and an experimental $5,000 for Montreal–Quebec City and Charleston–Savannah |
| `starting-pairs-*` | The first run: six pairs, no bonuses, Builder and Express |
| `breadth-depth`, `mixed-*` | Mixed-strategy tournament at 3–5 players, rescored without breadth and depth |
