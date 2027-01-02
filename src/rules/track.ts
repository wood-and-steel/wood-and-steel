/**
 * What a Segment of track costs to build (the rulebook, Build Track). Shared by the bots and the
 * board's track-buying pop-up.
 */
import { cities, routes } from '../data';
import {
  HUB_DISCOUNT,
  HUB_DISCOUNT_RANGE,
  MIN_TRACK_COST,
  MOUNTAIN_MULTIPLIER,
  baseTrackCost,
  parallelSurcharge,
} from './rulesData';

export interface TrackPrice {
  cost: number;
  /** The parallel surcharge applies. */
  parallel: boolean;
  /** The Hub discount applies. */
  hub: boolean;
}

/** Cities within `steps` Segments of `city` on the map, including it. */
function citiesNear(city: string, steps: number): Set<string> {
  const near = new Set([city]);
  let frontier = [city];
  for (let step = 0; step < steps && frontier.length > 0; step++) {
    const next: string[] = [];
    for (const [, route] of routes) {
      const [a, b] = route.cities;
      for (const [from, to] of [[a, b], [b, a]]) {
        if (frontier.includes(from) && !near.has(to)) {
          near.add(to);
          next.push(to);
        }
      }
    }
    frontier = next;
  }
  return near;
}

/** A Segment's printed price: by length, doubled if mountainous. What a bankrupt player sells it for. */
export function printedTrackPrice(routeKey: string): number {
  return trackPrice(routeKey, { othersTracks: 0 }).cost;
}

/** Whether a route gets the Hub discount: either of its cities is the Hub or within range of it. */
export function nearHub(routeKey: string, hubCity: string | null | undefined): boolean {
  const route = routes.get(routeKey);
  if (!route || !hubCity) return false;
  const near = citiesNear(hubCity, HUB_DISCOUNT_RANGE);
  return route.cities.some((city) => near.has(city));
}

/**
 * Price of one Segment: base by length, plus the parallel surcharge (+$1,000 for the second track,
 * +$2,000 for the third), x2 if mountainous, then -$1,000 near the builder's Hub. `othersTracks` is
 * how many other players have track on it. Whether there's room to build isn't checked here.
 */
export function trackPrice(
  routeKey: string,
  { othersTracks, hubCity }: { othersTracks: number; hubCity?: string | null }
): TrackPrice {
  const route = routes.get(routeKey);
  if (!route) throw new Error(`Unknown route: ${routeKey}`);
  let cost = baseTrackCost(route.length) + parallelSurcharge(othersTracks);
  if (route.mountainous) cost *= MOUNTAIN_MULTIPLIER;
  const hub = nearHub(routeKey, hubCity);
  if (hub) cost = Math.max(MIN_TRACK_COST, cost - HUB_DISCOUNT);
  return { cost, parallel: othersTracks > 0, hub };
}

/**
 * The least it costs to build track from any of `from` to `to`, at printed prices: no parallel
 * surcharge or Hub discount, and independent railroads ignored. 0 if `to` is one of `from`;
 * undefined if it can't be reached. Depends only on the map, so results are kept.
 */
export function cheapestTrackCost(from: readonly string[], to: string): number | undefined {
  const cacheKey = [...from, to].join('|');
  if (cheapestCosts.has(cacheKey)) return cheapestCosts.get(cacheKey);

  // Dijkstra: repeatedly settle the cheapest city not yet settled
  const costs = new Map(from.map((city) => [city, 0]));
  const settled = new Set<string>();
  for (;;) {
    let at: string | undefined;
    for (const [city, cost] of costs) {
      if (!settled.has(city) && (at === undefined || cost < costs.get(at)!)) at = city;
    }
    if (at === undefined || at === to) break;
    settled.add(at);
    for (const key of cities.get(at)?.routes ?? []) {
      const next = routes.get(key)?.cities.find((city) => city !== at);
      if (next === undefined) continue;
      const cost = costs.get(at)! + printedTrackPrice(key);
      if (cost < (costs.get(next) ?? Infinity)) costs.set(next, cost);
    }
  }
  const result = costs.get(to);
  cheapestCosts.set(cacheKey, result);
  return result;
}

const cheapestCosts = new Map<string, number | undefined>();
