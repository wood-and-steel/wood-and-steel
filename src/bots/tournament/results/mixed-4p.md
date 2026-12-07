# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 28.7 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 39% | 57.3 | 35.7 | 18.0 | 28.6 | $14k | $50k | 2.3 | 0.7 | 0.0 | 0.0 |
| speculator | 401 | 12% | 47.9 | 30.1 | 15.1 | 23.9 | $31k | $22k | 5.3 | 1.5 | 0.0 | 0.0 |
| consolidator | 416 | 23% | 52.0 | 32.4 | 16.2 | 26.6 | $24k | $30k | 4.3 | 0.9 | 0.0 | 0.0 |
| express | 388 | 25% | 54.2 | 34.5 | 17.3 | 26.3 | $24k | $44k | 4.4 | 1.0 | 0.0 | 0.0 |
| merchant | 412 | 25% | 53.7 | 33.5 | 17.1 | 28.7 | $16k | $42k | 3.1 | 0.6 | 0.0 | 0.0 |
| regionalist | 402 | 26% | 54.6 | 33.3 | 16.9 | 25.2 | $18k | $24k | 3.1 | 0.8 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.26 | 20.1 (98%) | 28.5 (42%) | 100%, round 6.7 | 44% | 0.0 |
| speculator | 1.04 | 22.7 (89%) | 29.8 (16%) | 100%, round 3.7 | 33% | 0.0 |
| consolidator | 1.13 | 21.8 (96%) | 29.2 (25%) | 100%, round 3.7 | 41% | 0.0 |
| express | 1.21 | 21.1 (98%) | 28.8 (31%) | 100%, round 3.5 | 40% | 0.0 |
| merchant | 1.17 | 21.2 (97%) | 29.2 (30%) | 100%, round 5.6 | 43% | 0.0 |
| regionalist | 1.16 | 20.9 (97%) | 28.9 (29%) | 100%, round 4.1 | 41% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.2 | 35% | 0% | 0% | 17% | 1.3 | challenger 73%, mikado 12% |
| speculator | 1.2 | 42% | 0% | 0% | 16% | 0.6 | challenger 70%, mikado 12% |
| consolidator | 1.2 | 95% | 0% | 0% | 19% | 1.6 | challenger 54%, pacific 19% |
| express | 1.1 | 0% | 0% | 0% | 7% | 0.4 | challenger 88%, mikado 5% |
| merchant | 1.1 | 0% | 0% | 0% | 9% | 1.3 | challenger 60%, pacific 19% |
| regionalist | 1.2 | 92% | 0% | 84% | 29% | 1.0 | challenger 52%, pacific 23% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.0 | 5.1 | 0% |
