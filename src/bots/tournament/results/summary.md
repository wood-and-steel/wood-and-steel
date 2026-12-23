# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 29.1 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 36% | 39.2 | 35.4 | 17.9 | 28.1 | $15k | $39k | 2.6 | 0.2 | 0.0 | 0.0 |
| speculator | 401 | 13% | 33.9 | 31.4 | 15.7 | 25.4 | $32k | $16k | 4.9 | 0.4 | 0.0 | 0.0 |
| consolidator | 416 | 25% | 37.2 | 33.3 | 16.5 | 27.7 | $25k | $23k | 4.1 | 0.3 | 0.0 | 0.0 |
| express | 388 | 28% | 38.0 | 35.3 | 17.5 | 26.9 | $24k | $36k | 4.0 | 0.3 | 0.0 | 0.0 |
| merchant | 412 | 20% | 36.1 | 33.2 | 17.1 | 29.9 | $16k | $39k | 3.0 | 0.2 | 0.0 | 0.0 |
| regionalist | 402 | 30% | 38.4 | 33.7 | 17.1 | 25.7 | $20k | $18k | 3.3 | 0.2 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.22 | 20.6 (98%) | 29.1 (40%) | 99%, round 5.9 | 66% | 0.0 |
| speculator | 1.08 | 22.0 (96%) | 29.4 (15%) | 100%, round 4.6 | 63% | 0.0 |
| consolidator | 1.15 | 21.5 (99%) | 29.5 (27%) | 100%, round 4.5 | 67% | 0.0 |
| express | 1.22 | 20.7 (99%) | 29.2 (37%) | 100%, round 4.3 | 67% | 0.0 |
| merchant | 1.14 | 20.8 (97%) | 29.1 (25%) | 99%, round 5.6 | 69% | 0.0 |
| regionalist | 1.16 | 20.7 (98%) | 29.5 (29%) | 100%, round 4.2 | 68% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.1 | 40% | 0% | 0% | 12% | 1.1 | challenger 60%, pacific 15% |
| speculator | 1.2 | 46% | 0% | 0% | 17% | 0.6 | challenger 39%, pacific 38% |
| consolidator | 1.2 | 94% | 0% | 0% | 17% | 1.7 | challenger 46%, pacific 26% |
| express | 1.1 | 0% | 0% | 0% | 7% | 0.5 | challenger 51%, pacific 36% |
| merchant | 1.1 | 0% | 0% | 0% | 12% | 1.5 | pacific 41%, challenger 26% |
| regionalist | 1.2 | 94% | 0% | 84% | 32% | 1.0 | pacific 34%, challenger 32% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.2 | 4.5 | 0% |
