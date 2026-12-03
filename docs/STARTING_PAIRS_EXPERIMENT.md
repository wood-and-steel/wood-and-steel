# Experiment: are some starting city pairs more likely to win?

**Question:** With equal players, does the Starting Segment a player takes change their chance of winning? If so, which pairs are strong or weak, and by how much?

**Status:** design, not run. The harness changes below come first.

---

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
