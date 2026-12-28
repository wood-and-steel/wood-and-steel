# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 28.3 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 31% | 41.8 | 35.1 | 17.8 | 26.9 | $23k | $25k | 2.3 | 0.3 | 0.0 | 0.0 |
| speculator | 401 | 16% | 37.9 | 32.6 | 16.2 | 25.0 | $47k | $11k | 3.6 | 0.4 | 0.0 | 0.0 |
| consolidator | 416 | 31% | 42.1 | 35.0 | 17.3 | 27.9 | $38k | $19k | 2.8 | 0.3 | 0.0 | 0.0 |
| express | 388 | 28% | 40.7 | 34.6 | 17.2 | 25.6 | $38k | $19k | 3.0 | 0.3 | 0.0 | 0.0 |
| merchant | 412 | 24% | 40.7 | 33.8 | 17.3 | 27.6 | $29k | $19k | 2.4 | 0.3 | 0.0 | 0.0 |
| regionalist | 402 | 21% | 39.2 | 33.4 | 16.9 | 25.1 | $34k | $20k | 3.0 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.24 | 19.6 (99%) | 28.5 (38%) | 100%, round 3.0 | 72% | 0.0 |
| speculator | 1.15 | 20.5 (98%) | 28.9 (21%) | 100%, round 3.1 | 65% | 0.0 |
| consolidator | 1.24 | 19.9 (99%) | 28.3 (35%) | 100%, round 3.2 | 69% | 0.0 |
| express | 1.22 | 19.7 (100%) | 28.3 (32%) | 100%, round 3.0 | 65% | 0.0 |
| merchant | 1.19 | 19.9 (100%) | 28.7 (27%) | 100%, round 3.6 | 70% | 0.0 |
| regionalist | 1.18 | 19.8 (98%) | 29.1 (25%) | 100%, round 2.9 | 69% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.3 | 46% | 0% | 86% | 32% | 1.1 | challenger 55%, pacific 21% |
| speculator | 1.2 | 54% | 0% | 65% | 22% | 0.8 | challenger 50%, pacific 31% |
| consolidator | 1.4 | 98% | 1% | 76% | 36% | 1.6 | challenger 56%, pacific 22% |
| express | 1.3 | 23% | 0% | 74% | 22% | 0.8 | challenger 64%, pacific 28% |
| merchant | 1.3 | 39% | 0% | 77% | 35% | 1.3 | challenger 56%, pacific 28% |
| regionalist | 1.2 | 94% | 0% | 97% | 32% | 1.0 | challenger 44%, consolidation 21% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.4 | 4.4 | 0% |
