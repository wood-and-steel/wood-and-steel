# Breadth and depth bonuses: mixed tournament rescored

600 games each at 3, 4 and 5 players (seed 2, round limit 80), strategies mixed across seats as in `summary.md`, bots choosing their starting cities at random, the game's starting cash bonuses and starting contract pricing. Reports: `mixed-3p.md`, `mixed-4p.md`, `mixed-5p.md`.

Each game's winner is found twice: with final ties as scored, and with each seat's breadth and depth bonuses taken out (equal ties broken by fulfillment ties, as in the tournament). The bots played for those bonuses in both, so this shows who would have won these games without them, not how play would change. "Change" is paired (same seats, same games). ± is 95%.

## Findings

- **Breadth and depth are a third of every score** (16–18 ties of 51–56), and winners earn a little more of them (about 21). Taking them out changes the winner in 11–15% of games.
- **The ranking of strategies doesn't change.** Builder stays far ahead (46%, 40% and 42% at 3, 4 and 5 players without them) and Speculator last. Builder earns the most breadth and depth, but it wins on contracts.
- **Changes beyond noise:** at 3 players, Regionalist gains 4.6 points and Merchant loses 3.4. At 5 players Merchant loses 2.2 (just at the edge). Merchant leans on breadth and depth more than the others; Regionalist less.
- **Starting pairs barely move.** Charleston–Savannah loses 3.0 points at 3 players; Boston–Portland ME loses 2.1 at 4 players and New York–Philadelphia gains 2.0 at 5 (both just at the edge); the rest are within noise. This matches the fixed-pair experiment ([STARTING_PAIRS_EXPERIMENT.md](../../../../docs/STARTING_PAIRS_EXPERIMENT.md), Without the breadth and depth bonuses).
- Here bots choose their starting cities at random and strategies are mixed, so pair win rates also carry each seat's strategy luck; the fixed-pair experiment is the cleaner test of the pairs.


## mixed-3p: 600 games, 3 players, fair 33.3%. Winner changed in 71 games (12%). Breadth+depth per seat 17.6 of 55.8 ties; winners average 20.8

| strategy | seats | with | without | change | breadth+depth |
|---|---|---|---|---|---|
| builder | 290 | 49.0% ±5.8 | 46.2% ±5.7 | -2.8 ±3.6 | 18.7 |
| consolidator | 320 | 25.9% ±4.8 | 26.6% ±4.8 | +0.6 ±2.6 | 16.6 |
| express | 279 | 35.8% ±5.6 | 36.2% ±5.6 | +0.4 ±3.8 | 18.1 |
| merchant | 320 | 34.7% ±5.2 | 31.2% ±5.1 | -3.4 ±2.9 | 18.3 |
| regionalist | 303 | 36.6% ±5.4 | 41.3% ±5.6 | +4.6 ±3.1 | 17.8 |
| speculator | 288 | 18.4% ±4.5 | 20.1% ±4.6 | +1.7 ±2.8 | 15.8 |

| starting_pair | seats | with | without | change | breadth+depth |
|---|---|---|---|---|---|
| Boston–Portland ME | 399 | 39.6% ±4.8 | 41.6% ±4.8 | +2.0 ±3.1 | 18.2 |
| Charleston–Savannah | 366 | 26.0% ±4.5 | 23.0% ±4.3 | -3.0 ±2.7 | 17.2 |
| Montreal–Quebec City | 333 | 30.6% ±5.0 | 33.0% ±5.1 | +2.4 ±2.9 | 17.4 |
| New York–Philadelphia | 356 | 40.2% ±5.1 | 40.2% ±5.1 | +0.0 ±3.2 | 17.7 |
| Norfolk–Raleigh | 346 | 29.5% ±4.8 | 28.9% ±4.8 | -0.6 ±2.3 | 17.2 |


## mixed-4p: 600 games, 4 players, fair 25.0%. Winner changed in 66 games (11%). Breadth+depth per seat 16.9 of 53.2 ties; winners average 20.6

| strategy | seats | with | without | change | breadth+depth |
|---|---|---|---|---|---|
| builder | 381 | 39.4% ±4.9 | 39.9% ±4.9 | +0.5 ±2.4 | 18.3 |
| consolidator | 416 | 23.1% ±4.1 | 22.8% ±4.0 | -0.2 ±2.1 | 16.3 |
| express | 388 | 24.7% ±4.3 | 24.5% ±4.3 | -0.3 ±2.4 | 17.3 |
| merchant | 412 | 25.0% ±4.2 | 25.0% ±4.2 | +0.0 ±2.7 | 17.4 |
| regionalist | 402 | 26.4% ±4.3 | 28.1% ±4.4 | +1.7 ±2.0 | 16.7 |
| speculator | 401 | 12.2% ±3.2 | 10.7% ±3.0 | -1.5 ±2.1 | 15.4 |

| starting_pair | seats | with | without | change | breadth+depth |
|---|---|---|---|---|---|
| Boston–Portland ME | 479 | 33.0% ±4.2 | 30.9% ±4.1 | -2.1 ±2.2 | 17.5 |
| Charleston–Savannah | 489 | 19.4% ±3.5 | 19.4% ±3.5 | +0.0 ±2.0 | 16.7 |
| Montreal–Quebec City | 465 | 26.0% ±4.0 | 25.8% ±4.0 | -0.2 ±2.3 | 16.9 |
| New York–Philadelphia | 491 | 23.0% ±3.7 | 24.0% ±3.8 | +1.0 ±2.0 | 16.6 |
| Norfolk–Raleigh | 476 | 23.7% ±3.8 | 25.2% ±3.9 | +1.5 ±2.0 | 16.7 |


## mixed-5p: 600 games, 5 players, fair 20.0%. Winner changed in 89 games (15%). Breadth+depth per seat 16.2 of 51.0 ties; winners average 20.5

| strategy | seats | with | without | change | breadth+depth |
|---|---|---|---|---|---|
| builder | 484 | 42.1% ±4.4 | 42.4% ±4.4 | +0.2 ±2.7 | 18.4 |
| consolidator | 509 | 12.2% ±2.8 | 13.2% ±2.9 | +1.0 ±1.3 | 15.4 |
| express | 494 | 20.4% ±3.6 | 20.9% ±3.6 | +0.4 ±2.5 | 16.4 |
| merchant | 491 | 24.4% ±3.8 | 22.2% ±3.7 | -2.2 ±2.2 | 17.0 |
| regionalist | 506 | 16.8% ±3.3 | 18.4% ±3.4 | +1.6 ±2.3 | 16.0 |
| speculator | 516 | 5.6% ±2.0 | 4.8% ±1.9 | -0.8 ±1.4 | 14.3 |

| starting_pair | seats | with | without | change | breadth+depth |
|---|---|---|---|---|---|
| Boston–Portland ME | 600 | 24.7% ±3.5 | 24.0% ±3.4 | -0.7 ±2.4 | 16.6 |
| Charleston–Savannah | 600 | 18.3% ±3.1 | 17.3% ±3.0 | -1.0 ±1.5 | 15.9 |
| Montreal–Quebec City | 600 | 16.5% ±3.0 | 16.2% ±2.9 | -0.3 ±1.8 | 16.1 |
| New York–Philadelphia | 600 | 22.5% ±3.3 | 24.5% ±3.4 | +2.0 ±2.0 | 16.4 |
| Norfolk–Raleigh | 600 | 18.2% ±3.1 | 18.3% ±3.1 | +0.2 ±1.9 | 16.1 |
