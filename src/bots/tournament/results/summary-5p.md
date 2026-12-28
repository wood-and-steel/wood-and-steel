# Bot tournament

600 games, 5 bots each, seed 2, round limit 80, 6 market contracts at the start. 600 games reached 40 ties from contracts, in 28.0 rounds on average. A fair win rate is 20%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 484 | 25% | 40.1 | 34.1 | 17.2 | 25.8 | $24k | $21k | 2.4 | 0.3 | 0.0 | 0.0 |
| speculator | 516 | 13% | 36.8 | 32.2 | 15.8 | 24.2 | $48k | $11k | 3.7 | 0.4 | 0.0 | 0.0 |
| consolidator | 509 | 28% | 40.4 | 33.9 | 16.6 | 26.4 | $38k | $18k | 2.9 | 0.3 | 0.0 | 0.0 |
| express | 494 | 21% | 39.3 | 33.9 | 16.8 | 25.3 | $38k | $17k | 3.0 | 0.3 | 0.0 | 0.0 |
| merchant | 491 | 21% | 39.8 | 33.5 | 17.0 | 27.0 | $29k | $18k | 2.5 | 0.2 | 0.0 | 0.0 |
| regionalist | 506 | 13% | 37.3 | 32.3 | 16.3 | 24.1 | $35k | $16k | 3.1 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.22 | 19.6 (99%) | 28.0 (27%) | 100%, round 3.2 | 70% | 0.0 |
| speculator | 1.15 | 20.5 (97%) | 28.3 (19%) | 100%, round 3.1 | 63% | 0.0 |
| consolidator | 1.22 | 20.1 (99%) | 27.9 (29%) | 100%, round 3.3 | 67% | 0.0 |
| express | 1.21 | 19.8 (99%) | 28.4 (27%) | 100%, round 3.2 | 64% | 0.0 |
| merchant | 1.20 | 19.8 (99%) | 28.5 (23%) | 100%, round 3.7 | 69% | 0.0 |
| regionalist | 1.15 | 20.1 (98%) | 28.8 (19%) | 100%, round 3.1 | 67% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.3 | 44% | 0% | 77% | 31% | 0.9 | challenger 54%, pacific 23% |
| speculator | 1.2 | 55% | 0% | 60% | 21% | 0.6 | challenger 45%, pacific 37% |
| consolidator | 1.3 | 97% | 1% | 68% | 30% | 1.5 | challenger 57%, pacific 22% |
| express | 1.3 | 21% | 0% | 67% | 24% | 0.6 | challenger 57%, pacific 33% |
| merchant | 1.3 | 38% | 0% | 78% | 32% | 1.2 | challenger 46%, pacific 33% |
| regionalist | 1.2 | 93% | 0% | 94% | 31% | 0.8 | challenger 35%, consolidation 25% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.0 | 6.9 | 5.0 | 0% |
