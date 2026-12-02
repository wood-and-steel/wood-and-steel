# Bot tournament

60 games, 4 bots each, seed 2, round limit 80, 3 market contracts at the start. 60 games reached 40 ties from contracts, in 38.7 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 41 | 17% | 48.5 | 30.8 | 15.9 | 27.2 | $15k | $28k | 2.7 | 3.6 | 0.5 | 0.0 |
| speculator | 43 | 33% | 50.4 | 31.7 | 15.4 | 24.6 | $56k | $21k | 7.3 | 4.6 | 0.4 | 0.0 |
| consolidator | 43 | 37% | 54.0 | 33.8 | 16.6 | 28.3 | $34k | $26k | 5.7 | 3.8 | 0.0 | 0.0 |
| express | 37 | 32% | 53.7 | 33.8 | 16.9 | 26.4 | $32k | $36k | 4.4 | 4.4 | 0.4 | 0.0 |
| merchant | 39 | 13% | 45.6 | 28.3 | 14.6 | 28.8 | $21k | $23k | 4.3 | 4.2 | 0.0 | 0.0 |
| regionalist | 37 | 16% | 48.2 | 30.6 | 15.4 | 25.7 | $23k | $13k | 3.3 | 3.5 | 0.1 | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.0 | 24% | 0% | 0% | 15% | 0.9 | challenger 39%, consolidation 24% |
| speculator | 0.9 | 49% | 0% | 0% | 9% | 0.8 | challenger 79%, mikado 7% |
| consolidator | 1.2 | 100% | 0% | 0% | 21% | 1.8 | challenger 51%, pacific 21% |
| express | 0.8 | 0% | 0% | 0% | 8% | 0.5 | challenger 70%, pacific 14% |
| merchant | 1.0 | 0% | 0% | 0% | 8% | 1.2 | challenger 33%, consolidation 21% |
| regionalist | 0.6 | 95% | 0% | 0% | 24% | 1.1 | prairie 24%, pacific 24% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.5 | 0.2 | 5.3 | 5.3 | 2% |
