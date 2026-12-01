# Bot solo benchmark

60 games, 1 bots each, seed 2, round limit 80, 3 market contracts at the start. 60 games reached 40 ties from contracts, in 32.4 rounds on average. A fair win rate is 100%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 9 | 100% | 68.0 | 40.8 | 20.3 | 31.6 | $12k | $65k | 1.4 | 0.0 | 0.0 | 0.0 |
| speculator | 11 | 100% | 67.5 | 41.6 | 21.3 | 28.5 | $30k | $36k | 5.1 | 1.1 | 0.0 | 0.0 |
| consolidator | 4 | 100% | 64.0 | 41.0 | 20.0 | 29.0 | $20k | $38k | 4.0 | 1.8 | 0.0 | 0.0 |
| express | 9 | 100% | 64.6 | 41.0 | 20.8 | 27.6 | $18k | $98k | 2.8 | 0.7 | 0.0 | 0.0 |
| merchant | 18 | 100% | 65.2 | 41.4 | 21.5 | 31.4 | $15k | $78k | 2.6 | 0.5 | 0.1 | 0.0 |
| regionalist | 9 | 100% | 70.0 | 41.4 | 21.6 | 32.3 | $17k | $47k | 2.3 | 0.8 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.35 | 18.7 (100%) | 30.4 (100%) | 100%, round 1.0 | 64% | 0.0 |
| speculator | 1.21 | 22.9 (100%) | 35.3 (100%) | 100%, round 1.3 | 47% | 0.0 |
| consolidator | 1.25 | 20.5 (100%) | 33.0 (100%) | 100%, round 2.0 | 45% | 0.0 |
| express | 1.34 | 19.9 (100%) | 31.2 (100%) | 100%, round 1.0 | 50% | 0.0 |
| merchant | 1.33 | 20.1 (100%) | 31.6 (100%) | 100%, round 1.8 | 56% | 0.0 |
| regionalist | 1.26 | 21.9 (100%) | 33.3 (100%) | 100%, round 1.0 | 51% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.6 | 22% | 0% | 0% | 56% | 2.3 | challenger 100% |
| speculator | 1.5 | 55% | 0% | 27% | 45% | 1.5 | challenger 91%, mikado 9% |
| consolidator | 1.0 | 100% | 0% | 0% | 0% | 2.5 | challenger 75%, mikado 25% |
| express | 1.0 | 0% | 0% | 0% | 0% | 0.9 | challenger 100% |
| merchant | 1.2 | 0% | 0% | 0% | 17% | 2.4 | challenger 67%, pacific 17% |
| regionalist | 1.6 | 100% | 0% | 100% | 78% | 2.4 | challenger 78%, pacific 22% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.0 | 0.1 | 10.7 | 0.0 | 0% |
