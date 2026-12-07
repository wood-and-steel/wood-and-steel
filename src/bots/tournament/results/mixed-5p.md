# Bot tournament

600 games, 5 bots each, seed 2, round limit 80, 6 market contracts at the start. 600 games reached 40 ties from contracts, in 28.3 rounds on average. A fair win rate is 20%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 484 | 42% | 57.7 | 36.1 | 18.0 | 28.4 | $14k | $49k | 2.6 | 0.7 | 0.0 | 0.0 |
| speculator | 516 | 6% | 44.3 | 27.9 | 14.0 | 22.4 | $32k | $15k | 5.2 | 1.6 | 0.0 | 0.0 |
| consolidator | 509 | 12% | 48.6 | 30.3 | 15.2 | 25.2 | $24k | $24k | 4.3 | 1.0 | 0.0 | 0.0 |
| express | 494 | 20% | 51.5 | 32.9 | 16.5 | 25.2 | $24k | $40k | 4.3 | 1.1 | 0.0 | 0.0 |
| merchant | 491 | 24% | 52.5 | 32.9 | 16.8 | 28.1 | $16k | $40k | 3.0 | 0.6 | 0.0 | 0.0 |
| regionalist | 506 | 17% | 52.1 | 32.0 | 16.2 | 24.1 | $18k | $20k | 3.1 | 0.8 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.28 | 19.6 (98%) | 28.3 (48%) | 100%, round 5.9 | 45% | 0.0 |
| speculator | 0.98 | 22.8 (89%) | 29.8 (6%) | 100%, round 3.6 | 28% | 0.0 |
| consolidator | 1.07 | 22.1 (92%) | 28.5 (13%) | 100%, round 3.7 | 37% | 0.0 |
| express | 1.16 | 21.4 (97%) | 28.6 (29%) | 100%, round 3.5 | 39% | 0.0 |
| merchant | 1.17 | 20.8 (96%) | 28.2 (26%) | 100%, round 4.9 | 43% | 0.0 |
| regionalist | 1.13 | 20.9 (97%) | 28.3 (18%) | 100%, round 3.9 | 39% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.2 | 40% | 0% | 0% | 17% | 1.1 | challenger 72%, pacific 11% |
| speculator | 1.1 | 29% | 0% | 0% | 12% | 0.5 | challenger 59%, mikado 16% |
| consolidator | 1.2 | 94% | 0% | 0% | 17% | 1.4 | challenger 52%, pacific 21% |
| express | 1.1 | 0% | 0% | 0% | 6% | 0.4 | challenger 84%, pacific 5% |
| merchant | 1.1 | 0% | 0% | 0% | 8% | 1.1 | challenger 57%, pacific 21% |
| regionalist | 1.1 | 92% | 0% | 85% | 25% | 0.9 | challenger 42%, pacific 26% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.0 | 6.6 | 5.8 | 0% |
