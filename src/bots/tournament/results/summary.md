# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 28.8 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 44% | 57.1 | 35.8 | 18.0 | 28.0 | $14k | $53k | 2.5 | 0.8 | 0.0 | 0.0 |
| speculator | 401 | 11% | 46.1 | 28.9 | 14.6 | 23.4 | $32k | $19k | 5.8 | 1.6 | 0.0 | 0.0 |
| consolidator | 416 | 17% | 50.5 | 31.3 | 15.8 | 26.0 | $25k | $29k | 4.6 | 1.2 | 0.0 | 0.0 |
| express | 388 | 27% | 53.4 | 33.9 | 16.9 | 25.8 | $24k | $42k | 4.7 | 1.3 | 0.0 | 0.0 |
| merchant | 412 | 27% | 52.6 | 32.8 | 16.8 | 27.6 | $16k | $42k | 3.3 | 0.9 | 0.0 | 0.0 |
| regionalist | 402 | 25% | 53.4 | 32.6 | 16.5 | 24.3 | $19k | $21k | 3.2 | 1.1 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.26 | 20.3 (96%) | 28.8 (48%) | 99%, round 7.2 | 43% | 0.0 |
| speculator | 1.00 | 23.1 (88%) | 30.2 (16%) | 100%, round 3.6 | 31% | 0.0 |
| consolidator | 1.09 | 22.4 (96%) | 28.6 (19%) | 100%, round 3.6 | 39% | 0.0 |
| express | 1.18 | 21.3 (97%) | 28.8 (32%) | 100%, round 3.3 | 40% | 0.0 |
| merchant | 1.14 | 21.2 (94%) | 28.9 (31%) | 99%, round 6.0 | 42% | 0.0 |
| regionalist | 1.14 | 21.2 (95%) | 29.1 (25%) | 100%, round 4.2 | 41% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.1 | 38% | 0% | 0% | 12% | 1.2 | challenger 70%, pacific 12% |
| speculator | 1.2 | 35% | 0% | 0% | 17% | 0.6 | challenger 63%, pacific 14% |
| consolidator | 1.2 | 94% | 0% | 0% | 16% | 1.5 | challenger 53%, pacific 23% |
| express | 1.1 | 0% | 0% | 0% | 5% | 0.5 | challenger 85%, mountain 5% |
| merchant | 1.1 | 0% | 0% | 0% | 8% | 1.3 | challenger 57%, pacific 20% |
| regionalist | 1.1 | 92% | 0% | 83% | 30% | 1.0 | challenger 46%, pacific 22% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 6.9 | 5.4 | 1% |
