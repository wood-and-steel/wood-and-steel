# Bot solo benchmark

60 games, 1 bots each, seed 2, round limit 80, 2 market contracts at the start. 60 games reached 40 ties from contracts, in 30.5 rounds on average. A fair win rate is 100%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 9 | 100% | 52.3 | 41.2 | 21.2 | 32.9 | $14k | $43k | 2.0 | 0.0 | 0.0 | 0.0 |
| speculator | 11 | 100% | 53.1 | 41.1 | 21.1 | 34.8 | $35k | $25k | 2.8 | 0.3 | 0.0 | 0.0 |
| consolidator | 4 | 100% | 52.8 | 41.3 | 21.8 | 37.0 | $35k | $37k | 2.5 | 0.3 | 0.0 | 0.0 |
| express | 9 | 100% | 53.3 | 41.0 | 21.8 | 33.3 | $31k | $29k | 2.1 | 0.0 | 0.0 | 0.0 |
| merchant | 18 | 100% | 52.6 | 41.4 | 21.1 | 33.6 | $27k | $30k | 2.1 | 0.2 | 0.0 | 0.0 |
| regionalist | 9 | 100% | 51.7 | 41.1 | 21.3 | 32.7 | $33k | $21k | 2.4 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.39 | 18.9 (100%) | 30.3 (100%) | 100%, round 3.8 | 65% | 0.0 |
| speculator | 1.30 | 19.8 (100%) | 32.0 (100%) | 100%, round 3.0 | 72% | 0.0 |
| consolidator | 1.32 | 19.5 (100%) | 31.3 (100%) | 100%, round 3.3 | 70% | 0.0 |
| express | 1.35 | 19.0 (100%) | 30.4 (100%) | 100%, round 2.9 | 70% | 0.0 |
| merchant | 1.42 | 18.5 (100%) | 29.4 (100%) | 100%, round 3.5 | 77% | 0.0 |
| regionalist | 1.35 | 18.2 (100%) | 30.6 (100%) | 100%, round 2.9 | 74% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.4 | 33% | 0% | 89% | 44% | 2.3 | challenger 78%, consolidation 11% |
| speculator | 1.8 | 64% | 0% | 73% | 82% | 2.5 | challenger 73%, pacific 18% |
| consolidator | 1.8 | 100% | 0% | 75% | 75% | 3.3 | challenger 50%, pacific 50% |
| express | 1.6 | 33% | 0% | 67% | 56% | 2.3 | challenger 100% |
| merchant | 1.6 | 33% | 0% | 61% | 61% | 2.6 | challenger 72%, pacific 17% |
| regionalist | 1.7 | 100% | 0% | 100% | 78% | 2.3 | pacific 44%, challenger 44% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.0 | 0.2 | 10.0 | 0.0 | 0% |
