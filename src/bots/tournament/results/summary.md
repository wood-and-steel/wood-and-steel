# Bot tournament

600 games, 4 bots each, seed 2, round limit 80, 3 market contracts at the start. 600 games reached 30 fulfillment ties, in 30.4 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 381 | 14% | 36.2 | 22.6 | 11.8 | 22.1 | $16k | $20k | 2.6 | 3.5 | 0.0 | 0.0 |
| speculator | 401 | 21% | 36.6 | 22.4 | 11.6 | 19.1 | $55k | $19k | 7.2 | 3.6 | 0.7 | 0.0 |
| consolidator | 416 | 28% | 39.1 | 24.3 | 12.4 | 21.8 | $35k | $24k | 5.6 | 3.2 | 0.1 | 0.0 |
| express | 388 | 44% | 41.4 | 26.2 | 13.4 | 20.6 | $35k | $24k | 4.6 | 2.9 | 0.2 | 0.0 |
| merchant | 412 | 20% | 37.0 | 22.9 | 12.0 | 23.1 | $23k | $24k | 4.1 | 3.1 | 0.0 | 0.0 |
| regionalist | 402 | 23% | 38.0 | 23.7 | 12.4 | 20.8 | $25k | $13k | 3.3 | 3.3 | 0.1 | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 0.8 | 7% | 0% | 0% | 5% | 1.0 | consolidation 33%, pacific 20% |
| speculator | 0.9 | 36% | 0% | 1% | 9% | 0.6 | challenger 64%, pacific 12% |
| consolidator | 1.1 | 98% | 0% | 0% | 8% | 1.2 | challenger 41%, pacific 24% |
| express | 0.7 | 0% | 0% | 0% | 2% | 0.5 | challenger 56%, pacific 15% |
| merchant | 0.9 | 0% | 0% | 0% | 1% | 1.1 | consolidation 27%, challenger 24% |
| regionalist | 0.3 | 91% | 0% | 2% | 14% | 0.9 | consolidation 32%, pacific 26% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.5 | 0.2 | 4.2 | 4.2 | 3% |
