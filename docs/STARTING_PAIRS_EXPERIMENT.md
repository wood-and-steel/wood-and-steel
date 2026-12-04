# Experiment: are some starting city pairs more likely to win?

**Question:** With equal players, does the Starting Segment a player takes change their chance of winning? If so, which pairs are strong or weak, and by how much?

**Status:** run in December 2026; results below. Reports: `src/bots/tournament/results/starting-pairs-*.md`.

---

## Results

**Yes: the starting pair matters, about as much as strategy does.** Boston–Portland ME is strong and Montreal–Quebec City weak in every run, with Builder and with Express, at 3 and at 5 players. The other pairs lean the same way in every run but are less certain. Turn position doesn't matter.

Win rate by pair. Fair is 33% at 3 players and 20% at 5. Intervals are 95%, clustered by seed.

| Pair | 3 players, Builder | 5 players, Builder | 3 players, Express | Reads |
|---|---|---|---|---|
| Boston–Portland ME | **40.0%** (35–45) | **29.8%** (25–35) | **49.3%** (43–56) | strong everywhere |
| Philadelphia–Washington | 40.1% (32–48) | 23.5% (18–29) | 39.6% (29–51) | leans strong everywhere |
| Norfolk–Raleigh | **40.4%** (35–46) | 24.0% (18–30) | 30.8% (24–37) | strong only at 3 players with Builder |
| New York–Philadelphia | 32.3% (26–39) | **13.8%** (8–19) | 34.7% (28–42) | fair at 3, weak at 5 |
| Charleston–Savannah | 28.0% (22–34) | **15.6%** (13–18) | **27.3%** (22–33) | weak at 5 and with Express at 3, leans weak with Builder at 3 |
| Montreal–Quebec City | **21.1%** (17–25) | **11.9%** (7–17) | **20.8%** (15–26) | weak everywhere |

Bold: the interval excludes the fair share.

- **The spread is large.** Boston–Portland ME wins about twice as often as Montreal–Quebec City at 3 players and 2.5 times as often at 5; head to head it finishes ahead of Montreal–Quebec City in 64–74% of games. For comparison, the best and worst strategies in the 4-player mixed tournament are 44% and 11%.
- **The starting contract doesn't explain it.** It runs the other way: Montreal–Quebec City gets the richest starting contracts (1.6 ties on average) and Boston–Portland ME the poorest (1.1). The weak pairs end with fewer routes and fewer market deliveries, which points at geography: what's within reach in the first rounds.
- **Neighbors matter at 5 players.** Norfolk–Raleigh wins 27–34% of games on seeds where New York–Philadelphia is the Philadelphia pair at the table, and 13–24% where its neighbor Philadelphia–Washington is. So at 5 players, which Philadelphia pair is taken changes Norfolk–Raleigh's chances too.
- **Turn position:** no effect at 3 players (35%, 33%, 32% with Builder; 31%, 35%, 35% with Express). At 5 players, position 3 wins 26% and positions 1–2 about 16%, but with clustered intervals none of the five win rates differs from fair. The 5-player run has only 8 distinct seeds, so its turn-position cut is the noisiest number here.
- **The game-end fix barely moved the 4-player baseline** (`summary.md`): win rates by strategy changed by 1–2 points.

### Caveats

- These are bots. Builder and Express agree on the ranking, but both use the same heuristic for routes and contracts. Human playtests choosing their own pairs are the check; the turn log ([TURN_LOG.md](TURN_LOG.md)) records each player's cities.
- In play, the first players choose; the bots' own choice (`chooseStart`) scores pairs by commodities nearby, which doesn't track these results (it isn't used here).
- Replay is exact. The first runs weren't quite: when two seats drew the same starting contract, both contracts usually got the same id (ids were commodity, city, and the millisecond), and that seat's deliveries went to the other seat's contract, so it made none all game. Whether the two were made in the same millisecond depended on timing, so reruns differed in a game or a few per 384. The results above are from reruns with unique ids (BOT_AGENT_GUIDE.md, Replay); win rates moved by at most a point, and Charleston–Savannah's lean at 3 players with Express became a clear weakness.
- Intervals are clustered by seed. The 5-player run's 8 seeds make its intervals the least certain; more seeds (not more turn orders) would tighten them.

### Possible responses

Not decided; for Jeff.

1. Change the weak pairs' surroundings on the map, or swap Montreal–Quebec City and Charleston–Savannah for other segments.
2. Compensate in setup: extra starting cash or a better starting contract for the weak pairs, then rerun this experiment to check.
Changing the order players choose in won't help: turn position gives no edge to compensate with, so while the pairs are unequal, whoever chooses first simply gets the best one.

## Why the existing tournament can't answer it

- **Bots choose their own pair.** `chooseStart` (`src/bots/heuristic/policy.ts`) takes the pair with the most commodities nearby, within a random band, from the pairs still free. The first players in turn order get the pairs the heuristic likes, so a pair's win rate would mix the pair's value with turn position and with being the bot's favorite.
- **Philadelphia is in two pairs.** New York–Philadelphia and Philadelphia–Washington can't both be taken (`availableStartingPairs`). Whoever takes one blocks the other.
- **The harness ends the game early.** `playGame` stops the moment a seat reaches 40 ties from contracts. The rulebook (End of the Game) says the players who haven't played that round take their turn first. Stopping early favors early seats, and it's the same bias as turn position, so it has to be fixed before a turn-order-balanced design means anything. Fixing it will also move the committed `summary.md` numbers a little, so rerun that afterwards as the new baseline.

## Design

### Assign pairs; don't let bots choose

Each seat is given its pair. Turn order is set by the experiment, not shuffled. Every seat plays Builder.

All-Builder is a good choice: it takes strategy out of the comparison, and Builder is the strongest strategy in the current tournament (43% in 4-player mixed games, against a fair 25%), so it's the closest thing to a capable player. The risk is that a pair could suit Builder's style (growing outward a segment at a time, low debt) and not a human's. A smaller robustness run with Express covers that (below).

### Player counts

The Philadelphia overlap decides which tables are possible:

| Players | Possible sets of pairs | Pair × turn order cells |
|---|---|---|
| 3 | 16 of the 20 combinations (the 4 with both Philadelphia pairs are out) | 16 × 3! = 96 |
| 4 | 9 of 15 | 9 × 4! = 216 |
| 5 | **2 of 6**: the four non-Philadelphia pairs are always in, plus one Philadelphia pair | 2 × 5! = 240 |

So 3 and 5 players are the right pair of runs, as you suggested: 3 players mixes the pairs the most, and 5 players is the crowded east coast. In a 5-player game, the only choice is which Philadelphia pair is left out, so the two Philadelphia pairs are compared across games rather than head to head. That's still a fair comparison, since the other four pairs are the same in both.

I'd add 4 players later only if 3 and 5 disagree.

### Balance turn order and share the dice

- Play **every cell**: each set of pairs in each turn order. Every pair then sits in every turn position equally often, so turn position can't masquerade as a pair effect, and the same data measures turn position on its own.
- **Common random numbers:** within one set of pairs, play all turn orders on the same game seed (same independent railroads, same first draws of offers and market contracts). Differences between those games come from who sits where, not from luck of the draw. This cuts the noise a lot for free.
- Keep the random starting contract. It depends on the pair, so it's part of what a pair is worth.

### Size

From timing on this container: about 1.5 s for a 3-player game and 4 s for a 5-player game, one process.

| Run | Games | Seats per pair | 95% interval on a win rate | Time (one process) |
|---|---|---|---|---|
| 3 players: 96 cells × 8 seeds | 768 | 432 (non-Philadelphia), 288 (Philadelphia) | ±4.4 / ±5.4 points around 33% | ~20 min |
| 5 players: 240 cells × 4 seeds | 960 | 960 (non-Philadelphia), 480 (Philadelphia) | ±2.5 / ±3.6 points around 20% | ~65 min |
| Robustness: 3 players, all Express, 96 cells × 4 seeds | 384 | 216 / 144 | ±6 / ±8 points | ~10 min |

The 3-player Philadelphia intervals are the widest; doubling to 16 seeds brings them to about ±4 if the first run shows something worth pinning down. The runs shard well across processes (`--shard k/n`).

### What to measure

Per seat, add to `SeatResult`: its **starting pair**, its **turn position**, and the **starting contract's ties**.

Reports, one per player count:

1. **By pair:** seats, win rate ±95%, ties, **margin** (seat's final ties minus the table average), ties per round, round to 20 ties, starting contract ties, market deliveries.
2. **By turn position:** the same columns. A by-product, and worth knowing for its own sake.
3. **Pair × turn position:** win rate, to see whether a pair's edge depends on going early.
4. **Paired comparison:** for two pairs in the same game, how often A finishes ahead of B. The common seeds make this the sharpest test between two specific pairs.

Win rate is the headline. Margin is the primary statistic, because it uses every seat's result rather than win/lose and so detects a smaller edge with the same games.

### Reading the result

- A pair is **favored** or **handicapped** if its win-rate interval excludes the fair share (33% at 3 players, 20% at 5) **and** its margin points the same way, at both player counts.
- A gap of 5 win-rate points or more at 3 players (a 15% relative edge) is worth a rules or map response; less than that is within what other randomness (contract offers) already gives players.
- If Builder and Express disagree on a pair, report it as a bot-style effect, not a map effect.
- The market generator anchors new market contracts on the worst-served seat ([Contract generation](Contract%20generation.md)), which already compensates a poorly placed pair somewhat. That's part of the real game, so leave it on; any imbalance found is what remains after it.

## Harness changes

All in `src/bots/tournament/`; nothing in the bots' play changes.

1. **End of game** (`playGame.ts`): when a seat reaches 40, keep playing until the round ends (stop on `ctx.phase === 'game-end'`, or when play returns to the first seat), as the rulebook says. Rerun `summary.md` as the new baseline.
2. **Fixed seating** (`playGame.ts`): optional `order` (turn order) and `startingPairs` (pair per seat). With `startingPairs`, a policy wrapper swaps the bot's `chooseStartingCities` for the assigned pair, so it still goes through the real move and the real starting contract. Record `startingPair`, `turnPosition` and starting contract ties per seat.
3. **Experiment runner** (`startingPairs.ts`): enumerates the legal sets of pairs from `STARTING_CITY_PAIRS` and `availableStartingPairs`'s rule (no shared city), every turn order of each, and the seeds; `--shard k/n` to split it.
4. **CLI and report:** `npm run bots:tournament -- --experiment starting-pairs --players 3 --strategy builder --seeds 8`, writing `results/starting-pairs-3p.md` and `.csv`. The CSV keeps every seat, for any further cuts.
5. A test that a small run assigns every pair as given and that every pair lands in every turn position equally often.
