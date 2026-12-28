# Bot solo benchmark

60 games, 1 bots each, seed 2, round limit 80, 2 market contracts at the start. 60 games reached 40 ties from contracts, in 31.6 rounds on average. A fair win rate is 100%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 9 | 100% | 51.6 | 40.7 | 21.2 | 31.6 | $13k | $43k | 2.0 | 0.0 | 0.0 | 0.0 |
| speculator | 11 | 100% | 53.5 | 40.9 | 21.6 | 32.8 | $28k | $27k | 3.4 | 0.0 | 0.0 | 0.0 |
| consolidator | 4 | 100% | 51.5 | 42.0 | 20.8 | 37.0 | $38k | $8k | 4.3 | 0.0 | 0.0 | 0.0 |
| express | 9 | 100% | 52.2 | 40.6 | 21.6 | 35.2 | $23k | $52k | 3.0 | 0.0 | 0.0 | 0.0 |
| merchant | 18 | 100% | 52.8 | 40.7 | 21.2 | 35.6 | $20k | $39k | 2.7 | 0.1 | 0.0 | 0.0 |
| regionalist | 9 | 100% | 53.4 | 40.9 | 20.7 | 33.2 | $32k | $32k | 3.4 | 0.3 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.36 | 18.9 (100%) | 30.3 (100%) | 100%, round 4.0 | 70% | 0.0 |
| speculator | 1.30 | 20.1 (100%) | 31.8 (100%) | 100%, round 2.9 | 70% | 0.0 |
| consolidator | 1.31 | 20.8 (100%) | 32.3 (100%) | 100%, round 3.3 | 76% | 0.0 |
| express | 1.29 | 19.8 (100%) | 31.7 (100%) | 100%, round 3.7 | 67% | 0.0 |
| merchant | 1.31 | 19.6 (100%) | 31.5 (100%) | 100%, round 4.2 | 78% | 0.0 |
| regionalist | 1.27 | 19.8 (100%) | 32.3 (100%) | 100%, round 3.0 | 75% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.3 | 33% | 0% | 67% | 33% | 2.3 | challenger 78%, consolidation 11% |
| speculator | 1.7 | 82% | 0% | 100% | 73% | 2.2 | challenger 91%, pacific 9% |
| consolidator | 1.8 | 100% | 0% | 0% | 75% | 4.0 | pacific 75%, challenger 25% |
| express | 1.7 | 0% | 0% | 67% | 67% | 2.3 | challenger 78%, pacific 22% |
| merchant | 1.8 | 0% | 0% | 83% | 83% | 2.8 | challenger 67%, pacific 28% |
| regionalist | 2.0 | 100% | 0% | 100% | 100% | 2.7 | challenger 67%, pacific 22% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.0 | 0.2 | 9.8 | 0.0 | 0% |
