# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 3 market contracts at the start. 600 games reached 40 ties from contracts, in 30.6 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 37% | 53.9 | 33.9 | 17.1 | 26.8 | $14k | $35k | 2.0 | 1.1 | 0.0 | 0.0 |
| speculator | 401 | 12% | 44.6 | 27.9 | 14.0 | 22.3 | $37k | $17k | 6.3 | 2.0 | 0.2 | 0.0 |
| consolidator | 416 | 22% | 51.2 | 31.6 | 16.0 | 26.2 | $25k | $25k | 4.8 | 1.2 | 0.0 | 0.0 |
| express | 388 | 27% | 51.8 | 33.0 | 16.5 | 24.5 | $24k | $30k | 3.6 | 1.6 | 0.0 | 0.0 |
| merchant | 412 | 26% | 52.1 | 32.3 | 16.7 | 27.6 | $16k | $34k | 3.0 | 0.9 | 0.0 | 0.0 |
| regionalist | 402 | 26% | 52.0 | 32.7 | 16.3 | 25.2 | $18k | $19k | 2.8 | 1.0 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.12 | 21.6 (96%) | 30.2 (37%) | 100%, round 1.4 | 41% | 0.0 |
| speculator | 0.91 | 24.2 (85%) | 31.5 (11%) | 100%, round 1.6 | 27% | 0.0 |
| consolidator | 1.04 | 23.0 (94%) | 30.9 (20%) | 100%, round 2.2 | 35% | 0.0 |
| express | 1.08 | 22.1 (96%) | 30.3 (30%) | 100%, round 1.0 | 34% | 0.0 |
| merchant | 1.06 | 22.2 (93%) | 30.9 (27%) | 100%, round 2.3 | 40% | 0.0 |
| regionalist | 1.07 | 21.9 (96%) | 30.5 (26%) | 100%, round 1.1 | 39% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.1 | 20% | 0% | 0% | 12% | 1.1 | challenger 50%, pacific 16% |
| speculator | 1.0 | 33% | 0% | 0% | 12% | 0.6 | challenger 58%, pacific 14% |
| consolidator | 1.2 | 93% | 0% | 0% | 18% | 1.6 | challenger 53%, pacific 18% |
| express | 0.9 | 0% | 0% | 0% | 4% | 0.5 | challenger 68%, pacific 12% |
| merchant | 1.0 | 0% | 0% | 0% | 8% | 1.3 | challenger 47%, pacific 25% |
| regionalist | 0.9 | 90% | 0% | 3% | 31% | 1.1 | challenger 39%, pacific 25% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.5 | 0.2 | 5.7 | 5.0 | 1% |
