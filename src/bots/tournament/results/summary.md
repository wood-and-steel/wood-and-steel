# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 29.3 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 35% | 41.9 | 35.2 | 17.8 | 27.3 | $20k | $31k | 3.0 | 0.2 | 0.0 | 0.0 |
| speculator | 401 | 12% | 36.2 | 31.4 | 15.6 | 24.8 | $45k | $12k | 5.8 | 0.3 | 0.0 | 0.0 |
| consolidator | 416 | 26% | 39.6 | 33.3 | 16.5 | 26.7 | $35k | $19k | 4.8 | 0.3 | 0.0 | 0.0 |
| express | 388 | 30% | 40.6 | 35.0 | 17.4 | 26.5 | $33k | $26k | 4.6 | 0.2 | 0.0 | 0.0 |
| merchant | 412 | 23% | 39.4 | 32.9 | 16.9 | 29.1 | $24k | $24k | 3.5 | 0.2 | 0.0 | 0.0 |
| regionalist | 402 | 26% | 39.3 | 33.7 | 17.1 | 25.8 | $32k | $20k | 4.0 | 0.2 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.21 | 20.6 (97%) | 29.3 (38%) | 100%, round 6.0 | 65% | 0.0 |
| speculator | 1.07 | 22.1 (96%) | 29.8 (17%) | 100%, round 4.6 | 62% | 0.0 |
| consolidator | 1.14 | 21.5 (98%) | 29.6 (30%) | 100%, round 4.5 | 66% | 0.0 |
| express | 1.20 | 20.9 (99%) | 29.4 (35%) | 100%, round 4.3 | 66% | 0.0 |
| merchant | 1.13 | 20.9 (97%) | 29.5 (23%) | 100%, round 5.7 | 68% | 0.0 |
| regionalist | 1.15 | 20.7 (98%) | 29.4 (30%) | 100%, round 4.2 | 68% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.3 | 26% | 0% | 81% | 30% | 1.2 | challenger 57%, pacific 19% |
| speculator | 1.2 | 52% | 0% | 57% | 23% | 0.6 | challenger 43%, pacific 36% |
| consolidator | 1.3 | 97% | 0% | 61% | 34% | 1.6 | challenger 48%, pacific 26% |
| express | 1.2 | 0% | 0% | 65% | 24% | 0.7 | challenger 53%, pacific 36% |
| merchant | 1.4 | 2% | 0% | 71% | 44% | 1.6 | pacific 40%, challenger 29% |
| regionalist | 1.2 | 94% | 0% | 95% | 38% | 1.0 | challenger 35%, pacific 31% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.2 | 4.4 | 0% |
