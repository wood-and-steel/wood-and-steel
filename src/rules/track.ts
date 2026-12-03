/**
 * What a Segment of track costs to build (the rulebook, Build Track). Shared by the bots and the
 * board's track-buying pop-up.
 */
import { routes } from '../data';
import {
  HUB_DISCOUNT,
  HUB_DISCOUNT_RANGE,
  MIN_TRACK_COST,
  MOUNTAIN_MULTIPLIER,
  PARALLEL_SURCHARGE,
  baseTrackCost,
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

/** Whether a route gets the Hub discount: either of its cities is the Hub or within range of it. */
export function nearHub(routeKey: string, hubCity: string | null | undefined): boolean {
  const route = routes.get(routeKey);
  if (!route || !hubCity) return false;
  const near = citiesNear(hubCity, HUB_DISCOUNT_RANGE);
  return route.cities.some((city) => near.has(city));
}

/**
 * Price of one Segment: base by length, +$1,000 if parallel, x2 if mountainous, then -$1,000
 * near the builder's Hub.
 */
export function trackPrice(
  routeKey: string,
  { parallel, hubCity }: { parallel: boolean; hubCity?: string | null }
): TrackPrice {
  const route = routes.get(routeKey);
  if (!route) throw new Error(`Unknown route: ${routeKey}`);
  let cost = baseTrackCost(route.length) + (parallel ? PARALLEL_SURCHARGE : 0);
  if (route.mountainous) cost *= MOUNTAIN_MULTIPLIER;
  const hub = nearHub(routeKey, hubCity);
  if (hub) cost = Math.max(MIN_TRACK_COST, cost - HUB_DISCOUNT);
  return { cost, parallel, hub };
}
