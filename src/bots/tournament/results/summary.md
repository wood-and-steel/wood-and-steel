# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 3 market contracts at the start. 600 games reached 40 ties from contracts, in 37.1 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 17% | 48.0 | 30.1 | 15.2 | 26.1 | $16k | $30k | 2.7 | 4.2 | 0.1 | 0.0 |
| speculator | 401 | 23% | 47.8 | 30.0 | 15.0 | 22.8 | $56k | $26k | 7.4 | 4.5 | 1.4 | 0.0 |
| consolidator | 416 | 28% | 52.8 | 33.0 | 16.1 | 26.8 | $35k | $37k | 5.7 | 3.9 | 0.1 | 0.0 |
| express | 388 | 38% | 54.0 | 34.6 | 17.1 | 25.3 | $34k | $38k | 4.6 | 3.7 | 0.3 | 0.0 |
| merchant | 412 | 24% | 48.6 | 30.3 | 15.3 | 27.6 | $22k | $35k | 4.2 | 3.9 | 0.1 | 0.0 |
| regionalist | 402 | 20% | 49.3 | 31.0 | 15.6 | 24.5 | $24k | $21k | 3.5 | 4.0 | 0.1 | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.0 | 23% | 0% | 0% | 11% | 1.1 | challenger 38%, consolidation 27% |
| speculator | 1.1 | 53% | 0% | 1% | 16% | 0.8 | challenger 70%, pacific 10% |
| consolidator | 1.2 | 99% | 1% | 0% | 20% | 1.6 | challenger 65%, pacific 12% |
| express | 0.9 | 0% | 0% | 0% | 4% | 0.6 | challenger 71%, pacific 12% |
| merchant | 1.0 | 0% | 0% | 0% | 6% | 1.3 | challenger 43%, consolidation 25% |
| regionalist | 0.5 | 96% | 0% | 4% | 24% | 1.1 | challenger 36%, consolidation 23% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.5 | 0.2 | 5.4 | 5.3 | 1% |
