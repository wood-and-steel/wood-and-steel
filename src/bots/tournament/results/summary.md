# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 28.8 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 43% | 56.0 | 35.1 | 17.7 | 27.5 | $14k | $50k | 2.5 | 0.8 | 0.0 | 0.0 |
| speculator | 401 | 12% | 45.1 | 28.3 | 14.3 | 22.9 | $32k | $18k | 5.8 | 1.6 | 0.0 | 0.0 |
| consolidator | 416 | 18% | 49.6 | 30.8 | 15.5 | 25.6 | $25k | $29k | 4.6 | 1.2 | 0.0 | 0.0 |
| express | 388 | 28% | 52.3 | 33.1 | 16.6 | 25.4 | $24k | $41k | 4.7 | 1.3 | 0.0 | 0.0 |
| merchant | 412 | 28% | 51.5 | 32.1 | 16.5 | 27.2 | $17k | $41k | 3.3 | 0.9 | 0.0 | 0.0 |
| regionalist | 402 | 23% | 52.3 | 31.9 | 16.2 | 23.8 | $19k | $19k | 3.2 | 1.1 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.23 | 20.3 (96%) | 28.8 (42%) | 99%, round 7.2 | 43% | 0.0 |
| speculator | 0.97 | 23.1 (87%) | 29.7 (13%) | 100%, round 3.6 | 30% | 0.0 |
| consolidator | 1.07 | 22.4 (95%) | 28.5 (17%) | 100%, round 3.6 | 39% | 0.0 |
| express | 1.15 | 21.3 (96%) | 28.6 (28%) | 100%, round 3.3 | 40% | 0.0 |
| merchant | 1.12 | 21.2 (92%) | 28.7 (28%) | 99%, round 6.0 | 41% | 0.0 |
| regionalist | 1.11 | 21.1 (94%) | 28.9 (22%) | 100%, round 4.2 | 41% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.1 | 38% | 0% | 0% | 11% | 1.2 | challenger 69%, pacific 12% |
| speculator | 1.2 | 35% | 0% | 0% | 15% | 0.6 | challenger 63%, pacific 14% |
| consolidator | 1.1 | 94% | 0% | 0% | 15% | 1.5 | challenger 52%, pacific 23% |
| express | 1.1 | 0% | 0% | 0% | 5% | 0.4 | challenger 85%, mountain 6% |
| merchant | 1.1 | 0% | 0% | 0% | 7% | 1.2 | challenger 57%, pacific 20% |
| regionalist | 1.1 | 91% | 0% | 81% | 30% | 1.0 | challenger 45%, pacific 23% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 6.7 | 5.4 | 1% |
