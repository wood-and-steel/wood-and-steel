# Bot tournament

60 games, 4 bots each, seed 2, round limit 80, 3 market contracts at the start. 60 games reached 40 ties from contracts, in 31.7 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 41 | 27% | 54.0 | 33.7 | 17.2 | 27.2 | $13k | $29k | 2.0 | 1.1 | 0.0 | 0.0 |
| speculator | 43 | 7% | 43.3 | 27.1 | 13.7 | 21.4 | $36k | $15k | 6.1 | 2.6 | 0.1 | 0.0 |
| consolidator | 43 | 21% | 49.9 | 30.8 | 15.4 | 26.3 | $27k | $24k | 5.0 | 1.3 | 0.2 | 0.0 |
| express | 37 | 38% | 54.0 | 35.0 | 16.9 | 23.8 | $24k | $38k | 3.6 | 1.4 | 0.0 | 0.0 |
| merchant | 39 | 26% | 51.0 | 31.4 | 16.3 | 28.2 | $16k | $34k | 2.9 | 0.8 | 0.1 | 0.0 |
| regionalist | 37 | 35% | 57.8 | 35.7 | 17.8 | 26.2 | $18k | $22k | 2.7 | 1.1 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.05 | 22.6 (93%) | 32.4 (32%) | 100%, round 1.5 | 42% | 0.0 |
| speculator | 0.85 | 24.0 (72%) | 31.7 (7%) | 100%, round 1.5 | 25% | 0.0 |
| consolidator | 0.99 | 24.0 (93%) | 31.3 (21%) | 100%, round 2.2 | 30% | 0.0 |
| express | 1.15 | 21.9 (100%) | 29.5 (38%) | 100%, round 1.0 | 35% | 0.0 |
| merchant | 1.00 | 23.6 (90%) | 32.7 (23%) | 100%, round 1.8 | 40% | 0.0 |
| regionalist | 1.11 | 22.1 (97%) | 33.0 (32%) | 100%, round 1.2 | 41% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.1 | 20% | 0% | 0% | 15% | 1.0 | challenger 46%, pacific 20% |
| speculator | 1.0 | 28% | 0% | 0% | 9% | 0.6 | challenger 47%, mikado 23% |
| consolidator | 1.3 | 95% | 0% | 0% | 26% | 2.0 | challenger 44%, pacific 28% |
| express | 1.0 | 0% | 0% | 0% | 8% | 0.4 | challenger 78%, pacific 14% |
| merchant | 1.1 | 0% | 0% | 0% | 13% | 1.1 | challenger 41%, pacific 23% |
| regionalist | 0.9 | 89% | 0% | 11% | 32% | 1.1 | challenger 57%, pacific 14% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.5 | 0.2 | 5.6 | 5.1 | 1% |
