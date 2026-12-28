# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 29.4 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 36% | 42.1 | 35.7 | 17.9 | 27.5 | $22k | $29k | 3.0 | 0.3 | 0.0 | 0.0 |
| speculator | 401 | 15% | 37.2 | 32.4 | 16.1 | 25.3 | $45k | $11k | 5.2 | 0.4 | 0.0 | 0.0 |
| consolidator | 416 | 27% | 40.5 | 34.0 | 16.8 | 28.1 | $38k | $17k | 4.4 | 0.2 | 0.0 | 0.0 |
| express | 388 | 30% | 40.6 | 35.0 | 17.4 | 26.5 | $35k | $24k | 4.3 | 0.2 | 0.0 | 0.0 |
| merchant | 412 | 22% | 39.7 | 33.4 | 17.0 | 29.5 | $26k | $23k | 3.3 | 0.2 | 0.0 | 0.0 |
| regionalist | 402 | 21% | 39.4 | 34.0 | 17.1 | 25.7 | $32k | $20k | 3.9 | 0.2 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.23 | 20.2 (99%) | 29.3 (39%) | 100%, round 3.2 | 71% | 0.0 |
| speculator | 1.10 | 21.6 (97%) | 29.7 (19%) | 100%, round 3.1 | 64% | 0.0 |
| consolidator | 1.16 | 21.2 (99%) | 29.4 (29%) | 100%, round 3.3 | 66% | 0.0 |
| express | 1.19 | 20.7 (100%) | 29.4 (34%) | 100%, round 3.2 | 66% | 0.0 |
| merchant | 1.14 | 20.8 (98%) | 29.7 (23%) | 100%, round 3.8 | 70% | 0.0 |
| regionalist | 1.16 | 20.5 (100%) | 29.8 (29%) | 100%, round 3.1 | 69% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.3 | 23% | 0% | 80% | 36% | 1.1 | challenger 50%, pacific 20% |
| speculator | 1.2 | 44% | 0% | 58% | 22% | 0.7 | pacific 40%, challenger 38% |
| consolidator | 1.4 | 96% | 0% | 63% | 37% | 1.7 | challenger 45%, pacific 27% |
| express | 1.2 | 0% | 0% | 61% | 21% | 0.7 | challenger 58%, pacific 32% |
| merchant | 1.4 | 1% | 0% | 68% | 37% | 1.5 | pacific 37%, challenger 32% |
| regionalist | 1.2 | 97% | 0% | 95% | 34% | 0.9 | challenger 38%, pacific 25% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.4 | 4.4 | 0% |
