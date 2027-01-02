# Contracts — Agent Guide

**Audience:** AI agents changing how contracts are generated or valued, or code that calls those functions (the player app, the bots, the tournament).
**Purpose:** How the app draws Private, Starting and Market contracts and works out what they pay, where each step lives in the code, and what must keep holding when you change it.

The [rulebook](rulebook/Wood%20and%20Steel%20Rulebook.md) says what players see: contracts, the Market, and when contracts are drawn. Everything in this guide happens inside the app, and players never see it. For the names the code uses (Private, Starting, Market, claimed, countdown) see [RULES_AGENT_GUIDE.md](RULES_AGENT_GUIDE.md), Terms in code.

---

## Where it lives

| Function or constant | File | Called by | Does |
|---|---|---|---|
| `generateStartingContract` | `src/Contract.ts` | `generateStartingContract` move (`gameActions.ts`) in setup | [Starting Private Contract](#starting-private-contract) |
| `generatePrivateContractOffers` | `src/Contract.ts` | `PrivateContractOfferSheet.tsx`, bot ports (`hostPorts.ts`, `memoryPorts.ts`) | The offers shown after a private delivery or a discard ([Private contract](#private-contract)) |
| `generatePrivateContractSpec` | `src/Contract.ts` | `generatePrivateContractOffers`, `generatePrivateContract` | One private draw: destination and commodity |
| `generatePrivateContract` | `src/Contract.ts` | `generatePrivateContract` move: a developer tool | One private contract, no offers |
| `drawMarketContract` | `src/stores/marketExpiration.ts` | `fillMarketTableau`, `generateMarketContract` move, expiry and claim replacements | Every market draw: anchor, retries, duplicate check ([Market contract](#market-contract)) |
| `generateMarketContract` | `src/Contract.ts` | `drawMarketContract` only | One market draw for a given anchor |
| `leastServedPlayer`, `marketAccessDistance`, `commodityDistanceFrom` | `src/Contract.ts` | `drawMarketContract`; the tournament's fairness report | Choosing the anchor |
| `newContract` | `src/Contract.ts` | All of the above; `addContract` and `replacePrivateContract` (`gameActions.ts`) | Validates and builds a `Contract` with a unique id |
| `valueOfCity` | `src/Contract.ts` | `weightedRandomCity` | [City value](#city-value-valueofcity), for weighting destinations |
| `moneyValue` | `src/Contract.ts` | `deliveryBreakdown` (`src/rules/finance.ts`), UI, bots | [Dollar value](#dollar-value-moneyvalue) |
| `railroadTieValue` | `src/Contract.ts` | `deliveryTies` (`src/rules/deliveryTies.ts`), which the UI, `contractTies` (`src/utils/ties.ts`), final score and bots use | [Railroad ties](#railroad-tie-value-railroadtievalue) |
| `marketTableauSize` | `src/Contract.ts` | Market fill, bots, tournament | Open market size: players + 1 |
| `STARTING_BONUS_DISTANCE`, `STARTING_BONUS_VALUE` | `src/Contract.ts` | `moneyValue` | The starting contract's $6,000 minimum (3 segments) |
| `cheapestTrackCost` | `src/rules/track.ts` | `moneyValue` | The starting contract's track cost floor |
| `MARKET_EXPIRATION_ROUNDS`, `_START_CHANCE`, `_GUARANTEE_ROUNDS` | `src/Contract.ts` | `advanceMarketExpirations` (`marketExpiration.ts`) | Market countdowns; see the rulebook, [End of the Round](rulebook/Wood%20and%20Steel%20Rulebook.md#end-of-the-round) |
| `monopolyChance` | `src/data/commodities.ts` | `generatePrivateContractSpec` | [Commodities Exchange](#commodities-exchange-monopoly) odds |

The graph searches are `citiesConnectedTo` and `shortestDistance` in `src/utils/graph.js`. Both are breadth-first and count segments (routes) regardless of terrain unless a route filter is passed. Only the starting contract passes one.

What the money from a delivery comes to (engine bonus, Upgraded Stations) is not here: that's `deliveryBreakdown()` in `src/rules/finance.ts`.

---

## Rules to keep

- **Reads `G`, writes nothing.** Generation reads `G`/`ctx` and the static data in `src/data/`. It returns contracts or specs; the moves in `gameActions.ts` add them to `G`. Don't give `Contract.ts` a store import.
- **Active cities aren't the network.** "Near the player" always means near `activeCities` (see [RULES_AGENT_GUIDE.md](RULES_AGENT_GUIDE.md#active-cities)). Never use it to decide what a player may legally do.
- **The current city is the last active city.** A delivery moves its destination to the end of `activeCities` (`toggleContractFulfilled`). A Hub city and an acquired railroad's cities are added just before the last city (`withCitiesActive`), so they don't change it. Only the playtest edit dialog (`setPlayerBoard`) appends, which makes its city the current one; removing the last city there makes the one before it current.
- **Every market draw goes through `drawMarketContract`.** It holds the anchor, the duplicate check and the retries. Don't call `generateMarketContract` (the `Contract.ts` one) directly from new code.
- **No duplicates.** A new market contract never matches the commodity and destination of an active (unfulfilled) contract. Offers shown together never match each other.
- **Ids stay unique.** `newContract` adds a serial to the time in the id, because moves find contracts by id (see the comment in `newContract`, and [BOT_AGENT_GUIDE.md](BOT_AGENT_GUIDE.md), Replay). Build contracts only with `newContract`.
- **Starting contracts carry their starting cities.** `moneyValue` reads `subtype: "starting"` and `startingCities` from the contract, so it needs no game state. Contracts saved before this have no subtype and get no bonus.
- **Randomness.** All of this rolls `Math.random` through `src/utils/random.js` (`weightedRandom`, `randomSetItem`, `randomArrayItem`). Headless bot games seed `Math.random`, so a game depends only on its seed: don't add any other source of variation (the clock, call order across games). Functions that roll and need tests take an injectable `random` (`leastServedPlayer`).

---

## Dollar value (moneyValue)

**$3,000 × the fewest segments from the destination to a city that produces the commodity** (`shortestDistance`, every route counts). 0 if no producer can be reached.

**Starting contract floors:** these apply only to starting contracts, and the highest of them and the usual value counts.

- **Track cost:** at least the cheapest track from either starting city to the destination (`cheapestTrackCost`), at printed prices: Mountain Segments at their doubled price, no parallel surcharge, independent railroads ignored. So a starting contract never pays less than its track costs, unless other players' track makes it dearer.
- **$6,000:** a contract with `type: "private"`, `subtype: "starting"` and `startingCities` is worth at least **$6,000** (`STARTING_BONUS_VALUE`) when the holder's starting city that produces the commodity is **3 or more segments** (`STARTING_BONUS_DISTANCE`) from the destination. If both starting cities produce it, the nearer one counts. If neither does, neither floor applies (a generated starting contract always has one that does).

---

## Railroad tie value (railroadTieValue)

When a contract is fulfilled, the player also earns 1–4 railroad ties, based on the destination's region and the region(s) where the commodity is produced. There are 6 regions: "NW", "NC", "NE", "SW", "SC", "SE". On the map they form a grid of 3 columns and 2 rows. The first letter is the row (North or South), the second the column (West, Central or East).

Cities have a single `region`. Commodities have a `regions` array (e.g. coal has `["NC", "NE", "NW", "SC", "SE"]`), the union of the regions of the cities that produce it. It's stored in `src/data/commodities.ts`, and `commodities.test.ts` checks it matches the cities.

Ties come from this matrix of destination region (row) by commodity region (column):

| Destination \ Commodity | NW | NC | NE | SW | SC | SE |
|-------------------------|----|----|----|----|----|----|
| **NW**                  | 1  | 2  | 3  | 2  | 3  | 4  |
| **NC**                  | 2  | 1  | 2  | 3  | 2  | 3  |
| **NE**                  | 3  | 2  | 1  | 4  | 3  | 2  |
| **SW**                  | 2  | 3  | 4  | 1  | 2  | 3  |
| **SC**                  | 3  | 2  | 3  | 2  | 1  | 2  |
| **SE**                  | 4  | 3  | 2  | 3  | 2  | 1  |

Each value is **1 + rows apart + columns apart** on the grid (NW→NW: 1, NC→SW: 3, NW→SE: 4).

If a commodity is produced in several regions, the **minimum** across them counts: the closest source region. It depends on regions only, not on which city the commodity was actually picked up from.

A player who has the Commodities Exchange for the commodity earns 1 more (`EXCHANGE_DELIVERY_TIES`). That depends on the player at the time, so it isn't in `railroadTieValue`: `deliveryTies()` works it out for an open contract, and `toggleContractFulfilled` records it on the contract as `exchangeTies`. To count what a fulfilled contract earned, use `earnedTies()`.

---

## City value (valueOfCity)

City value weights destination draws: higher value, higher chance (`weightedRandomCity`). Players never see it. Cities start with different values, reflecting the cities that grew historically, and values rise as contracts are fulfilled.

- Base: `2 × (1 + hasCommodities + large + (3 × westCoast))`
  - `hasCommodities`: 1 if the city produces any commodity, else 0
  - `large`: 1 if the city is large, else 0
  - `westCoast`: 1 if the city is on the West Coast, else 0
- Plus `2 ×` the fulfilled contracts with this city as destination
- Plus the fulfilled contracts whose commodity this city produces. This counts for every city that produces the commodity, not only the one it came from: the app doesn't know where it was picked up.

**Hub:** in a private draw for a player with a Hub, the Hub city's weight adds the `valueOfCity` of every city 1 segment from it. Only private draws do this.

---

## $6,000 floor

A commodity meets the floor for a destination when its nearest producing city is **2 or more segments** from the destination, so the contract is worth at least $6,000. That also rules out commodities the destination produces itself. Market contracts always need it; private contracts need it only once the player has fulfilled 3 contracts (private step 4).

The floor is computed two ways that must agree:

- private: `filterCommoditiesByMinDistance`, through each city's `commodities`;
- market: `citiesTooCloseTo`, through each commodity's `cities` (the producers and their neighbors).

They agree as long as `cities` and `commodities` in `src/data/` list the same pairs.

---

## Private contract

`generatePrivateContractOffers` draws offers when a player fulfills a private contract and when they discard and draw a new one ([RULES_AGENT_GUIDE.md](RULES_AGENT_GUIDE.md), Actions). Each offer is one `generatePrivateContractSpec` draw, from the player's **current city** (see Rules to keep).

1. **Choose a direction** from the current city. Weights in code, then odds:
   - Near the **east** coast (`city.nearEastCoast`): N 3, S 3, E 3, W 11 → N 15%, S 15%, E 15%, W 55%
   - Near the **west** coast (`city.nearWestCoast`): N 3, S 3, E 11, W 3 → N 15%, S 15%, E 55%, W 15%
   - Others: N 3, S 3, E 7, W 7 → N 15%, S 15%, E 35%, W 35%

   If no candidate lies in that direction, the opposite direction's candidates are used (`citiesByDirection`). If that's empty too, the draw fails.

2. **Choose a destination** among the active cities and the cities within 2 segments of them that lie in the chosen direction from the current city, except the current city itself. Active cities stay in, so a contract can send a player back to any city on their network, Hub included. Weighted by city value, with the [Hub](#city-value-valueofcity) bonus.

3. **Choose a commodity** among those produced in the active cities or within 1 segment of them, and not produced in the destination. Equal chances.

4. **$6,000 floor:** if the player has fulfilled 3 or more contracts (private and market together, `countFulfilledContracts`), keep only commodities that meet the floor. If that leaves fewer than 2, skip the floor.

5. **Commodities Exchange:** see below.

### Offers

`generatePrivateContractOffers` returns **2 offers, +1 with a Hub, +1 with a Regional Office**.

- **Regional Office offer first:** one draw in which step 3's commodities are instead every commodity whose `regions` include the office's region, wherever it's produced on the map (still not produced in the destination, still subject to step 4). It is drawn once. If it fails, the offer count still includes it, so a regular offer takes its place.
- **The other offers** are drawn up to 50 times in total until there are enough. A draw that matches an earlier offer's commodity and destination is thrown away. Offers aren't checked against the player's held contracts, so an offer can repeat one.
- Fewer offers come back only if 50 draws aren't enough.

### Commodities Exchange (Monopoly)

A player with the `commodities-exchange` upgrade has an `exchangeCommodity`. Until one regular (not Regional Office) offer has been added, each draw passes it to `generatePrivateContractSpec` as `monopolyCommodity`. After step 4:

- If the Exchange commodity is in the pool, it is chosen with its `monopolyChance` (0.4, 0.5 or 0.6 for commodities with up to 4, 5 or 6 producing cities; only those in `MONOPOLY_TIES` have one; `commodities.test.ts` checks this).
- If that roll misses, it is taken out of the pool and the commodity is drawn from the rest.
- If it isn't in the pool, the draw is a normal one.

So at most one offer per draw of offers gets the chance. The rulebook says this should apply only after deliveries near the commodity; the code applies it every time ([RULES_AGENT_GUIDE.md](RULES_AGENT_GUIDE.md), Gaps, ⚑Q13). `monopolyCommodity` and a Regional Office region can't both be passed to one draw.

---

## Starting Private Contract

`generateStartingContract` deals each player's first contract in setup, from their two starting cities. It returns a private contract with `subtype: "starting"` and `startingCities` set, for the [starting floors](#dollar-value-moneyvalue).

1. **Candidates and direction**
   - Candidates are all cities within **2 segments** of either starting city over **non-mountainous** routes, except the starting cities.
   - They're grouped by direction (N, S, E, W) from either starting city. A candidate can be in more than one direction. An empty direction takes the opposite direction's candidates.
   - Choose the direction:
     - No candidate north or south: east or west, 50/50.
     - Otherwise, no candidate east or west: north or south, 50/50.
     - Otherwise: weights N 3, S 3, E 7, W 7 → N 15%, S 15%, E 35%, W 35%.

2. **Choose a commodity** among those produced in either starting city that are **not** produced in every candidate in the chosen direction. Equal chances.

3. **Choose a destination** among the candidates in the chosen direction that don't produce the commodity, weighted by city value (no Hub bonus).

**On failure** (no candidates, or no commodity), it returns `undefined`. The move logs an error and does nothing else: it doesn't retry, and the player is left without a starting contract, and setup can't end. A change to the map or to the starting pairs must leave every pair able to draw one ([STARTING_PAIRS_EXPERIMENT.md](STARTING_PAIRS_EXPERIMENT.md) is the check for starting changes).

---

## Market contract

The open market holds one more contract than there are players (`marketTableauSize()`). How contracts expire and are replaced is in the [rulebook](rulebook/Wood%20and%20Steel%20Rulebook.md#end-of-the-round) and `advanceMarketExpirations` (`marketExpiration.ts`). Each new market contract is aimed at one player, the **anchor**, so that over time every player finds market contracts they can reach. Players don't see this.

### drawMarketContract (`marketExpiration.ts`)

Every market contract comes from here.

1. **Choose the anchor** (`leastServedPlayer`): the player the open market serves worst. For each player, take the fewest segments from any of their active cities to a city that produces the commodity of an open market contract (`marketAccessDistance`). The anchor has the largest distance; no open contracts counts as infinitely far. Ties are broken at random.
   - Every player with active cities counts, including players who can't claim market contracts yet (no Mogul) and players who already hold a claimed one. If no one has active cities, there's no anchor.
   - Only open (unclaimed, unfulfilled) contracts count. A contract that is leaving at this round-end (`leavingIds`) doesn't count toward its own replacement's anchor.
   - When several contracts are drawn at once (filling the market), the anchor is chosen again before each one, counting the ones just drawn.
2. **Draw** with `generateMarketContract(G, anchor)` (below).
3. **No duplicates:** if the draw matches the commodity and destination of any active (unfulfilled) contract, leaving ones included, draw again with the same anchor, up to 50 times. A failed draw (`undefined`) stops at once.

### generateMarketContract (`Contract.ts`)

1. **Destinations:** every city within 2 segments of an active city of any player, but not an active city itself. Active cities are combined into one set first, so a city near several players is one candidate, with its usual weight.

2. **With an anchor that has active cities:**
   - A commodity is valid for a destination if it is produced in the anchor's active cities or within 1 segment of them (`commoditiesNear`) and meets the [$6,000 floor](#6000-floor) for that destination (`citiesTooCloseTo`).
   - Only destinations with at least one valid commodity are drawn, weighted by city value.
   - The commodity is drawn from that destination's valid ones, equal chances.

3. **Fallback**, if there's no anchor or no destination has a valid commodity near the anchor: the same, with commodities produced in or within 1 segment of **any** player's active cities. Again only destinations with at least one valid commodity are drawn. The draw fails only if no destination has one.

The bot tournament (`npm run bots:tournament`) reports market fairness: each seat's access distance, sampled once a round, the gap between the worst- and best-served seats, and how market deliveries are spread across seats. The results before and after anchoring are in `src/bots/tournament/results/market-fairness.md`.

---

## Changing contract generation

1. **Change the code** in `Contract.ts`, or `marketExpiration.ts` for the anchor, duplicates and retries. Numbers players can read in the rulebook (like the $6,000 starting floor) go in named constants.
2. **Tests:** `src/Contract.test.ts` has a block for each function (`generatePrivateContractSpec`, its `monopolyCommodity`, `generatePrivateContractOffers`, `generateMarketContract`, market contract anchoring, `moneyValue`, `generateStartingContract`, `newContract`). Market fill and expiry are in `src/stores/marketContracts.test.ts` and `marketExpiration.test.ts`; the commodity data in `src/data/commodities.test.ts`.
3. **Bots:** bots draw offers through `generatePrivateContractOffers` and value contracts with `moneyValue` and `railroadTieValue`, so most changes reach them without edits. The exception is `likelyOffers` (`src/bots/heuristic/ahead.ts`), which repeats the private draw's ranges, weights and offer count to judge which track to build ahead. Check [BOT_AGENT_GUIDE.md](BOT_AGENT_GUIDE.md), Rule changes, and add a dated line there if their play is affected.
4. **Fairness and balance:** ask the user first, then run `npm run bots:tournament` before and after a change to market or private generation, and compare access gap, delivery spread and win rates (as in `market-fairness.md`).
5. **Rulebook:** if players could notice the change (offer counts, values, ties, the floor), update the [rulebook](rulebook/Wood%20and%20Steel%20Rulebook.md), or record a difference in [EDITOR_NOTES.md](rulebook/EDITOR_NOTES.md) and in RULES_AGENT_GUIDE's Gaps.
6. **This guide:** update the step and the function named in it.
