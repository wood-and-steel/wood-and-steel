# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 29.6 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 38% | 54.9 | 34.4 | 17.4 | 27.2 | $13k | $40k | 1.9 | 0.9 | 0.0 | 0.0 |
| speculator | 401 | 9% | 44.7 | 27.8 | 14.1 | 22.3 | $38k | $15k | 6.1 | 1.5 | 0.1 | 0.0 |
| consolidator | 416 | 19% | 50.8 | 31.4 | 15.8 | 26.1 | $26k | $25k | 4.8 | 1.4 | 0.0 | 0.0 |
| express | 388 | 30% | 52.5 | 33.4 | 16.8 | 25.2 | $24k | $32k | 3.4 | 1.0 | 0.0 | 0.0 |
| merchant | 412 | 34% | 53.7 | 33.4 | 17.1 | 28.1 | $16k | $39k | 2.8 | 0.6 | 0.0 | 0.0 |
| regionalist | 402 | 20% | 50.3 | 31.0 | 15.8 | 23.4 | $18k | $13k | 2.8 | 1.1 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.17 | 20.9 (95%) | 29.3 (40%) | 99%, round 5.7 | 43% | 0.0 |
| speculator | 0.93 | 23.7 (88%) | 30.7 (9%) | 100%, round 3.3 | 28% | 0.0 |
| consolidator | 1.07 | 22.4 (95%) | 29.5 (20%) | 100%, round 3.6 | 39% | 0.0 |
| express | 1.14 | 21.3 (96%) | 29.4 (32%) | 100%, round 3.1 | 38% | 0.0 |
| merchant | 1.14 | 21.3 (96%) | 29.6 (31%) | 100%, round 5.9 | 41% | 0.0 |
| regionalist | 1.05 | 21.4 (94%) | 29.8 (19%) | 100%, round 3.6 | 41% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.1 | 29% | 0% | 0% | 13% | 1.2 | challenger 57%, pacific 14% |
| speculator | 1.0 | 35% | 0% | 19% | 13% | 0.6 | challenger 60%, pacific 16% |
| consolidator | 1.2 | 95% | 0% | 6% | 18% | 1.5 | challenger 52%, pacific 18% |
| express | 0.9 | 0% | 0% | 0% | 7% | 0.4 | challenger 71%, pacific 9% |
| merchant | 1.0 | 0% | 0% | 0% | 7% | 1.2 | challenger 56%, pacific 19% |
| regionalist | 0.7 | 84% | 0% | 70% | 22% | 0.9 | pacific 27%, challenger 24% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 6.7 | 5.3 | 1% |
