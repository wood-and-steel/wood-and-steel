# Bot tournament

600 games, 5 bots each, seed 2, round limit 80, 6 market contracts at the start. 600 games reached 40 ties from contracts, in 28.3 rounds on average. A fair win rate is 20%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 484 | 28% | 40.3 | 34.4 | 17.3 | 25.6 | $24k | $22k | 2.5 | 0.3 | 0.0 | 0.0 |
| speculator | 516 | 13% | 36.6 | 32.1 | 15.9 | 24.1 | $49k | $10k | 3.8 | 0.4 | 0.0 | 0.0 |
| consolidator | 509 | 27% | 40.2 | 33.9 | 16.7 | 26.3 | $40k | $17k | 3.1 | 0.3 | 0.0 | 0.0 |
| express | 494 | 21% | 39.3 | 33.8 | 16.9 | 25.1 | $39k | $16k | 3.1 | 0.3 | 0.0 | 0.0 |
| merchant | 491 | 19% | 39.6 | 33.4 | 17.0 | 27.0 | $30k | $17k | 2.6 | 0.2 | 0.0 | 0.0 |
| regionalist | 506 | 14% | 37.0 | 32.0 | 16.2 | 24.0 | $35k | $15k | 3.2 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.22 | 19.7 (99%) | 28.3 (30%) | 100%, round 3.2 | 70% | 0.0 |
| speculator | 1.13 | 20.5 (96%) | 28.8 (17%) | 100%, round 3.1 | 63% | 0.0 |
| consolidator | 1.20 | 20.2 (99%) | 28.2 (29%) | 100%, round 3.3 | 67% | 0.0 |
| express | 1.20 | 19.9 (99%) | 28.6 (25%) | 100%, round 3.2 | 64% | 0.0 |
| merchant | 1.18 | 19.9 (98%) | 28.8 (25%) | 100%, round 3.7 | 69% | 0.0 |
| regionalist | 1.13 | 20.3 (97%) | 28.4 (18%) | 100%, round 3.1 | 67% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.3 | 45% | 0% | 82% | 30% | 0.9 | challenger 52%, pacific 24% |
| speculator | 1.2 | 52% | 0% | 64% | 19% | 0.6 | pacific 39%, challenger 39% |
| consolidator | 1.3 | 95% | 0% | 70% | 33% | 1.5 | challenger 47%, pacific 28% |
| express | 1.2 | 20% | 0% | 68% | 21% | 0.6 | challenger 62%, pacific 29% |
| merchant | 1.4 | 35% | 0% | 79% | 36% | 1.2 | challenger 42%, pacific 36% |
| regionalist | 1.1 | 91% | 0% | 94% | 27% | 0.8 | challenger 37%, consolidation 26% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.0 | 6.9 | 5.3 | 0% |
