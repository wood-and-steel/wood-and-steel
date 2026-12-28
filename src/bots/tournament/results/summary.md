# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 28.4 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 30% | 41.9 | 35.2 | 17.9 | 26.9 | $23k | $25k | 2.4 | 0.3 | 0.0 | 0.0 |
| speculator | 401 | 14% | 38.0 | 32.7 | 16.3 | 25.1 | $48k | $11k | 3.6 | 0.4 | 0.0 | 0.0 |
| consolidator | 416 | 33% | 42.4 | 35.3 | 17.4 | 28.3 | $38k | $19k | 2.8 | 0.3 | 0.0 | 0.0 |
| express | 388 | 27% | 41.2 | 35.1 | 17.4 | 26.1 | $37k | $21k | 2.9 | 0.3 | 0.0 | 0.0 |
| merchant | 412 | 27% | 41.7 | 34.7 | 17.6 | 27.7 | $28k | $23k | 2.3 | 0.2 | 0.0 | 0.0 |
| regionalist | 402 | 18% | 39.5 | 33.8 | 17.0 | 25.5 | $33k | $19k | 3.0 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.24 | 19.6 (99%) | 28.3 (34%) | 100%, round 2.9 | 71% | 0.0 |
| speculator | 1.15 | 20.5 (98%) | 28.9 (19%) | 100%, round 3.1 | 64% | 0.0 |
| consolidator | 1.24 | 19.7 (99%) | 28.4 (34%) | 100%, round 3.2 | 68% | 0.0 |
| express | 1.24 | 19.5 (99%) | 28.3 (34%) | 100%, round 3.0 | 65% | 0.0 |
| merchant | 1.22 | 19.8 (100%) | 28.9 (31%) | 100%, round 3.6 | 71% | 0.0 |
| regionalist | 1.19 | 19.8 (98%) | 29.1 (26%) | 100%, round 2.9 | 70% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.4 | 47% | 1% | 86% | 36% | 1.0 | challenger 57%, pacific 21% |
| speculator | 1.2 | 55% | 0% | 65% | 21% | 0.8 | challenger 50%, pacific 33% |
| consolidator | 1.4 | 96% | 0% | 73% | 35% | 1.7 | challenger 57%, pacific 22% |
| express | 1.3 | 25% | 0% | 70% | 25% | 0.8 | challenger 64%, pacific 27% |
| merchant | 1.4 | 42% | 0% | 75% | 37% | 1.3 | challenger 57%, pacific 28% |
| regionalist | 1.2 | 94% | 0% | 97% | 30% | 1.0 | challenger 42%, pacific 23% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.5 | 4.3 | 0% |
