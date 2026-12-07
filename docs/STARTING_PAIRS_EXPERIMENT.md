# Experiment: are some starting city pairs more likely to win?

**Question:** With equal players, does the Starting Segment a player takes change their chance of winning? If so, which pairs are strong or weak, and by how much?

**Status:** run in December 2026 with six pairs (results below, reports `src/bots/tournament/results/starting-pairs-*.md`). Philadelphia–Washington has since been removed from the game; the five-pair follow-up, with a starting cash bonus for the weakest pairs, is in [Five pairs and a cash bonus](#five-pairs-and-a-cash-bonus) (reports `five-pairs-*.md`). The latest run, with the game's tuned bonuses and starting contract pricing, is in [Tuned bonuses and starting contract pricing](#tuned-bonuses-and-starting-contract-pricing) (reports `tuned-*.md`).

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
- **The starting contract explains a little of it, mostly through where it sends you.** See [Starting contracts](#starting-contracts) below. The weak pairs end with fewer routes and fewer market deliveries, which points at geography: what's within reach in the first rounds.
- **Neighbors matter at 5 players.** Norfolk–Raleigh wins 27–34% of games on seeds where New York–Philadelphia is the Philadelphia pair at the table, and 13–24% where its neighbor Philadelphia–Washington is. So at 5 players, which Philadelphia pair is taken changes Norfolk–Raleigh's chances too.
- **Turn position:** no effect at 3 players (35%, 33%, 32% with Builder; 31%, 35%, 35% with Express). At 5 players, position 3 wins 26% and positions 1–2 about 16%, but with clustered intervals none of the five win rates differs from fair. The 5-player run has only 8 distinct seeds, so its turn-position cut is the noisiest number here.
- **The game-end fix barely moved the 4-player baseline** (`summary.md`): win rates by strategy changed by 1–2 points.

### Starting contracts

Does a starting contract that needs more track up front put a player behind for the rest of the game? From a rerun of the 3-player Builder games that also recorded each starting contract's destination and the round it was delivered. Track to build is the cheapest build from either starting city to the destination, at list prices.

| Pair | Track to build | Needs 1 segment / 2 | Round delivered | Win rate |
|---|---|---|---|---|
| Boston–Portland ME | $4.5k | 44% / 56% | 3.9 | 40% |
| Philadelphia–Washington | $6.1k | 13% / 88% | 4.2 | 40% |
| Norfolk–Raleigh | $6.6k | 23% / 77% | 3.4 | 40% |
| New York–Philadelphia | $3.1k | 81% / 19% | 2.6 | 32% |
| Charleston–Savannah | $5.1k | 38% / 62% | 3.8 | 28% |
| Montreal–Quebec City | $5.0k | 22% / 78% | 4.4 | 21% |

- **One segment beats two, a little.** Starting contracts that need one segment win 38%; two segments, 31%. Within a pair, one segment does better for 5 of the 6 pairs.
- **But it doesn't account for the gap between pairs.** Montreal–Quebec City's one-segment contracts still win only 28%, and Boston–Portland ME's two-segment ones 35%. New York–Philadelphia has the cheapest, fastest starting contracts (round 2.6) and is only fair.
- **Delivering a round later costs about half a tie** of final margin, within a pair. That's a small effect, not a turn or two of lasting delay.
- **Where the track goes matters more than what it costs.** Expensive starting contracts into the middle of the map do well: Philadelphia–Washington to Atlanta ($8k) wins 52%, Norfolk–Raleigh to Tallahassee ($8k) 53%. Ones to the edges do badly: Montreal–Quebec City to Sudbury ($6k, 31% of its contracts) wins 12%, and Charleston–Savannah to New Orleans ($7k) 18%. The first track a player builds is the start of their network, so a contract that leads toward more contracts pays off.
- **Tie values don't track any of this.** A contract's ties depend on the regions of its commodity and destination, not on the track it needs. Montreal–Quebec City's 2-tie contracts (to Sudbury, Toronto and Cleveland) win 19% against 26% for its 1-tie ones; Philadelphia–Washington's 2-tie contracts (mostly to Atlanta and Charleston) win 50% against 21%.

These cells are small (tens to a few hundred seats each) and destination is tied up with pair, so read them as directions, not measurements.

### Caveats

- These are bots. Builder and Express agree on the ranking, but both use the same heuristic for routes and contracts. Human playtests choosing their own pairs are the check; the turn log ([TURN_LOG.md](TURN_LOG.md)) records each player's cities.
- In play, the first players choose; the bots' own choice (`chooseStart`) scores pairs by commodities nearby, which doesn't track these results (it isn't used here).
- Replay is exact. The first runs weren't quite: when two seats drew the same starting contract, both contracts usually got the same id (ids were commodity, city, and the millisecond), and that seat's deliveries went to the other seat's contract, so it made none all game. Whether the two were made in the same millisecond depended on timing, so reruns differed in a game or a few per 384. The results above are from reruns with unique ids (BOT_AGENT_GUIDE.md, Replay); win rates moved by at most a point, and Charleston–Savannah's lean at 3 players with Express became a clear weakness.
- Intervals are clustered by seed. The 5-player run's 8 seeds make its intervals the least certain; more seeds (not more turn orders) would tighten them.

### Possible responses

Not decided; for Jeff.

1. Bias the weak pairs' starting contracts toward destinations that lead inland (for Montreal–Quebec City, toward Syracuse and away from Sudbury).
2. Change the weak pairs' surroundings on the map, or swap Montreal–Quebec City and Charleston–Savannah for other segments.
3. Compensate in setup: extra starting cash or a better starting contract for the weak pairs, then rerun this experiment to check.
Changing the order players choose in won't help: turn position gives no edge to compensate with, so while the pairs are unequal, whoever chooses first simply gets the best one.

## Five pairs and a cash bonus

After Philadelphia–Washington was removed, two versions, all Builder, on the same seeds (base seed 3):

1. **As is:** five pairs, $10,000 starting cash for everyone.
2. **Bonus:** $5,000 more starting cash (an experiment, not a rule) for Montreal–Quebec City and Charleston–Savannah, the two weakest pairs.

3 players: all 10 sets of pairs × 6 turn orders × 16 seeds = 960 games. 5 players: the one set of pairs, its 5 rotations of turn order × 192 seeds = 960 games (rotations still put each pair in each position equally often, and leave room for many more seeds than all 120 orders would). Reports: `five-pairs-3p.md`, `five-pairs-3p-bonus.md`, `five-pairs-5p.md`, `five-pairs-5p-bonus.md`.

Win rate, ±95% clustered by seed. Fair is 33.3% at 3 players and 20% at 5.

| Pair | 3 players, as is | 3 players, bonus | 5 players, as is | 5 players, bonus |
|---|---|---|---|---|
| Montreal–Quebec City (bonus) | **20.8%** ±3.7 | 33.7% ±3.9 | **14.9%** ±2.4 | 19.3% ±2.6 |
| Charleston–Savannah (bonus) | **24.9%** ±4.1 | 32.3% ±4.1 | **17.0%** ±2.4 | 22.7% ±2.7 |
| Boston–Portland ME | **48.4%** ±4.9 | **39.3%** ±4.2 | **28.6%** ±2.7 | **25.3%** ±2.8 |
| Norfolk–Raleigh | 37.2% ±4.7 | 34.5% ±4.1 | **25.2%** ±2.8 | 21.0% ±2.8 |
| New York–Philadelphia | 35.3% ±4.3 | **26.9%** ±3.9 | **14.3%** ±2.2 | **11.7%** ±2.2 |
| Best minus worst | 27.6 points | 12.4 points | 14.3 points | 13.6 points |

Bold: the interval excludes the fair share.

- **The bonus lifts both pairs to about fair.** At 3 players Montreal–Quebec City goes from 21% to 34% and Charleston–Savannah from 25% to 32%. At 5 players, 15% to 19% and 17% to 23%; Charleston–Savannah slightly overshoots, though not clear of fair.
- **The other pairs pay for it, and New York–Philadelphia most.** It drops to 27% at 3 players and 12% at 5, becoming the weakest pair. It was already weak at 5 players without the bonus.
- **Boston–Portland ME stays the strongest** (39% at 3 players, 25% at 5), though less so. Norfolk–Raleigh is a little ahead at 5 players without the bonus (25%).
- **At 3 players the bonus halves the spread** between the best and worst pair. At 5 players it hardly changes it: the bottom pair is now New York–Philadelphia instead of Montreal–Quebec City, and Boston–Portland ME is still on top.
- Turn position still has no effect in any of the four runs.
- Without Philadelphia–Washington, Boston–Portland ME is stronger at 3 players than before (48% against 40%).

So a flat $5,000 for the two weakest pairs works for them, but doesn't balance the set. Options to test next: a bonus for New York–Philadelphia too at 5 players, a smaller bonus for Charleston–Savannah at 5 players, or a smaller starting cash for Boston–Portland ME. The bonus is set per pair with `--bonus` and `--bonus-cities`; a bonus that differs by pair or player count would need a small change to the CLI.

## Tuned bonuses and starting contract pricing

After two rules changes on main: starting cash bonuses by pair and player count (`STARTING_CASH_BONUSES` in `src/rules/rulesData.ts`), and a $6,000 minimum for starting contracts 3 segments from their starting supplier. All Builder, base seed 3, 960 games at each player count: 3 players in all 6 turn orders × 16 seeds; 4 and 5 players in rotations (48 and 192 seeds). No experimental bonus: the game's own bonuses only. Reports: `tuned-3p.md`, `tuned-4p.md`, `tuned-5p.md`.

Win rate, ±95% clustered by seed; the game's bonus in parentheses. Fair is 33.3%, 25% and 20%.

| Pair | 3 players | 4 players | 5 players |
|---|---|---|---|
| Boston–Portland ME | **45.1%** ±4.8 | **33.8%** ±3.4 | 22.3% ±2.5 |
| New York–Philadelphia | **40.7%** ±4.2 (+$2k) | 26.4% ±3.1 (+$3k) | 21.6% ±2.6 (+$4k) |
| Norfolk–Raleigh | 32.7% ±4.3 | 25.4% ±3.0 | 19.6% ±2.6 (+$3k) |
| Montreal–Quebec City | **24.5%** ±3.9 | 22.2% ±3.0 (+$4k) | **17.2%** ±2.4 (+$4k) |
| Charleston–Savannah | **23.6%** ±3.7 | **17.3%** ±2.7 | 19.3% ±2.7 (+$2k) |
| Best minus worst | 22 points | 16 points | 5 points |

Bold: the interval excludes the fair share.

- **5 players is balanced.** Every pair is within about 3 points of fair; the spread fell from 14 points to 5. Montreal–Quebec City is still a little behind (17%), but its margin is fair.
- **3 players isn't.** Montreal–Quebec City and Charleston–Savannah have no bonus at 3 players and stay about 9 points below fair, as before. New York–Philadelphia's $2,000 pushes it from about fair (35% in the five-pair run) to 41%, alongside Boston–Portland ME (45%). In the earlier run, $5,000 for Montreal–Quebec City and Charleston–Savannah at 3 players brought both to fair.
- **At 4 players, Charleston–Savannah is the one left behind** (17%, no bonus), and Boston–Portland ME is ahead (34%). Montreal–Quebec City and New York–Philadelphia are about fair with their bonuses.
- The $6,000 starting contract minimum can't be separated from the bonuses in these runs. Montreal–Quebec City at 3 players, with no bonus in either run, went from 21% to 25%, which is within noise.
- Turn position: no effect at 3 or 4 players. At 5 players, first is 22% and last 17%; last is just clear of fair on both win rate and margin (−0.7 ±0.6 ties). Probably noise, but worth watching.

Suggested next tuning: at 3 players, drop New York–Philadelphia's bonus and give Montreal–Quebec City and Charleston–Savannah about $4,000–5,000; at 4 players, give Charleston–Savannah about $3,000–4,000. Boston–Portland ME stays ahead at 3 and 4 players; if bonuses alone can't bring the others up to it, a smaller starting cash for it is the other lever.

### Rebalanced bonuses at 3 and 4 players

Following the suggestion above, the game's bonuses changed: at 3 players Montreal–Quebec City +$4,000, Charleston–Savannah +$5,000, New York–Philadelphia none; at 4 players Charleston–Savannah +$4,000. Same design and seeds as the tuned runs. Reports: `rebalanced-3p.md`, `rebalanced-4p.md`.

| Pair | 3 players, tuned → rebalanced | 4 players, tuned → rebalanced |
|---|---|---|
| Boston–Portland ME | 45.1% → **40.8%** ±4.3 | 33.8% → **29.4%** ±3.1 |
| Norfolk–Raleigh | 32.7% → 33.6% ±4.2 | 25.4% → 25.1% ±2.9 |
| Montreal–Quebec City | 24.5% → 32.4% ±4.2 | 22.2% → 23.0% ±2.9 |
| Charleston–Savannah | 23.6% → 29.8% ±4.0 | 17.3% → 23.3% ±3.1 |
| New York–Philadelphia | 40.7% → 30.1% ±4.1 | 26.4% → 24.1% ±3.0 |
| Best minus worst | 22 → 11 points | 16 → 6 points |

Every pair but Boston–Portland ME is now within noise of fair at 3 and 4 players. Boston–Portland ME is still ahead by about 8 points at 3 players and 4 at 4; it has no bonus to remove, so a smaller starting cash for it is the remaining lever. At 3 players the first seat won 29.1% ±2.9, just short of fair on win rate though not on margin; the earlier 3-player runs showed no turn-order effect, so watch it rather than act on it.

### Without the breadth and depth bonuses

The same games, with each seat's breadth and depth bonuses recorded, rescored without them (ties tie-broken by fulfillment ties, as before). The bots still played for those bonuses, so this is who would have won these games, not how play would change. (The first version of this replayed the tuned games and reproduced all but 11, 19 and 23 of the 960 at 3, 4 and 5 players: the contract id bug in [BOT_AGENT_GUIDE.md](BOT_AGENT_GUIDE.md), Replay. The tuned runs were rerun with it fixed, and this table is from those same games.)

Breadth and depth are a big part of every score, 16–19 ties a seat against about 52 in all, and removing them changes the winner in 12% of games at 3 players, 13% at 4 and 19% at 5. But every pair earns about the same from them, so win rates by pair barely move:

| Pair | 3 players | 4 players | 5 players |
|---|---|---|---|
| Boston–Portland ME | 45.1% → 44.8% | 33.8% → 33.1% | 22.3% → 21.7% |
| New York–Philadelphia | 40.7% → 42.5% | 26.4% → 25.3% | 21.6% → 22.6% |
| Norfolk–Raleigh | 32.7% → 32.1% | 25.4% → **27.8%** | 19.6% → 19.9% |
| Montreal–Quebec City | 24.5% → 25.8% | 22.2% → 22.1% | 17.2% → 18.8% |
| Charleston–Savannah | 23.6% → **21.4%** | 17.3% → 16.8% | 19.3% → **17.1%** |

Changes are paired (same games), ±1.6–2.6 points at 95%. Only Charleston–Savannah's drop at 3 and 5 players (2.2 points each) and Norfolk–Raleigh's rise at 4 (2.4) clear that; Montreal–Quebec City's rise at 5 (1.6 ±1.6) is at the edge. So the bonuses aren't what makes the pairs unequal, and removing them would leave the starting cash bonuses' tuning about where it is, with a little less for Charleston–Savannah.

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
2. **Fixed seating** (`playGame.ts`): optional `order` (turn order) and `startingPairs` (pair per seat). With `startingPairs`, a policy wrapper swaps the bot's `chooseStartingCities` for the assigned pair, so it still goes through the real move and the real starting contract. Record `startingPair`, `turnPosition`, the starting contract, its ties and the round it was delivered per seat.
3. **Experiment runner** (`startingPairs.ts`): enumerates the legal sets of pairs from `STARTING_CITY_PAIRS` and `availableStartingPairs`'s rule (no shared city), every turn order of each, and the seeds; `--shard k/n` to split it.
4. **CLI and report:** `npm run bots:tournament -- --experiment starting-pairs --players 3 --strategy builder --seeds 8`, writing `results/starting-pairs-3p.md` and `.csv`. The CSV keeps every seat, for any further cuts.
5. A test that a small run assigns every pair as given and that every pair lands in every turn position equally often.
