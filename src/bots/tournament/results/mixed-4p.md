# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 28.8 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 39% | 57.0 | 35.4 | 17.9 | 28.5 | $14k | $50k | 2.3 | 0.7 | 0.0 | 0.0 |
| speculator | 401 | 12% | 47.7 | 30.0 | 15.0 | 23.8 | $31k | $23k | 5.3 | 1.5 | 0.0 | 0.0 |
| consolidator | 416 | 23% | 52.0 | 32.4 | 16.2 | 26.6 | $24k | $30k | 4.3 | 0.9 | 0.0 | 0.0 |
| express | 388 | 24% | 54.2 | 34.5 | 17.3 | 26.3 | $24k | $44k | 4.4 | 1.0 | 0.0 | 0.0 |
| merchant | 412 | 25% | 53.3 | 33.2 | 17.0 | 28.4 | $16k | $41k | 3.0 | 0.6 | 0.0 | 0.0 |
| regionalist | 402 | 27% | 54.8 | 33.5 | 17.0 | 25.2 | $18k | $25k | 3.1 | 0.8 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.25 | 20.1 (98%) | 28.5 (42%) | 100%, round 6.6 | 44% | 0.0 |
| speculator | 1.03 | 22.7 (89%) | 29.8 (16%) | 100%, round 3.7 | 33% | 0.0 |
| consolidator | 1.12 | 21.9 (96%) | 29.2 (24%) | 100%, round 3.7 | 40% | 0.0 |
| express | 1.20 | 21.1 (98%) | 28.8 (32%) | 100%, round 3.5 | 39% | 0.0 |
| merchant | 1.16 | 21.2 (96%) | 29.2 (30%) | 100%, round 5.6 | 43% | 0.0 |
| regionalist | 1.17 | 20.9 (97%) | 28.9 (30%) | 100%, round 4.1 | 42% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.2 | 35% | 0% | 0% | 17% | 1.3 | challenger 72%, mikado 12% |
| speculator | 1.2 | 42% | 0% | 0% | 16% | 0.6 | challenger 70%, mikado 11% |
| consolidator | 1.2 | 95% | 0% | 0% | 19% | 1.6 | challenger 54%, pacific 19% |
| express | 1.1 | 0% | 0% | 0% | 7% | 0.4 | challenger 88%, mikado 5% |
| merchant | 1.1 | 0% | 0% | 0% | 10% | 1.3 | challenger 59%, pacific 18% |
| regionalist | 1.1 | 92% | 0% | 85% | 29% | 1.0 | challenger 53%, pacific 22% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.0 | 5.1 | 1% |
