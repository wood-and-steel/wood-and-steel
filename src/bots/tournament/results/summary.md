# Bot tournament

60 games, 4 bots each, seed 2, round limit 80, 3 market contracts at the start. 60 games reached 40 ties from contracts, in 37.4 rounds on average. A fair win rate is 25%.

| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| builder | 41 | 10% | 45.2 | 28.4 | 14.5 | 25.9 | $16k | $26k | 2.7 | 5.3 | 0.8 | 0.0 |
| speculator | 43 | 28% | 48.9 | 31.0 | 15.7 | 22.8 | $54k | $21k | 7.2 | 4.3 | 0.9 | 0.0 |
| consolidator | 43 | 26% | 52.1 | 32.7 | 15.9 | 25.8 | $36k | $34k | 5.7 | 3.9 | 0.4 | 0.0 |
| express | 37 | 32% | 52.9 | 33.4 | 17.0 | 25.6 | $34k | $45k | 4.3 | 3.8 | 0.3 | 0.0 |
| merchant | 39 | 28% | 51.0 | 31.4 | 15.9 | 27.5 | $21k | $44k | 4.2 | 3.9 | 0.0 | 0.0 |
| regionalist | 37 | 27% | 50.9 | 31.7 | 16.3 | 25.3 | $23k | $23k | 3.1 | 3.4 | 0.0 | 0.0 |

## Purchases

| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |
|---|---|---|---|---|---|---|---|
| builder | 1.0 | 22% | 0% | 0% | 20% | 1.1 | consolidation 39%, challenger 37% |
| speculator | 1.0 | 49% | 0% | 0% | 9% | 0.7 | challenger 65%, mikado 9% |
| consolidator | 1.2 | 98% | 0% | 0% | 21% | 1.5 | challenger 58%, pacific 16% |
| express | 0.9 | 0% | 0% | 0% | 8% | 0.5 | challenger 78%, mikado 8% |
| merchant | 1.1 | 0% | 0% | 0% | 15% | 1.2 | challenger 51%, consolidation 28% |
| regionalist | 0.6 | 97% | 0% | 8% | 22% | 1.2 | challenger 46%, pacific 22% |

## Market fairness

Access is the number of segments from a seat's active cities to the nearest source of an open market contract's commodity, sampled once a round. The gap is the worst-served seat's access minus the best-served seat's.

| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |
|---|---|---|---|---|
| 0.5 | 0.2 | 5.4 | 5.8 | 2% |
