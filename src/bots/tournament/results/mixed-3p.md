# Bot tournament

600 games, 3 bots each, seed 2, round limit 80, 4 market contracts at the start. 600 games reached 40 ties from contracts, in 29.2 rounds on average. A fair win rate is 33%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 290 | 49% | 59.2 | 37.0 | 18.6 | 28.6 | $14k | $60k | 2.5 | 0.9 | 0.0 | 0.0 |
| speculator | 288 | 18% | 50.0 | 31.2 | 15.7 | 25.1 | $31k | $25k | 5.6 | 1.1 | 0.0 | 0.0 |
| consolidator | 320 | 26% | 53.5 | 33.2 | 16.5 | 27.8 | $25k | $34k | 4.4 | 1.0 | 0.0 | 0.0 |
| express | 279 | 36% | 56.6 | 35.9 | 18.0 | 27.4 | $23k | $56k | 4.5 | 1.1 | 0.0 | 0.0 |
| merchant | 320 | 35% | 56.4 | 35.0 | 18.0 | 29.3 | $16k | $52k | 3.2 | 0.8 | 0.0 | 0.0 |
| regionalist | 303 | 37% | 58.1 | 35.1 | 17.8 | 26.4 | $19k | $30k | 3.2 | 0.6 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.29 | 20.2 (98%) | 28.8 (55%) | 99%, round 7.0 | 45% | 0.0 |
| speculator | 1.05 | 22.8 (94%) | 30.6 (22%) | 100%, round 3.6 | 34% | 0.0 |
| consolidator | 1.14 | 22.1 (98%) | 29.5 (28%) | 100%, round 3.6 | 43% | 0.0 |
| express | 1.23 | 20.8 (97%) | 29.2 (46%) | 100%, round 3.4 | 43% | 0.0 |
| merchant | 1.20 | 20.9 (97%) | 29.3 (37%) | 100%, round 5.3 | 46% | 0.0 |
| regionalist | 1.20 | 20.6 (99%) | 29.4 (37%) | 100%, round 4.1 | 46% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.1 | 47% | 0% | 0% | 13% | 1.4 | challenger 80%, mikado 7% |
| speculator | 1.3 | 49% | 0% | 0% | 26% | 0.8 | challenger 77%, mikado 7% |
| consolidator | 1.2 | 98% | 0% | 0% | 25% | 1.8 | challenger 61%, pacific 16% |
| express | 1.1 | 0% | 0% | 0% | 8% | 0.6 | challenger 89%, mountain 5% |
| merchant | 1.1 | 0% | 0% | 0% | 11% | 1.5 | challenger 68%, pacific 18% |
| regionalist | 1.3 | 93% | 0% | 90% | 41% | 1.2 | challenger 60%, pacific 17% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.6 | 4.2 | 0% |
