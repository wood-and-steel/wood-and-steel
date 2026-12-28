# Bot tournament

600 games, 3 bots each, seed 2, round limit 80, 4 market contracts at the start. 600 games reached 40 ties from contracts, in 28.9 rounds on average. A fair win rate is 33%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 290 | 36% | 43.6 | 35.9 | 18.2 | 28.1 | $22k | $25k | 2.1 | 0.3 | 0.0 | 0.0 |
| speculator | 288 | 27% | 41.5 | 35.1 | 17.3 | 26.7 | $44k | $16k | 3.3 | 0.3 | 0.0 | 0.0 |
| consolidator | 320 | 35% | 44.0 | 36.0 | 17.8 | 29.0 | $36k | $23k | 2.6 | 0.2 | 0.0 | 0.0 |
| express | 279 | 39% | 43.5 | 36.1 | 18.1 | 27.4 | $35k | $23k | 2.6 | 0.2 | 0.0 | 0.0 |
| merchant | 320 | 34% | 42.5 | 34.9 | 17.8 | 28.9 | $28k | $23k | 2.3 | 0.2 | 0.0 | 0.0 |
| regionalist | 303 | 30% | 42.3 | 35.6 | 18.1 | 26.7 | $32k | $25k | 2.8 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.25 | 19.7 (100%) | 29.0 (42%) | 100%, round 3.2 | 71% | 0.0 |
| speculator | 1.21 | 20.1 (98%) | 29.1 (33%) | 100%, round 3.1 | 66% | 0.0 |
| consolidator | 1.25 | 19.9 (100%) | 28.7 (42%) | 100%, round 3.2 | 69% | 0.0 |
| express | 1.25 | 19.4 (99%) | 29.2 (44%) | 100%, round 2.9 | 68% | 0.0 |
| merchant | 1.21 | 20.1 (100%) | 29.3 (34%) | 100%, round 3.4 | 70% | 0.0 |
| regionalist | 1.22 | 19.7 (100%) | 29.4 (37%) | 100%, round 3.0 | 72% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.4 | 43% | 1% | 82% | 42% | 1.4 | challenger 60%, pacific 17% |
| speculator | 1.3 | 64% | 0% | 64% | 26% | 1.0 | challenger 60%, pacific 24% |
| consolidator | 1.4 | 98% | 0% | 71% | 39% | 1.9 | challenger 65%, pacific 18% |
| express | 1.5 | 35% | 0% | 77% | 37% | 1.0 | challenger 69%, pacific 23% |
| merchant | 1.4 | 43% | 0% | 79% | 39% | 1.6 | challenger 55%, pacific 27% |
| regionalist | 1.3 | 95% | 1% | 97% | 41% | 1.2 | challenger 49%, pacific 25% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.8 | 3.4 | 0% |
