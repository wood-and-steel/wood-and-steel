# Contract generation

This document summarizes the contract generation routines implemented in [Contract.ts](../src/Contract.ts).

## Dollar value (moneyValue)

For all contract types, the cash reward when fulfilled is:

**$3,000 × (shortest number of segments from a city that provides the commodity to the destination city)**

The distance is computed by breadth-first search on the route graph.

## Railroad tie value (railroadTieValue)

When a contract is fulfilled, the player also earns 1–4 railroad ties based on the destination region and the region(s) where the commodity is produced. There are 6 regions: "NW", "NC", "NE", "SW", "SC", "SE". On the map, these form a 3-column, 2-row grid. The first character of the region indicates the North or South row; the second indicates the West, Central, or East column.

Cities have a single `region`. Commodities have a `regions` array (e.g., coal has `["NC", "NE", "NW", "SC", "SE"]`). This array is pre-generated in the commodities data and is the union of the regions of the cities that provide that commodity.

The railroad tie value comes from a 6×6 matrix of destination region (row) vs. commodity source region (column):

| Destination \ Commodity | NW | NC | NE | SW | SC | SE |
|-------------------------|----|----|----|----|----|----|
| **NW**                  | 1  | 2  | 3  | 2  | 3  | 4  |
| **NC**                  | 2  | 1  | 2  | 3  | 2  | 3  |
| **NE**                  | 3  | 2  | 1  | 4  | 3  | 2  |
| **SW**                  | 2  | 3  | 4  | 1  | 2  | 3  |
| **SC**                  | 3  | 2  | 3  | 2  | 1  | 2  |
| **SE**                  | 4  | 3  | 2  | 3  | 2  | 1  |

Each value is **1 + rows apart + columns apart** on the grid (NW→NW: 1, NC→SW: 3, NW→SE: 4).

If a commodity is produced in multiple regions, the **minimum** value across those regions is used (representing the closest viable source region).

---

## City value (valueOfCity)

City value weights destination selection (higher value = higher chance). Players never see it. Cities start with different values, reflecting the cities that grew historically, and values rise as contracts are fulfilled.

Formula:

- Base: `2 × (1 + hasCommodities + large + (3 × westCoast))`  
  - `hasCommodities`: 1 if the city has any commodities, else 0  
  - `large`: 1 if the city is large, else 0  
  - `westCoast`: 1 if the city is on the West Coast, else 0  
- Plus `2 × contractsFulfilledHere` (fulfilled contracts with this city as destination)  
- Plus `contractsWithCommoditiesFromHere` (fulfilled contracts whose commodity is produced in this city)

When the city is the current player's hub, its selection weight also includes the sum of `valueOfCity` for each city within 1 segment (used when weighting private contract destination choice).

---

## $6,000 floor

A commodity meets the floor for a destination when its nearest producing city is at least 2 segments from the destination, so the contract is worth at least $6,000. Market contracts always require it; private contracts require it only once a player has 3 fulfilled contracts (step 4 below).

---

## Private contract

Private contracts are offered to a player just after they fulfill a prior private contract, or when they discard one. The logic uses the **current city**, the last city in their active cities, as the origin for direction selection. Fulfilling any contract moves its destination to the end of the list, so the current city is where the player last delivered (or a starting city, before any delivery).

1. **Choose direction** from the current city using these odds. If there are no cities in the selected direction, the opposite direction is used instead.
   - Cities near the **east** coast (city.nearEastCoast == true): N 15%, S 15%, E 15%, W 55%
   - Cities near the **west** coast (city.nearWestCoast == true): N 15%, S 15%, E 55%, W 15%
   - All other cities: N 15%, S 15%, E 35%, W 35%

2. **Select destination city**: The player's active cities and the cities within 2 segments of them, in the chosen direction, except the current city. Weighted by city value. The player's hub city's weight includes the value of cities within 1 segment (it can't be drawn while it is the current city).

3. **Select commodity**: Produced in the player's active cities or cities within 1 segment of them, and not produced in the destination city. Chosen at random with equal probability.

4. **$6,000 floor**: If the current player has 3 or more fulfilled contracts (private or market, combined), the commodity must meet the floor. If that would leave fewer than 2 eligible commodities, the floor is skipped.

**Offers**: The player chooses from 2 offers, plus 1 with a hub, plus 1 with a regional office. The regional-office offer is generated first; its commodity pool in step 3 is instead every commodity whose `regions` include the office's region, wherever on the map it is produced (still excluding the destination's commodities, and still subject to step 4). Offers never duplicate each other's commodity and destination (up to 50 attempts), but are not checked against the player's active contracts.

---

## Starting private contract

Starting contracts are a special kind of private contract given to players during setup.

1. **Candidate destination cities**
   - From the two starting cities, collect all cities within **2 segments** (excluding the starting cities themselves), where those segments are **not** mountainous routes.
   - Group candidates by cardinal direction (N, S, E, W) from either starting city; a candidate may appear in multiple directions.
   - Choose direction:
     - If there are candidates **neither north nor south**: choose between east and west, 50/50.
     - Otherwise, if there are candidates **neither east nor west**: choose between north and south, 50/50.
     - Otherwise: N 15%, S 15%, E 35%, W 35%.
   - If there are no cities in the chosen direction, use the opposite direction instead.

2. **Choose commodity**
   - Commodities present in either starting city that are **not** available in every candidate in the chosen direction.
   - One chosen at random, equal probability.

3. **Choose destination city**
   - Remove candidates that produce the chosen commodity.
   - From the remaining candidates, choose one weighted by city value (higher value = higher chance).

---

## Market contract

The open market holds one more contract than there are players (`marketTableauSize()`); how they expire and are replaced is in the [rulebook](rulebook/Wood%20and%20Steel%20Rulebook.md#end-of-the-round). Each new market contract is aimed at one player, the **anchor**, so that over time every player finds market contracts they can reach. Players don't see this.

1. **Choose the anchor**: the player the open market serves worst. For each player, take the shortest distance (in segments) from any of their active cities to a city that produces the commodity of an open market contract; the anchor is the player with the largest distance (no open contracts counts as infinitely far). Ties are broken at random. Every player with active cities counts (if none has any, there is no anchor), including players who can't claim market contracts yet (no Mogul) and players who already hold a claimed one. Only open (unclaimed) contracts count, and a contract that is expiring this round-end doesn't count toward the replacement drawn for it. When several contracts are drawn at once (opening the market), the anchor is chosen again before each one, counting the ones just drawn.

2. **Select destination city**: Within 2 segments of any active city (of any player), but **not** an active city itself. Active cities are combined into one set first, so a city near several players is one candidate, with its usual weight. Selection weighted by city value. Only destinations for which step 3 has at least one valid commodity are candidates.

3. **Select commodity**
   - Must be produced in the anchor's active cities or cities within 1 segment of them.
   - Must meet the [$6,000 floor](#6000-floor) (which also rules out commodities produced in the destination).
   - Chosen at random with equal probability among valid commodities.

4. **Fallback**: if no destination has a valid commodity from near the anchor (or there is no anchor), the destination is drawn first from every city in step 2's area (within 2 segments of an active city, not itself active), without step 2's valid-commodity filter, then the commodity from those produced in or within 1 segment of **any** player's active cities, still meeting the floor. If that destination has no valid commodity, the draw fails.

A new contract never duplicates the commodity and destination of an active (unfulfilled) contract; generation is retried up to 50 times with the same anchor, but stops at the first failed draw.

The bot tournament (`npm run bots:tournament`) reports market fairness: each seat's access distance, sampled once a round, the gap between the worst- and best-served seats, and how market deliveries are spread across seats.
