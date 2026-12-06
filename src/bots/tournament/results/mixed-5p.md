# Bot tournament

600 games, 5 bots each, seed 2, round limit 80, 6 market contracts at the start. 600 games reached 40 ties from contracts, in 28.3 rounds on average. A fair win rate is 20%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 484 | 42% | 57.7 | 36.1 | 18.0 | 28.3 | $14k | $49k | 2.6 | 0.7 | 0.0 | 0.0 |
| speculator | 516 | 6% | 43.8 | 27.6 | 13.9 | 22.2 | $32k | $15k | 5.2 | 1.6 | 0.0 | 0.0 |
| consolidator | 509 | 12% | 48.5 | 30.1 | 15.1 | 25.2 | $24k | $24k | 4.3 | 1.0 | 0.0 | 0.0 |
| express | 494 | 20% | 51.3 | 32.8 | 16.4 | 25.1 | $24k | $40k | 4.3 | 1.1 | 0.0 | 0.0 |
| merchant | 491 | 24% | 52.1 | 32.7 | 16.7 | 27.9 | $16k | $40k | 3.0 | 0.5 | 0.0 | 0.0 |
| regionalist | 506 | 17% | 51.6 | 31.7 | 16.0 | 23.9 | $18k | $20k | 3.1 | 0.8 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.29 | 19.5 (98%) | 28.4 (48%) | 100%, round 5.9 | 45% | 0.0 |
| speculator | 0.97 | 22.9 (88%) | 29.9 (6%) | 100%, round 3.6 | 27% | 0.0 |
| consolidator | 1.06 | 22.1 (91%) | 28.7 (14%) | 100%, round 3.6 | 37% | 0.0 |
| express | 1.16 | 21.4 (96%) | 28.6 (29%) | 100%, round 3.5 | 39% | 0.0 |
| merchant | 1.16 | 20.7 (96%) | 28.2 (26%) | 99%, round 4.9 | 43% | 0.0 |
| regionalist | 1.12 | 20.9 (96%) | 28.3 (18%) | 99%, round 3.9 | 38% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.2 | 40% | 0% | 0% | 17% | 1.2 | challenger 72%, pacific 11% |
| speculator | 1.1 | 29% | 0% | 0% | 12% | 0.5 | challenger 58%, mikado 15% |
| consolidator | 1.2 | 94% | 0% | 0% | 17% | 1.4 | challenger 51%, pacific 22% |
| express | 1.1 | 0% | 0% | 0% | 5% | 0.4 | challenger 84%, pacific 5% |
| merchant | 1.1 | 0% | 0% | 0% | 8% | 1.1 | challenger 56%, pacific 22% |
| regionalist | 1.1 | 91% | 0% | 84% | 24% | 0.9 | challenger 42%, pacific 26% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.0 | 6.6 | 5.9 | 1% |
