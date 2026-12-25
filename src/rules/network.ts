/**
 * A player's rail network and what they can add to it (the rulebook, Build Track): which cities
 * their track touches, the routes to a destination, and whether a set of Segments can be bought
 * and for how much. The Buy track sheet and the buyTrack move share these, so the price shown is
 * the price charged. Cash isn't considered here.
 */
import { cities, routes } from '../data';
import { BUILD_LIMIT, BUILD_LIMIT_EMPLOYMENT_OFFICE } from './rulesData';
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
  /** Segments any other player has track on: the player's would be parallel. */
  othersTrack: ReadonlySet<string>;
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
  return {
    track: player.track,
    othersTrack: new Set(players.filter(([id]) => id !== playerID).flatMap(([, p]) => p.track ?? [])),
    railroadTrack: new Set(Object.values(railroads).flatMap((railroad) => railroad.routes.map((r) => r.key))),
    hubCity: player.hubCity,
    limit: buildLimit(player.upgrades),
  };
}

/** Each city's Segments, from `routes`: the lists in `cities` have drifted from it. */
const segmentsByCity = new Map<string, string[]>([...cities.keys()].map((city) => [city, []]));
routes.forEach((route, key) => route.cities.forEach((city) => segmentsByCity.get(city)?.push(key)));

/** The key of the Segment joining two neighboring cities, if there is one. */
export function segmentBetween(a: string, b: string): string | undefined {
  return segmentsByCity.get(a)?.find((key) => routes.get(key)?.cities.includes(b));
}

/** Every city the given Segments touch. */
export function networkCities(track: Iterable<string>): Set<string> {
  const found = new Set<string>();
  for (const key of track) routes.get(key)?.cities.forEach((city) => found.add(city));
  return found;
}

export interface PricedSegment extends TrackPrice {
  key: string;
}

function priced(state: BuildState, key: string): PricedSegment {
  return { key, ...trackPrice(key, { parallel: state.othersTrack.has(key), hubCity: state.hubCity }) };
}

const totalCost = (segments: readonly PricedSegment[]): number => segments.reduce((sum, s) => sum + s.cost, 0);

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
  }

  const connected = networkCities(state.track);
  const ordered: string[] = [];
  let waiting = [...keys];
  while (waiting.length > 0) {
    const next = waiting.find((key) => routes.get(key)!.cities.some((city) => connected.has(city)));
    if (next === undefined) return refuse(`${waiting[0]} doesn't connect to your track`);
    ordered.push(next);
    waiting = waiting.filter((key) => key !== next);
    routes.get(next)!.cities.forEach((city) => connected.add(city));
  }
  const segments = ordered.map((key) => priced(state, key));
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
    if (left === 0) return;
    for (const key of segmentsByCity.get(at) ?? []) {
      if (taken.has(key) || state.railroadTrack.has(key)) continue;
      const next = routes.get(key)?.cities.find((c) => c !== at);
      if (next === undefined || visited.includes(next)) continue;
      const segments = [priced(state, key), ...path];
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
