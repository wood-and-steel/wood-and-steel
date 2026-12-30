/**
 * A player's rail network and what they can add to it (the rulebook, Build Track): which cities
 * their track touches, the routes to a destination, and whether a set of Segments can be bought
 * and for how much. The Build track sheet and the buyTrack move share these, so the price shown is
 * the price charged. Cash isn't considered here.
 */
import { cities, commodities, routes } from '../data';
import { BUILD_LIMIT, BUILD_LIMIT_EMPLOYMENT_OFFICE, MAX_TRACKS_PER_ROUTE } from './rulesData';
import { trackPrice, type TrackPrice } from './track';

/** The parts of a player these rules read. */
interface TrackOwner {
  track?: readonly string[];
  hubCity: string | null;
  upgrades: readonly string[];
}

/** Everything that decides what one player can build now, and for how much. */
export interface BuildState {
  /** The player's own Segments, as route keys. */
  track: readonly string[];
  /** How many other players have track on each Segment that has any: the player's would be parallel. */
  othersTrack: ReadonlyMap<string, number>;
  /** Segments that belong to independent railroads: nobody may build on them. */
  railroadTrack: ReadonlySet<string>;
  hubCity: string | null;
  /** Segments one Build Track action allows. */
  limit: number;
}

/** Segments one Build Track action allows: 2, or 3 with an Employment Office. */
export function buildLimit(upgrades: readonly string[]): number {
  return upgrades.includes('employment-office') ? BUILD_LIMIT_EMPLOYMENT_OFFICE : BUILD_LIMIT;
}

/**
 * What `playerID` can build from, or null if they aren't in the game or their track isn't
 * recorded (a game started before the app recorded track).
 */
export function buildStateFor(
  players: readonly (readonly [string, TrackOwner])[],
  railroads: Readonly<Record<string, { routes: readonly { key: string }[] }>>,
  playerID: string
): BuildState | null {
  const player = players.find(([id]) => id === playerID)?.[1];
  if (!player?.track) return null;
  const othersTrack = new Map<string, number>();
  for (const [id, { track = [] }] of players) {
    if (id === playerID) continue;
    for (const key of track) othersTrack.set(key, (othersTrack.get(key) ?? 0) + 1);
  }
  return {
    track: player.track,
    othersTrack,
    railroadTrack: new Set(Object.values(railroads).flatMap((railroad) => railroad.routes.map((r) => r.key))),
    hubCity: player.hubCity,
    limit: buildLimit(player.upgrades),
  };
}

/** The key of the Segment joining two neighboring cities, if there is one. */
export function segmentBetween(a: string, b: string): string | undefined {
  return cities.get(a)?.routes.find((key) => routes.get(key)?.cities.includes(b));
}

/** Every city the given Segments touch. */
export function networkCities(track: Iterable<string>): Set<string> {
  const found = new Set<string>();
  for (const key of track) routes.get(key)?.cities.forEach((city) => found.add(city));
  return found;
}

/** How many of the cities that supply a commodity are in a network, and how many there are. */
export function suppliersReached(track: Iterable<string>, commodity: string): { reached: number; total: number } {
  const network = networkCities(track);
  const suppliers = commodities.get(commodity)?.cities ?? [];
  return { reached: suppliers.filter((city) => network.has(city)).length, total: suppliers.length };
}

export interface PricedSegment extends TrackPrice {
  key: string;
}

/** Whether other players' tracks fill a Segment, leaving no room for the player's. */
export function isFull(state: BuildState, key: string): boolean {
  return (state.othersTrack.get(key) ?? 0) >= MAX_TRACKS_PER_ROUTE;
}

/** Whether a Segment is closed to the player: an independent railroad's, or full. */
export function isClosed(state: BuildState, key: string): boolean {
  return state.railroadTrack.has(key) || isFull(state, key);
}

/** What one Segment would cost the player now. */
export function priceSegment(state: BuildState, key: string): PricedSegment {
  return { key, ...trackPrice(key, { othersTracks: state.othersTrack.get(key) ?? 0, hubCity: state.hubCity }) };
}

const totalCost = (segments: readonly PricedSegment[]): number => segments.reduce((sum, s) => sum + s.cost, 0);

/**
 * Puts Segments in an order they can be built, each touching the network or one before it.
 * `stranded` are those that don't connect however they're ordered.
 */
export function buildOrder(state: BuildState, keys: readonly string[]): { ordered: string[]; stranded: string[] } {
  const connected = networkCities(state.track);
  const ordered: string[] = [];
  let stranded = [...keys];
  for (;;) {
    const next = stranded.find((key) => routes.get(key)?.cities.some((city) => connected.has(city)));
    if (next === undefined) return { ordered, stranded };
    ordered.push(next);
    stranded = stranded.filter((key) => key !== next);
    routes.get(next)?.cities.forEach((city) => connected.add(city));
  }
}

export type TrackPurchaseResult =
  | {
      ok: true;
      /** In an order they can be built: each touches the network or one before it. */
      segments: PricedSegment[];
      total: number;
    }
  | { ok: false; reason: string };

/** Checks and prices Segments bought in one Build Track action, given in any order. */
export function trackPurchase(state: BuildState, keys: readonly string[]): TrackPurchaseResult {
  const refuse = (reason: string): TrackPurchaseResult => ({ ok: false, reason });
  if (keys.length === 0) return refuse('No segments chosen');
  if (keys.length > state.limit) return refuse(`Only ${state.limit} segments can be built at once`);
  if (new Set(keys).size !== keys.length) return refuse('A segment is chosen twice');
  for (const key of keys) {
    if (!routes.has(key)) return refuse(`Unknown segment "${key}"`);
    if (state.track.includes(key)) return refuse(`${key} is already yours`);
    if (state.railroadTrack.has(key)) return refuse(`${key} belongs to an independent railroad`);
    if (isFull(state, key)) return refuse(`${key} already has ${MAX_TRACKS_PER_ROUTE} tracks`);
  }

  const { ordered, stranded } = buildOrder(state, keys);
  if (stranded.length > 0) return refuse(`${stranded[0]} doesn't connect to your track`);
  const segments = ordered.map((key) => priceSegment(state, key));
  return { ok: true, segments, total: totalCost(segments) };
}

/** One way to reach a destination from the network. */
export interface RouteOption {
  /** The network city it starts from. */
  from: string;
  /** Cities passed through on the way, in order. */
  via: string[];
  /** The Segments to buy, in order from the network outward. */
  segments: PricedSegment[];
  cost: number;
}

/**
 * Every way to reach `city` with the Segments left in this purchase, after those already
 * `planned`, which count as part of the network. A route stops at the first network city it
 * meets, so it never passes through one. Cheapest first; into a city already in the network,
 * fewer Segments come first, so a direct link isn't buried under cheap detours.
 */
export function routesTo(state: BuildState, city: string, planned: readonly string[] = []): RouteOption[] {
  const taken = new Set([...state.track, ...planned]);
  const network = networkCities(taken);
  const found: RouteOption[] = [];

  // Works back from the destination: `path` and `visited` run from the network end to it.
  const search = (at: string, path: PricedSegment[], visited: string[], left: number): void => {
    if (left <= 0) return; // Below 0 when the plan is over the limit, as it can be after Undo
    for (const key of cities.get(at)?.routes ?? []) {
      if (taken.has(key) || isClosed(state, key)) continue;
      const next = routes.get(key)?.cities.find((c) => c !== at);
      if (next === undefined || visited.includes(next)) continue;
      const segments = [priceSegment(state, key), ...path];
      if (network.has(next)) found.push({ from: next, via: visited.slice(0, -1), segments, cost: totalCost(segments) });
      else search(next, segments, [next, ...visited], left - 1);
    }
  };
  search(city, [], [city], state.limit - planned.length);

  const inNetwork = network.has(city);
  return found.sort(
    (a, b) =>
      (inNetwork ? a.segments.length - b.segments.length : 0) ||
      a.cost - b.cost ||
      a.segments.length - b.segments.length ||
      a.from.localeCompare(b.from) ||
      a.via.join().localeCompare(b.via.join())
  );
}

/** A city the player could build to now. */
export interface Destination {
  city: string;
  /** Already in the network (or planned): its routes are new ways into it. */
  inNetwork: boolean;
  /** Segments in the shortest route. */
  distance: number;
  /** The cheapest route's cost. */
  lowestCost: number;
  routeCount: number;
}

/** Every city with a route to it (see routesTo), in alphabetical order. */
export function destinations(state: BuildState, planned: readonly string[] = []): Destination[] {
  const network = networkCities([...state.track, ...planned]);
  return [...cities.keys()]
    .flatMap((city): Destination[] => {
      const options = routesTo(state, city, planned);
      if (options.length === 0) return [];
      return [
        {
          city,
          inNetwork: network.has(city),
          distance: Math.min(...options.map((o) => o.segments.length)),
          lowestCost: Math.min(...options.map((o) => o.cost)),
          routeCount: options.length,
        },
      ];
    })
    .sort((a, b) => a.city.localeCompare(b.city));
}
