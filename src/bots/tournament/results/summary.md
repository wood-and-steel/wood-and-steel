# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 27.1 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 45% | 41.8 | 35.1 | 17.6 | 26.8 | $42k | $26k | 3.2 | 0.3 | 0.0 | 0.0 |
| speculator | 401 | 14% | 32.4 | 28.7 | 14.6 | 22.2 | $66k | $9k | 6.3 | 0.7 | 0.0 | 0.0 |
| consolidator | 416 | 19% | 35.7 | 30.5 | 15.4 | 24.7 | $58k | $12k | 5.3 | 0.4 | 0.0 | 0.0 |
| express | 388 | 31% | 38.3 | 33.2 | 16.5 | 23.4 | $51k | $19k | 4.5 | 0.5 | 0.0 | 0.0 |
| merchant | 412 | 26% | 38.8 | 32.9 | 16.7 | 26.0 | $45k | $18k | 3.5 | 0.4 | 0.0 | 0.0 |
| regionalist | 402 | 16% | 34.9 | 30.5 | 15.6 | 23.0 | $56k | $12k | 5.1 | 0.5 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.32 | 17.9 (94%) | 26.5 (46%) | 100%, round 3.1 | 76% | 0.0 |
| speculator | 1.06 | 19.6 (86%) | 27.9 (16%) | 100%, round 3.2 | 67% | 0.0 |
| consolidator | 1.13 | 19.4 (88%) | 27.3 (23%) | 100%, round 3.2 | 71% | 0.0 |
| express | 1.23 | 18.5 (92%) | 27.1 (35%) | 100%, round 2.7 | 72% | 0.0 |
| merchant | 1.22 | 18.7 (95%) | 27.5 (29%) | 100%, round 3.1 | 74% | 0.0 |
| regionalist | 1.13 | 19.1 (91%) | 27.2 (20%) | 100%, round 3.2 | 70% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.4 | 13% | 0% | 60% | 41% | 1.2 | challenger 54%, pacific 18% |
| speculator | 1.2 | 13% | 0% | 38% | 22% | 0.6 | challenger 33%, pacific 23% |
| consolidator | 1.3 | 87% | 0% | 50% | 29% | 1.5 | challenger 33%, pacific 27% |
| express | 1.3 | 3% | 0% | 44% | 25% | 0.4 | challenger 65%, pacific 12% |
| merchant | 1.3 | 10% | 0% | 58% | 33% | 1.2 | challenger 48%, pacific 24% |
| regionalist | 1.5 | 79% | 0% | 81% | 52% | 1.0 | pacific 33%, prairie 23% |

## Commodities Exchanges

Deliveries are of the Exchange's commodity, after the turn it was bought. Win rate is among the seats that bought it.

| Commodity | Bought | Share of games | Round bought | Deliveries after | Win rate |
|---|---|---|---|---|---|
| fruit | 168 | 28% | 25.3 | 0.1 | 51% |
| tourists | 114 | 19% | 19.9 | 0.7 | 23% |
| fish | 71 | 12% | 26.7 | 0.1 | 51% |
| cotton | 62 | 10% | 21.2 | 0.7 | 34% |
| iron ore | 55 | 9% | 26.0 | 0.1 | 44% |
| nickel | 49 | 8% | 25.2 | 0.5 | 37% |
| sheep | 48 | 8% | 25.7 | 0.1 | 50% |
| textiles | 42 | 7% | 21.6 | 0.6 | 24% |
| imports | 39 | 7% | 25.9 | 0.2 | 56% |
| machinery | 36 | 6% | 22.6 | 0.4 | 22% |
| grain | 29 | 5% | 24.7 | 0.3 | 28% |
| coal | 24 | 4% | 25.3 | 0.0 | 50% |
| cattle | 22 | 4% | 25.1 | 0.3 | 41% |
| wood | 19 | 3% | 27.0 | 0.4 | 32% |
| lead | 15 | 3% | 24.8 | 0.1 | 60% |
| wine | 10 | 2% | 25.8 | 0.2 | 60% |
| copper | 2 | 0% | 29.5 | 0.0 | 50% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.2 | 5.3 | 0% |
