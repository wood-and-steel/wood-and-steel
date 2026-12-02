# Bot tournament

60 games, 4 bots each, seed 2, round limit 80, 3 market contracts at the start. 60 games reached 40 ties from contracts, in 30.4 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 41 | 32% | 53.6 | 33.4 | 17.2 | 27.4 | $13k | $34k | 2.0 | 1.1 | 0.0 | 0.0 |
| speculator | 43 | 9% | 43.7 | 27.1 | 13.8 | 21.8 | $38k | $20k | 6.6 | 2.5 | 0.1 | 0.0 |
| consolidator | 43 | 21% | 49.7 | 31.1 | 15.7 | 25.9 | $26k | $23k | 4.9 | 1.2 | 0.0 | 0.0 |
| express | 37 | 30% | 50.5 | 32.8 | 16.0 | 23.4 | $24k | $31k | 3.6 | 1.3 | 0.0 | 0.0 |
| merchant | 39 | 26% | 50.0 | 30.7 | 16.1 | 27.3 | $16k | $32k | 2.8 | 0.8 | 0.0 | 0.0 |
| regionalist | 37 | 35% | 53.8 | 34.1 | 16.9 | 25.8 | $18k | $20k | 2.7 | 1.0 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.08 | 22.5 (98%) | 31.0 (32%) | 100%, round 1.5 | 40% | 0.0 |
| speculator | 0.88 | 24.4 (79%) | 33.3 (9%) | 100%, round 1.5 | 26% | 0.0 |
| consolidator | 1.04 | 22.6 (93%) | 30.5 (19%) | 100%, round 2.2 | 33% | 0.0 |
| express | 1.11 | 21.4 (97%) | 28.8 (32%) | 100%, round 1.0 | 36% | 0.0 |
| merchant | 1.03 | 22.7 (90%) | 30.0 (26%) | 100%, round 1.8 | 39% | 0.0 |
| regionalist | 1.11 | 21.6 (97%) | 30.6 (35%) | 100%, round 1.2 | 39% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.0 | 22% | 0% | 0% | 12% | 1.1 | challenger 51%, prairie 15% |
| speculator | 1.0 | 30% | 0% | 0% | 9% | 0.7 | challenger 53%, mikado 21% |
| consolidator | 1.1 | 93% | 0% | 2% | 9% | 1.8 | challenger 47%, pacific 19% |
| express | 0.9 | 0% | 0% | 0% | 5% | 0.4 | challenger 76%, pacific 8% |
| merchant | 1.1 | 0% | 0% | 0% | 8% | 1.2 | challenger 51%, pacific 15% |
| regionalist | 0.9 | 95% | 0% | 5% | 35% | 1.0 | challenger 51%, mikado 14% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.5 | 0.2 | 5.5 | 5.2 | 1% |
