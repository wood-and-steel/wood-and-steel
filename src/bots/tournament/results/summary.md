# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 29.8 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 46% | 40.1 | 35.9 | 18.2 | 28.1 | $14k | $48k | 2.2 | 0.6 | 0.0 | 0.0 |
| speculator | 401 | 10% | 31.7 | 29.1 | 14.8 | 23.4 | $32k | $15k | 5.6 | 1.6 | 0.0 | 0.0 |
| consolidator | 416 | 21% | 35.6 | 31.6 | 15.9 | 26.0 | $25k | $24k | 4.3 | 1.0 | 0.0 | 0.0 |
| express | 388 | 27% | 36.6 | 34.0 | 17.1 | 26.1 | $23k | $40k | 4.2 | 1.2 | 0.1 | 0.0 |
| merchant | 412 | 22% | 36.2 | 33.2 | 17.1 | 29.5 | $16k | $38k | 3.0 | 0.6 | 0.0 | 0.0 |
| regionalist | 402 | 26% | 38.0 | 32.9 | 16.9 | 24.7 | $19k | $20k | 3.3 | 1.0 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.22 | 20.8 (97%) | 29.3 (48%) | 99%, round 5.6 | 44% | 0.0 |
| speculator | 0.96 | 24.0 (90%) | 30.8 (12%) | 100%, round 3.8 | 31% | 0.0 |
| consolidator | 1.07 | 22.6 (94%) | 30.3 (21%) | 100%, round 3.7 | 38% | 0.0 |
| express | 1.15 | 21.7 (96%) | 29.9 (34%) | 100%, round 3.6 | 40% | 0.0 |
| merchant | 1.11 | 21.7 (97%) | 30.1 (28%) | 100%, round 5.0 | 46% | 0.0 |
| regionalist | 1.11 | 21.6 (98%) | 30.4 (24%) | 100%, round 3.6 | 42% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.2 | 44% | 0% | 0% | 16% | 1.2 | challenger 64%, pacific 14% |
| speculator | 1.1 | 53% | 0% | 0% | 15% | 0.6 | challenger 43%, pacific 37% |
| consolidator | 1.2 | 96% | 0% | 0% | 19% | 1.5 | challenger 51%, pacific 24% |
| express | 1.1 | 0% | 0% | 0% | 6% | 0.6 | challenger 46%, pacific 44% |
| merchant | 1.1 | 0% | 0% | 0% | 9% | 1.4 | challenger 35%, pacific 35% |
| regionalist | 1.2 | 93% | 0% | 87% | 34% | 1.0 | challenger 38%, pacific 24% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 6.8 | 5.1 | 0% |

## Money

Per player per game, averaged over the games still being played in that round. Cash and debt are at the end of the round; spent (track, engines, upgrades, railroads) and contract income (delivery payouts before debt service) are during it.

| Round | Games in play | Cash | Debt | Spent | Contract income | Debt service | Borrowed |
|---|---|---|---|---|---|---|---|
| 1 | 100% | $4k | $3k | $11k | $0k | $0k | $3k |
| 5 | 100% | $4k | $16k | $5k | $3k | $0k | $2k |
| 10 | 100% | $5k | $20k | $6k | $6k | $0k | $1k |
| 15 | 100% | $8k | $21k | $7k | $8k | $0k | $0k |
| 20 | 100% | $11k | $22k | $8k | $10k | $1k | $0k |
| 25 | 98% | $17k | $22k | $8k | $11k | $2k | $0k |
| 30 | 55% | $25k | $22k | $7k | $14k | $3k | $0k |
| 35 | 3% | $23k | $23k | $7k | $15k | $3k | $0k |

Totals over a game, per seat:

| Strategy | Spent | Contract income | Debt service | Borrowed | Income per $ spent |
|---|---|---|---|---|---|
| builder | $221k | $260k | $17k | $14k | 1.18 |
| speculator | $192k | $197k | $34k | $33k | 1.02 |
| consolidator | $209k | $222k | $25k | $27k | 1.06 |
| express | $203k | $239k | $31k | $26k | 1.18 |
| merchant | $201k | $233k | $21k | $19k | 1.16 |
| regionalist | $206k | $212k | $16k | $21k | 1.03 |
