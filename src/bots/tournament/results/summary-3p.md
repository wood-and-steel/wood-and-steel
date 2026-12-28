# Bot tournament

600 games, 3 bots each, seed 2, round limit 80, 4 market contracts at the start. 600 games reached 40 ties from contracts, in 29.0 rounds on average. A fair win rate is 33%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 290 | 33% | 43.2 | 35.6 | 18.1 | 27.9 | $23k | $24k | 2.2 | 0.3 | 0.0 | 0.0 |
| speculator | 288 | 27% | 41.8 | 35.2 | 17.3 | 26.7 | $43k | $16k | 3.2 | 0.3 | 0.0 | 0.0 |
| consolidator | 320 | 40% | 44.1 | 36.1 | 17.8 | 29.6 | $36k | $22k | 2.6 | 0.2 | 0.0 | 0.0 |
| express | 279 | 36% | 43.5 | 36.2 | 18.1 | 27.3 | $36k | $24k | 2.7 | 0.3 | 0.0 | 0.0 |
| merchant | 320 | 35% | 43.0 | 35.1 | 17.9 | 28.9 | $27k | $24k | 2.4 | 0.2 | 0.0 | 0.0 |
| regionalist | 303 | 30% | 42.3 | 35.5 | 18.0 | 26.8 | $32k | $24k | 2.8 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.24 | 19.7 (100%) | 29.0 (38%) | 100%, round 3.2 | 71% | 0.0 |
| speculator | 1.21 | 20.0 (98%) | 29.1 (36%) | 100%, round 3.1 | 66% | 0.0 |
| consolidator | 1.25 | 19.9 (100%) | 28.8 (45%) | 100%, round 3.2 | 69% | 0.0 |
| express | 1.25 | 19.4 (100%) | 29.2 (42%) | 100%, round 2.9 | 68% | 0.0 |
| merchant | 1.21 | 20.0 (100%) | 29.4 (37%) | 100%, round 3.4 | 71% | 0.0 |
| regionalist | 1.22 | 19.8 (100%) | 29.4 (35%) | 100%, round 3.0 | 71% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.4 | 49% | 0% | 82% | 41% | 1.3 | challenger 64%, pacific 17% |
| speculator | 1.3 | 63% | 0% | 72% | 26% | 1.0 | challenger 63%, pacific 21% |
| consolidator | 1.4 | 98% | 0% | 73% | 41% | 2.0 | challenger 60%, pacific 23% |
| express | 1.4 | 34% | 0% | 73% | 34% | 1.0 | challenger 71%, pacific 22% |
| merchant | 1.4 | 43% | 0% | 81% | 44% | 1.6 | challenger 59%, pacific 27% |
| regionalist | 1.3 | 96% | 0% | 94% | 44% | 1.2 | challenger 50%, pacific 21% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.8 | 3.5 | 0% |
