# Bot solo benchmark

60 games, 1 bots each, seed 2, round limit 80, 3 market contracts at the start. 60 games reached 40 ties from contracts, in 30.3 rounds on average. A fair win rate is 100%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 9 | 100% | 67.4 | 40.9 | 20.3 | 31.6 | $12k | $50k | 1.6 | 0.0 | 0.0 | 0.0 |
| speculator | 11 | 100% | 67.3 | 41.2 | 21.2 | 29.3 | $33k | $38k | 5.1 | 0.8 | 0.0 | 0.0 |
| consolidator | 4 | 100% | 64.5 | 41.0 | 19.3 | 29.3 | $20k | $22k | 4.0 | 2.3 | 0.0 | 0.0 |
| express | 9 | 100% | 64.1 | 40.9 | 21.3 | 25.9 | $17k | $101k | 2.8 | 0.1 | 0.0 | 0.0 |
| merchant | 18 | 100% | 67.3 | 41.1 | 21.5 | 31.3 | $15k | $73k | 2.6 | 0.2 | 0.0 | 0.0 |
| regionalist | 9 | 100% | 67.2 | 40.8 | 21.1 | 29.7 | $16k | $51k | 2.2 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.43 | 16.9 (100%) | 28.8 (100%) | 100%, round 1.0 | 61% | 0.0 |
| speculator | 1.30 | 21.5 (100%) | 32.5 (100%) | 100%, round 1.3 | 49% | 0.0 |
| consolidator | 1.25 | 20.0 (100%) | 33.3 (100%) | 100%, round 2.0 | 46% | 0.0 |
| express | 1.42 | 19.3 (100%) | 29.1 (100%) | 100%, round 1.0 | 53% | 0.0 |
| merchant | 1.42 | 18.4 (100%) | 29.3 (100%) | 100%, round 1.8 | 60% | 0.0 |
| regionalist | 1.33 | 19.9 (100%) | 30.9 (100%) | 100%, round 1.0 | 57% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.4 | 22% | 0% | 0% | 44% | 2.7 | challenger 100% |
| speculator | 1.5 | 55% | 0% | 36% | 55% | 1.5 | challenger 100% |
| consolidator | 1.0 | 100% | 0% | 25% | 0% | 2.5 | challenger 75%, mikado 25% |
| express | 1.0 | 0% | 0% | 0% | 0% | 1.0 | challenger 100% |
| merchant | 1.2 | 0% | 0% | 0% | 22% | 2.4 | challenger 67%, mikado 17% |
| regionalist | 1.6 | 100% | 0% | 100% | 78% | 2.1 | challenger 67%, pacific 22% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.0 | 0.1 | 10.6 | 0.0 | 0% |
