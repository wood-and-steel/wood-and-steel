# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 5 market contracts at the start. 600 games reached 40 ties from contracts, in 27.1 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Bankruptcies | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 44% | 41.8 | 35.2 | 17.6 | 26.8 | $42k | $26k | 3.2 | 0.0 | 0.3 | 0.0 | 0.0 |
| speculator | 401 | 14% | 32.2 | 28.6 | 14.6 | 22.2 | $66k | $9k | 6.5 | 0.0 | 0.7 | 0.0 | 0.0 |
| consolidator | 416 | 19% | 35.7 | 30.5 | 15.4 | 24.7 | $58k | $12k | 5.3 | 0.0 | 0.5 | 0.0 | 0.0 |
| express | 388 | 31% | 38.3 | 33.2 | 16.6 | 23.4 | $52k | $19k | 4.6 | 0.0 | 0.5 | 0.0 | 0.0 |
| merchant | 412 | 27% | 38.9 | 32.9 | 16.7 | 26.0 | $45k | $18k | 3.5 | 0.0 | 0.4 | 0.0 | 0.0 |
| regionalist | 402 | 16% | 35.0 | 30.6 | 15.6 | 23.0 | $56k | $12k | 5.2 | 0.0 | 0.5 | 0.0 | 0.0 |

## Pace

Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.

| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |
|---|---|---|---|---|---|---|
| builder | 1.32 | 17.9 (94%) | 26.6 (46%) | 100%, round 3.1 | 76% | 0.0 |
| speculator | 1.06 | 19.7 (86%) | 28.1 (16%) | 100%, round 3.2 | 66% | 0.0 |
| consolidator | 1.13 | 19.4 (88%) | 27.4 (22%) | 100%, round 3.2 | 71% | 0.0 |
| express | 1.23 | 18.5 (92%) | 27.1 (35%) | 100%, round 2.7 | 71% | 0.0 |
| merchant | 1.22 | 18.8 (95%) | 27.5 (30%) | 100%, round 3.1 | 74% | 0.0 |
| regionalist | 1.13 | 19.1 (91%) | 27.1 (20%) | 100%, round 3.2 | 70% | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.4 | 14% | 0% | 61% | 41% | 1.2 | challenger 53%, pacific 19% |
| speculator | 1.2 | 13% | 0% | 36% | 20% | 0.6 | challenger 33%, pacific 24% |
| consolidator | 1.3 | 87% | 0% | 49% | 28% | 1.5 | challenger 33%, pacific 27% |
| express | 1.2 | 3% | 0% | 44% | 24% | 0.4 | challenger 65%, pacific 12% |
| merchant | 1.3 | 9% | 0% | 58% | 33% | 1.2 | challenger 48%, pacific 23% |
| regionalist | 1.5 | 79% | 0% | 81% | 52% | 0.9 | pacific 33%, prairie 23% |

## Commodities Exchanges

Deliveries are of the Exchange's commodity, after the turn it was bought. Win rate is among the seats that bought it.

| Commodity | Bought | Share of games | Round bought | Deliveries after | Win rate |
|---|---|---|---|---|---|
| fruit | 162 | 27% | 25.2 | 0.1 | 53% |
| tourists | 115 | 19% | 19.8 | 0.7 | 22% |
| fish | 72 | 12% | 26.6 | 0.1 | 51% |
| cotton | 63 | 11% | 21.2 | 0.7 | 35% |
| nickel | 51 | 9% | 25.4 | 0.5 | 37% |
| iron ore | 50 | 8% | 25.9 | 0.1 | 48% |
| sheep | 47 | 8% | 25.8 | 0.1 | 49% |
| textiles | 42 | 7% | 21.6 | 0.6 | 24% |
| imports | 36 | 6% | 25.7 | 0.2 | 64% |
| machinery | 36 | 6% | 22.5 | 0.4 | 22% |
| grain | 30 | 5% | 24.7 | 0.3 | 30% |
| cattle | 24 | 4% | 25.1 | 0.3 | 42% |
| coal | 22 | 4% | 25.1 | 0.0 | 45% |
| wood | 18 | 3% | 26.8 | 0.4 | 28% |
| lead | 16 | 3% | 23.9 | 0.3 | 69% |
| wine | 10 | 2% | 25.8 | 0.2 | 60% |
| copper | 2 | 0% | 29.5 | 0.0 | 50% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.2 | 0.1 | 7.2 | 5.3 | 0% |
