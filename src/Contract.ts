import { cities, commodities } from "./data";
import type { GameState, GameContext } from "./stores/gameStore";
import { shortestDistance, citiesConnectedTo } from "./utils/graph";
import { cardinalDirection } from "./utils/geo";
import { weightedRandom, randomArrayItem, randomSetItem } from "./utils/random";
import { cheapestTrackCost } from "./rules/track";

/** Contract type: id, destination, commodity, fulfillment, and optional player. */
export interface Contract {
  id: string;
  destinationKey: string;
  commodity: string;
  type: "market" | "private";
  fulfilled: boolean;
  playerID: string | null;
  creationTime: number;
  /** Date.now() when it was fulfilled; absent until then, and on contracts fulfilled before this was recorded. */
  fulfilledTime?: number;
  /** Extra railroad ties it earned from the player's Commodities Exchange when it was fulfilled; absent without any. */
  exchangeTies?: number;
  /** Number of turns the current holder has held it, or null if unassigned. Must be null when playerID is null; may be a non-negative integer when playerID is set. */
  turnsHeld: number | null;
  /** Rounds left before this open market contract leaves the tableau; absent when not expiring. */
  roundsLeft?: number;
  /** Special kind of contract; absent for most. "starting": a player's starting private contract. */
  subtype?: ContractSubtype;
  /** The holder's two starting cities, on a "starting" contract only (see moneyValue). */
  startingCities?: [string, string];
}

/** Values of Contract.subtype. */
export type ContractSubtype = "starting";

/** A starting contract whose starting city with the commodity is this many segments from the destination... */
export const STARTING_BONUS_DISTANCE = 3;
/** ...is worth at least this much. */
export const STARTING_BONUS_VALUE = 6000;

/** Spec for a private contract before it is assigned to a player. */
export interface PrivateContractSpec {
  commodity: string;
  destinationKey: string;
}

/** Valid region codes for commodity filtering. */
const COMMODITY_REGION_CODES = ["NW", "NC", "NE", "SW", "SC", "SE"] as const;
export type CommodityRegionCode = (typeof COMMODITY_REGION_CODES)[number];

/** Options for newContract. */
interface NewContractOptions {
  type?: "market" | "private";
  fulfilled?: boolean;
  playerID?: string | null;
}

/**
 * Create a starting private contract for a given pair of starting cities
 *
 * @param G - Game state object
 * @param activeCitiesKeys - Keys of two starting cities
 * @param playerID - Player who will hold this contract
 * @returns A contract, or undefined if generation fails
 */
export function generateStartingContract(
  G: GameState,
  activeCitiesKeys: [string, string],
  playerID: string
): Contract | undefined {
  if (!Array.isArray(activeCitiesKeys) || activeCitiesKeys.length !== 2) {
    console.error(`generateStartingContract(${activeCitiesKeys}): not an Array(2)`);
    return undefined;
  }

  // Throughout this function, "candidate" is always a city key, for a city being considered as a destination for the contract

  // Get all cities within 2 hops of active (starting) cities without crossing mountains
  const candidates = citiesConnectedTo(activeCitiesKeys, {
    distance: 2,
    routeTestFn: (route: { mountainous?: boolean }) => !route.mountainous,
  });
  const candidatesByDirection = citiesByDirection(activeCitiesKeys, Array.from(candidates));

  // If only two of the directions have cities, choose between those two directions 50/50.
  // If all four directions have cities, choose one of them by these odds: N 15%, S 15%, E 35%, or W 35%
  
  const weightedDirections = new Map<string, number>();

  if (candidatesByDirection.get("north")?.size === 0) {
    weightedDirections.set("east", 1).set("west", 1);
  } else if (candidatesByDirection.get("east")?.size === 0) {
    weightedDirections.set("north", 1).set("south", 1);
  } else {
    weightedDirections.set("north", 3).set("south", 3).set("east", 7).set("west", 7);
  }

  const chosenDirection = weightedRandom(weightedDirections);
  const candidatesInChosenDirection = Array.from(candidatesByDirection.get(chosenDirection) ?? []);
  if (candidatesInChosenDirection.length === 0) {
    return undefined;
  }

  // Choose a commodity at random from those that are:
  //  - not available in every candidate destination city
  //  - available in the starting cities
  //
  // List and count commodities in candidate destinations

  const candidateCountByCommodity = new Map<string, number>();
  candidatesInChosenDirection.forEach((candidate) => {
    const city = cities.get(candidate);
    if (!city) return;
    city.commodities.forEach((commodity) => {
      const prev = candidateCountByCommodity.get(commodity) ?? 0;
      candidateCountByCommodity.set(commodity, prev + 1);
    });
  });

  // Remember which commodities are available in all cities (thus not valid for delivery to this set of cities)
  const commoditiesInEveryCandidate = new Set<string>();
  candidateCountByCommodity.forEach((count, commodity) => {
    if (count === candidatesInChosenDirection.length) commoditiesInEveryCandidate.add(commodity);
  });

  // List all commodities available in active cities and remove the ones available in every potential destination
  const activeCitiesKeysCommodities = new Set<string>();
  activeCitiesKeys.forEach((cityKey) => {
    const city = cities.get(cityKey);
    if (city) city.commodities.forEach((c) => activeCitiesKeysCommodities.add(c));
  });
  const validCommodities = new Set(
    [...activeCitiesKeysCommodities].filter((c) => !commoditiesInEveryCandidate.has(c))
  );

  // Pick a commodity for the contract
  const contractCommodity = randomSetItem(validCommodities);
  if (!contractCommodity) return undefined;

  // Pick the destination, excluding candidates that supply the selected commodity
  const contractCity = weightedRandomCity(
    G,
    candidatesInChosenDirection.filter((candidate) => {
      const city = cities.get(candidate);
      return city && !city.commodities.includes(contractCommodity);
    })
  );
  if (!contractCity) return undefined;

  const contract = newContract(contractCity, contractCommodity, { type: "private", playerID });
  if (!contract) return undefined;
  return { ...contract, subtype: "starting", startingCities: [activeCitiesKeys[0], activeCitiesKeys[1]] };
}

/**
 * Generation of a private contract spec (commodity + destination) for the current player.
 *
 * @param G - Game state object
 * @param ctx - Game context
 * @param commodityRegion - Optional region code of a regional office. If provided, commodity will be from that region.
 * @param monopolyCommodity - Optional Commodities Exchange commodity. If it is in the commodity pool, it is
 *   chosen with its monopolyChance; otherwise the commodity is drawn from the rest of the pool.
 *   Cannot be combined with commodityRegion.
 * @returns A spec with commodity and destinationKey, or undefined
 */
export function generatePrivateContractSpec(
  G: GameState,
  ctx: GameContext,
  commodityRegion?: CommodityRegionCode,
  monopolyCommodity?: string
): PrivateContractSpec | undefined {
  if (commodityRegion !== undefined && monopolyCommodity !== undefined) {
    console.error(
      `generatePrivateContractSpec: commodityRegion (${commodityRegion}) and monopolyCommodity (${monopolyCommodity}) cannot both be given`
    );
    return undefined;
  }

  const player = G.players.find(([id]) => id === ctx.currentPlayer);
  if (!player) {
    console.error(`generatePrivateContractSpec: player ${ctx.currentPlayer} not found`);
    return undefined;
  }
  const activeCitiesKeys = Array.from(player[1].activeCities);
  const currentCityKey = activeCitiesKeys[activeCitiesKeys.length - 1];
  if (!currentCityKey) return undefined;

  // Set odds for direction from currentCityKey, biased away from creating coastal connections
  const weightedDirections = new Map<string, number>([
    ["north", 3],
    ["south", 3],
  ]);
  const currentCity = cities.get(currentCityKey);
  if (!currentCity) return undefined;
  if (currentCity.nearEastCoast) {
    weightedDirections.set("east", 3).set("west", 11);
  } else if (currentCity.nearWestCoast) {
    weightedDirections.set("east", 11).set("west", 3);
  } else {
    weightedDirections.set("east", 7).set("west", 7);
  }

  // Get the active cities and all cities within 2 hops of them, split by direction from the current
  // city (which citiesByDirection leaves out). Active cities stay in, so a contract can send the
  // player to any city already on their network, including their hub.
  const candidatesByDirection = citiesByDirection(
    [currentCityKey],
    Array.from(citiesConnectedTo(activeCitiesKeys, { distance: 2, includeFromCities: true }))
  );

  // Pick a direction and a city
  const chosenDirection = weightedRandom(weightedDirections);
  const candidatesInChosenDirection = Array.from(candidatesByDirection.get(chosenDirection) ?? []);
  if (candidatesInChosenDirection.length === 0) {
    console.error(`generatePrivateContractSpec: no candidates found in chosen direction`);
    return undefined;
  }
  const contractCity = weightedRandomCity(G, candidatesInChosenDirection, player[1].hubCity);
  if (!contractCity) return undefined;

  // Choose a commodity at random from those that are:
  //  - available within 1 hop of active cities (or all commodities in commodityRegion if provided)
  //  - not available in destination city
  const availableCommodities = new Set<string>();
  if (commodityRegion === undefined) {
    const citiesWithinOneHop = Array.from(citiesConnectedTo(
      activeCitiesKeys, 
      { distance: 1, includeFromCities: true }
    ));
    citiesWithinOneHop.forEach((cityKey) => {
      const city = cities.get(cityKey);
      if (city) city.commodities.forEach((c) => availableCommodities.add(c));
    });
  } else {
    commodities.forEach((data, key) => {
      if (data.regions.includes(commodityRegion)) availableCommodities.add(key);
    });
  }
  const destCity = cities.get(contractCity);
  if (destCity) destCity.commodities.forEach((c) => availableCommodities.delete(c));

  // Once a player has fulfilled 3+ contracts, prefer commodities worth at least $6k,
  // but fall back to the unfiltered list if that would leave fewer than 2 choices.
  let commodityPool = availableCommodities;
  if (countFulfilledContracts(G, ctx.currentPlayer) >= 3) {
    const highValueCommodities = filterCommoditiesByMinDistance(
      availableCommodities,
      contractCity,
      2
    );
    if (highValueCommodities.size >= 2) {
      commodityPool = highValueCommodities;
    }
  }

  // A Commodities Exchange commodity in the pool wins with its monopolyChance; otherwise it is
  // left out and the commodity is drawn from the rest of the pool.
  const monopolyChance = monopolyCommodity !== undefined ? commodities.get(monopolyCommodity)?.monopolyChance : undefined;
  if (monopolyCommodity !== undefined && monopolyChance !== undefined && commodityPool.has(monopolyCommodity)) {
    if (Math.random() < monopolyChance) {
      return { commodity: monopolyCommodity, destinationKey: contractCity };
    }
    commodityPool = new Set(commodityPool);
    commodityPool.delete(monopolyCommodity);
  }

  // Pick a commodity for the contract
  const contractCommodity = randomSetItem(commodityPool);
  if (!contractCommodity) return undefined;

  return { commodity: contractCommodity, destinationKey: contractCity };
}

/**
 * Returns unique private contract specs. Deduplicates by commodity|destinationKey;
 * retries generation until the offer count is reached or max attempts reached.
 * Players get 2 offers, plus 1 with a hub city and 1 (from its region) with a regional office.
 * With a Commodities Exchange, the first non-regional offer may use the Exchange's commodity
 * (see generatePrivateContractSpec's monopolyCommodity).
 *
 * @param G - Game state object
 * @param ctx - Game context
 */
export function generatePrivateContractOffers(
  G: GameState,
  ctx: GameContext
): PrivateContractSpec[] {
  const seen = new Set<string>();
  const offers: PrivateContractSpec[] = [];
  const maxAttempts = 50;
  const currentPlayer = G.players.find(([id]) => id === ctx.currentPlayer)?.[1];
  let offerCount: number = 2 + (currentPlayer?.hubCity != null ? 1 : 0);

  // If player has a regional office, generate a contract spec for it first
  if (currentPlayer?.regionalOffice != null) {
    offerCount += 1;
    const spec = generatePrivateContractSpec(G, ctx, currentPlayer.regionalOffice);
    if (spec) {
      offers.push(spec);
      seen.add(`${spec.commodity}|${spec.destinationKey}`);
    }
  }

  // With a Commodities Exchange, pass its commodity until one offer is generated
  let monopolyCommodity =
    currentPlayer?.upgrades.includes("commodities-exchange") && currentPlayer.exchangeCommodity
      ? currentPlayer.exchangeCommodity
      : undefined;

  // Generate remaining specs while avoiding duplicates
  for (let attempts = 0; attempts < maxAttempts && offers.length < offerCount; attempts++) {
    const spec = monopolyCommodity !== undefined
      ? generatePrivateContractSpec(G, ctx, undefined, monopolyCommodity)
      : generatePrivateContractSpec(G, ctx);
    if (!spec) continue;

    const key = `${spec.commodity}|${spec.destinationKey}`;
    if (seen.has(key)) continue;
    seen.add(key);
    offers.push(spec);
    monopolyCommodity = undefined;
  }

  return offers;
}

/**
 * Create a private contract from the given active cities and the starting city
 *
 * @param G - Game state object
 * @param ctx - Game context
 * @returns A contract, or undefined if generation fails
 */
export function generatePrivateContract(
  G: GameState,
  ctx: GameContext
): Contract | undefined {
  const spec = generatePrivateContractSpec(G, ctx);
  if (!spec) return undefined;
  return newContract(spec.destinationKey, spec.commodity, {
    type: "private",
    playerID: ctx.currentPlayer,
  });
}

/** Number of open (unclaimed, unfulfilled) market contracts the tableau holds once filled: one more than the players. */
export function marketTableauSize(playerCount: number): number {
  return playerCount + 1;
}

/** Rounds an open market contract shows once its expiration countdown starts. */
export const MARKET_EXPIRATION_ROUNDS = 5;
/** Chance per market round-end that a new expiration countdown starts (unless guaranteed). */
export const MARKET_EXPIRATION_START_CHANCE = 0.35;
/** After this many market round-ends in a row with no countdown started, one always starts. */
export const MARKET_EXPIRATION_GUARANTEE_ROUNDS = 2;

/**
 * Commodities produced in `cityKeys` or within 1 segment of them.
 */
function commoditiesNear(cityKeys: Iterable<string>): Set<string> {
  const near = new Set<string>();
  citiesConnectedTo([...cityKeys], { distance: 1, includeFromCities: true }).forEach((cityKey: string) => {
    cities.get(cityKey)?.commodities.forEach((c) => near.add(c));
  });
  return near;
}

/**
 * Cities fewer than 2 segments from a city producing `commodity` (the producers and their
 * neighbors): a contract for it to any of these would be worth less than $6k.
 */
function citiesTooCloseTo(commodity: string): Set<string> {
  return citiesConnectedTo(commodities.get(commodity)?.cities ?? [], { distance: 1, includeFromCities: true });
}

/**
 * Create a market contract. Destinations are within 2 segments of the union of every player's
 * active cities (never an active city itself), weighted by city value. With an anchor player, the
 * commodity comes from within 1 segment of the anchor's active cities, and only destinations with
 * such a commodity worth $6k or more are drawn; if there are none (or no anchor), the commodity
 * comes from within 1 segment of any player's active cities.
 *
 * @param G - Game state object
 * @param anchorPlayerID - Player whose nearby commodities to draw from (see leastServedPlayer)
 * @returns A contract, or undefined if generation fails
 */
export function generateMarketContract(G: GameState, anchorPlayerID?: string): Contract | undefined {
  // Collect keys of all active cities, each city once however many players have it
  const activeCitiesSet = new Set<string>();
  G.players.forEach(([, value]) => {
    value.activeCities.forEach((city) => activeCitiesSet.add(city));
  });
  const activeCitiesKeys = [...activeCitiesSet];

  // Cities within 2 hops of active cities (but not an active city)
  const candidatesSet = citiesConnectedTo(activeCitiesKeys, { distance: 2 });

  const anchorCities = G.players.find(([id]) => id === anchorPlayerID)?.[1].activeCities ?? [];
  if (anchorCities.length > 0) {
    // Commodities near the anchor, each paired with the destinations it is worth $6k or more to
    const anchorCommodities = [...commoditiesNear(anchorCities)].map((commodity) => ({
      commodity,
      tooClose: citiesTooCloseTo(commodity),
    }));
    const choicesByDestination = new Map<string, string[]>();
    candidatesSet.forEach((cityKey: string) => {
      const choices = anchorCommodities.filter(({ tooClose }) => !tooClose.has(cityKey)).map(({ commodity }) => commodity);
      if (choices.length > 0) choicesByDestination.set(cityKey, choices);
    });
    const contractCity = weightedRandomCity(G, choicesByDestination.keys());
    if (contractCity) {
      const contractCommodity = randomArrayItem(choicesByDestination.get(contractCity) ?? []);
      if (contractCommodity) return newContract(contractCity, contractCommodity, { type: "market" });
    }
  }

  // No anchor, or nothing near the anchor works: draw from the whole market area. The commodity
  // comes from within 1 segment of any active city and is worth $6k or more (2+ segments) to the
  // destination, so only destinations with at least one such commodity are drawn.
  const nearbyCommodities = [...commoditiesNear(activeCitiesKeys)];
  const choicesByDestination = new Map<string, Set<string>>();
  candidatesSet.forEach((cityKey: string) => {
    const choices = filterCommoditiesByMinDistance(new Set(nearbyCommodities), cityKey, 2);
    if (choices.size > 0) choicesByDestination.set(cityKey, choices);
  });

  const contractCity = weightedRandomCity(G, choicesByDestination.keys());
  if (!contractCity) {
    console.error(`generateMarketContract: no destination has a commodity with distance >= 2`);
    return undefined;
  }

  const contractCommodity = randomSetItem(choicesByDestination.get(contractCity) ?? new Set<string>());
  if (!contractCommodity) return undefined;

  return newContract(contractCity, contractCommodity, { type: "market" });
}

/**
 * Segments from the nearest of `activeCities` to the nearest city producing `commodity`
 * (0 when an active city produces it), or Infinity if none can be reached.
 */
export function commodityDistanceFrom(activeCities: Iterable<string>, commodity: string): number {
  const produces = (c: string) => cities.get(c)?.commodities.includes(commodity) ?? false;
  let best = Infinity;
  for (const cityKey of activeCities) {
    const distance = shortestDistance(cityKey, produces);
    if (distance !== undefined && distance < best) best = distance;
    if (best === 0) break;
  }
  return best;
}

/**
 * How well the open market serves a player: segments from their active cities to the nearest
 * source of any open contract's commodity. Infinity when there are no open contracts.
 */
export function marketAccessDistance(activeCities: Iterable<string>, openContracts: Contract[]): number {
  const cityKeys = [...activeCities];
  const commoditiesOpen = new Set(openContracts.map((c) => c.commodity));
  let best = Infinity;
  for (const commodity of commoditiesOpen) {
    best = Math.min(best, commodityDistanceFrom(cityKeys, commodity));
    if (best === 0) break;
  }
  return best;
}

/**
 * The player the open market serves worst (largest marketAccessDistance), ties broken at random.
 * Every player with active cities counts, whether or not they can claim market contracts yet.
 *
 * @param random - Source of randomness in [0, 1); injectable for tests.
 * @returns A player ID, or undefined if no player has active cities
 */
export function leastServedPlayer(
  G: GameState,
  openContracts: Contract[],
  random: () => number = Math.random
): string | undefined {
  let worst = -1;
  let tied: string[] = [];
  for (const [id, props] of G.players) {
    if (props.activeCities.length === 0) continue;
    const distance = marketAccessDistance(props.activeCities, openContracts);
    if (distance > worst) {
      worst = distance;
      tied = [id];
    } else if (distance === worst) {
      tied.push(id);
    }
  }
  if (tied.length === 0) return undefined;
  return tied[Math.min(Math.floor(random() * tied.length), tied.length - 1)];
}

/**
 * Returns the subset of commodities whose nearest producing city is at least
 * minDistance segments from destinationKey.
 */
function filterCommoditiesByMinDistance(
  candidateCommodities: Set<string>,
  destinationKey: string,
  minDistance: number
): Set<string> {
  const valid = new Set<string>();
  candidateCommodities.forEach((commodity) => {
    const distance = shortestDistance(
      destinationKey,
      (c: string) => cities.get(c)?.commodities.includes(commodity) ?? false
    );
    if (distance !== undefined && distance >= minDistance) {
      valid.add(commodity);
    }
  });
  return valid;
}

/**
 * Counts fulfilled contracts (private or market) held by the given player.
 */
function countFulfilledContracts(G: GameState, playerID: string): number {
  return G.contracts.filter((c) => c.playerID === playerID && c.fulfilled).length;
}

/**
 * The player's fulfilled contracts, most recently fulfilled first. Ones fulfilled before
 * that was recorded come last, newest first.
 */
export function fulfilledContractsNewestFirst(contracts: readonly Contract[], playerID: string): Contract[] {
  return contracts
    .filter((c) => c.playerID === playerID && c.fulfilled)
    .sort(
      (a, b) => (b.fulfilledTime ?? -Infinity) - (a.fulfilledTime ?? -Infinity) || b.creationTime - a.creationTime
    );
}

/**
 * Randomly pick a city, weighted by the relative value of the cities.
 *
 * @param G - Game state object
 * @param cityKeys - Keys of cities to select from (array or Set)
 * @param hubCityKey - If provided and a candidate equals this key, value it as the current player's hub (include connected cities)
 * @returns Key of randomly selected city, or undefined if none
 */
function weightedRandomCity(
  G: GameState,
  cityKeys: Iterable<string>,
  hubCityKey?: string | null
): string | undefined {
  const citiesArr = [...cityKeys];
  if (citiesArr.length === 0) return undefined;
  const weightMap = new Map<string, number>();
  citiesArr.forEach((cityKey) => {
    const v = valueOfCity(G, cityKey, cityKey === hubCityKey ? { isHubCity: true } : {});
    if (v !== undefined) weightMap.set(cityKey, v);
  });
  return weightedRandom(weightMap);
}

// TODO: Import CardinalDirection from utils/geo when that module is migrated to TS
type CardinalDirection = "north" | "east" | "south" | "west";

/**
 * Groups candidates into a Map of cardinal direction buckets. Candidates can appear in more than one bucket if there's
 * more than one origin (from) city. If there are no cities in a direction, the opposite direction's list is copied into it.
 *
 * @param fromCitiesKeys - Keys of origin cities
 * @param candidateCitiesKeys - Keys of candidate cities to bucket
 * @returns Map of cardinal direction (e.g. "north") to sets of candidate city keys
 */
function citiesByDirection(
  fromCitiesKeys: string[],
  candidateCitiesKeys: string[]
): Map<string, Set<string>> {
  const candidatesByDirection = new Map<CardinalDirection, Set<string>>([
    ["north", new Set()],
    ["east", new Set()],
    ["south", new Set()],
    ["west", new Set()],
  ]);
  candidateCitiesKeys.forEach((candidate) => {
    fromCitiesKeys.forEach((activeCity) => {
      if (candidate !== activeCity) {
        const dir = cardinalDirection(activeCity, candidate) as CardinalDirection | undefined;
        if (dir) candidatesByDirection.get(dir)?.add(candidate);
      }
    });
  });

  if (candidatesByDirection.get("north")!.size === 0) {
    candidatesByDirection.set("north", candidatesByDirection.get("south")!);
  } else if (candidatesByDirection.get("south")!.size === 0) {
    candidatesByDirection.set("south", candidatesByDirection.get("north")!);
  }
  if (candidatesByDirection.get("east")!.size === 0) {
    candidatesByDirection.set("east", candidatesByDirection.get("west")!);
  } else if (candidatesByDirection.get("west")!.size === 0) {
    candidatesByDirection.set("west", candidatesByDirection.get("east")!);
  }

  return candidatesByDirection as Map<string, Set<string>>;
}

/** Contracts made by this page or process; part of each contract id (see newContract). */
let contractSerial = 0;

/**
 * Validates parameters and returns a contract object.
 *
 * @param destinationKey - Key of destination city
 * @param commodity - Name of commodity
 * @param options - Optional type ("market" | "private"), fulfilled flag, and playerID
 * @returns Contract object if successful, or undefined if not
 */
export function newContract(
  destinationKey: string,
  commodity: string,
  options: NewContractOptions = {}
): Contract | undefined {
  const { type = "market", fulfilled = false, playerID = null } = options;

  if (typeof destinationKey !== "string" || !cities.get(destinationKey)) {
    console.error(`newContract: "${destinationKey}" is not a city`);
    return undefined;
  }
  if (typeof commodity !== "string" || !commodities.get(commodity)) {
    console.error(`newContract: "${commodity}" is not a commodity`);
    return undefined;
  }
  if (!["market", "private"].includes(type)) {
    console.error(`newContract: "${type}" is not a valid type`);
    return undefined;
  }

  const city = cities.get(destinationKey)!;
  const now = Date.now();
  contractSerial += 1;
  return {
    // The serial keeps ids unique when two contracts for the same commodity and city are made in
    // the same millisecond (e.g. two players' starting contracts in a headless bot game): moves find
    // contracts by id, so a shared id hands one player's delivery to the other's contract.
    id: `${commodity.substring(0, 3)}-${city.id}-${now.toString(16)}-${contractSerial.toString(36)}`,
    destinationKey,
    commodity,
    type,
    fulfilled,
    playerID,
    creationTime: now,
    turnsHeld: null,
  };
}

/**
 * Returns the value of a city (used for weighting random city selection).
 *
 * @param G - Game state object
 * @param cityKey - Key of the city
 * @param options
 * @param options.isHubCity - If true, include the value of each city within 1 hop (default false)
 * @returns Numeric value, or undefined if city not found
 */
export function valueOfCity(
  G: GameState,
  cityKey: string,
  options: { isHubCity?: boolean } = {}
): number | undefined {
  const { isHubCity = false } = options;
  const city = cities.get(cityKey);

  if (city === undefined) {
    console.error(`valueOfCity("${cityKey}"): could not find cityKey)`);
    return undefined;
  }

  let contractsFulfilledHere = 0,
    contractsWithCommoditiesFromHere = 0;

  G.contracts.forEach((contract) => {
    if (contract.fulfilled) {
      contractsFulfilledHere += contract.destinationKey === cityKey ? 1 : 0;
      contractsWithCommoditiesFromHere += city.commodities.includes(contract.commodity) ? 1 : 0;
    }
  });

  let value =
    2 *
      (1 +
        (city.commodities.length > 0 ? 1 : 0) +
        (city.large ? 1 : 0) +
        3 * (city.westCoast ? 1 : 0)) +
    (2 * contractsFulfilledHere) +
    contractsWithCommoditiesFromHere;

  if (isHubCity) {
    const connected = citiesConnectedTo([cityKey], {});
    for (const key of connected) {
      value += valueOfCity(G, key) ?? 0;
    }
  }

  return value;
}

/**
 * Dollar value of this contract if fulfilled.
 * $3,000 per segment of the distance between the destination city and the closest city that provides the commodity.
 * A starting private contract is worth at least the cheapest track from the holder's starting cities to the
 * destination, at printed prices, so it never costs more to build than it pays. It is also worth at least
 * $6,000 when the holder's starting city that supplies the commodity is 3 segments from the destination
 * (the nearer one, if both supply it).
 *
 * @param contract - The contract or spec (needs destinationKey and commodity)
 * @returns Dollar value
 */
export function moneyValue(
  contract: Pick<Contract, "destinationKey" | "commodity"> & { type?: string; subtype?: string; startingCities?: readonly string[] }
): number {
  const value =
    (shortestDistance(contract.destinationKey, (c: string) =>
      cities.get(c)?.commodities.includes(contract.commodity) ?? false
    ) ?? 0) * 3000;
  if (contract.type !== "private" || contract.subtype !== "starting" || !contract.startingCities) return value;

  const suppliers = contract.startingCities.filter((c) => cities.get(c)?.commodities.includes(contract.commodity));
  if (suppliers.length === 0) return value;
  const fromStart = shortestDistance(contract.destinationKey, (c: string) => suppliers.includes(c));
  const bonusValue = fromStart !== undefined && fromStart >= STARTING_BONUS_DISTANCE ? STARTING_BONUS_VALUE : 0;
  const trackCost = cheapestTrackCost(contract.startingCities, contract.destinationKey) ?? 0;
  return Math.max(value, bonusValue, trackCost);
}

/**
 * Railroad tie value of this contract if fulfilled.
 * The value is based on the destination city's region and the closest region that produces the commodity.
 *
 * @param contract - The contract or spec (needs destinationKey and commodity)
 * @returns Railroad tie value (1–4)
 */
export function railroadTieValue(contract: Pick<Contract, "destinationKey" | "commodity">): number {
  const destCity = cities.get(contract.destinationKey);
  const commodityRec = commodities.get(contract.commodity);
  if (!destCity || !commodityRec) return 0;

  const destinationRegion = destCity.region;
  const commodityRegions = commodityRec.regions;

  // Railroad tie value matrix: rows are destination regions, columns are commodity regions. Order: NW, NC, NE, SW, SC, SE
  const regionValues: Record<string, number[]> = {
    NW: [1, 2, 3, 2, 3, 4],
    NC: [2, 1, 2, 3, 2, 3],
    NE: [3, 2, 1, 4, 3, 2],
    SW: [2, 3, 4, 1, 2, 3],
    SC: [3, 2, 3, 2, 1, 2],
    SE: [4, 3, 2, 3, 2, 1],
  };

  const regionOrder = ["NW", "NC", "NE", "SW", "SC", "SE"];

  // Find minimum railroad tie value across all commodity regions
  const values = commodityRegions.map((commodityRegion) => {
    const columnIndex = regionOrder.indexOf(commodityRegion);
    return regionValues[destinationRegion]?.[columnIndex] ?? 0;
  });

  return Math.min(...values);
}
