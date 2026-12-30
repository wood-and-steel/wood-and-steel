/**
 * Track beyond the current contracts (docs/BOT_AGENT_GUIDE.md, Track ahead). The app draws private
 * offers near the bot's active cities, so the bot can judge which segments its next contracts are
 * likely to need. Having one already saves the wait to build it, which is worth more than its price
 * when a contract is likely enough to need it.
 */
import { valueOfCity } from '../../Contract';
import { cities } from '../../data';
import type { GameState } from '../../stores/gameStore';
import { trackCost } from '../engine/costs';
import {
  adjacency,
  bfs,
  buildableRoutes,
  citiesWithin,
  independentRouteKeys,
  mapAdjacency,
  routeCities,
  type Adjacency,
} from '../engine/network';
import { MAX_TRACKS_PER_ROUTE } from '../engine/rulesData';
import { engineTypes, playerProps, type BotWorld } from '../engine/world';
import { incomeEstimate, priceOf, roundsLeft } from './invest';
import type { Params } from './params';
import { supplyCities, type DeliveryPlan } from './plans';

/** Private offers name destinations within this many segments of the player's active cities... */
const DESTINATION_RANGE = 2;
/** ...and commodities produced within this many (docs/CONTRACT_AGENT_GUIDE.md, Private contract). */
const COMMODITY_RANGE = 1;
/** Farther than this from the network counts as this far. */
const FARTHEST = 4;
/** Rounds a contract takes longer for each segment it lacks (22,000 contracts in a 600-game tournament). */
export const DELAY_PER_SEGMENT = 0.5;
/** Share of a bot's deliveries that are private contracts, whose offers this predicts (same tournament). */
const PRIVATE_SHARE = 0.55;

/** What a typical delivery earns, bonuses included (223 bot deliveries in four playtest games, December 2026). */
const TYPICAL_PAYMENT = 12000;
const TYPICAL_TIES = 2;

/** What the bot's next private offers are likely to name. */
export interface LikelyOffers {
  /** Chance of each destination. */
  destinations: Map<string, number>;
  /** Commodities, each as likely as the others, and the cities that supply them to the bot (its Railyard too). */
  commodities: Map<string, string[]>;
  /** Offers a draw. */
  count: number;
}

/**
 * The destinations and commodities the app draws private offers from, with its odds. The direction
 * each draw favors is left out: it depends on where the bot delivers next.
 */
export function likelyOffers(world: BotWorld): LikelyOffers {
  const me = playerProps(world);
  const near = (range: number) => new Set((me?.activeCities ?? []).flatMap((city) => [...citiesWithin(city, range)]));
  const G = { contracts: world.contracts } as unknown as GameState;
  // The draw counts a Hub as worth its neighbors too.
  const value = (city: string) => valueOfCity(G, city, { isHubCity: city === me?.hubCity }) ?? 0;
  const weights = [...near(DESTINATION_RANGE)].sort().map((city): [string, number] => [city, value(city)]);
  const total = weights.reduce((sum, [, weight]) => sum + weight, 0);
  const named = new Set([...near(COMMODITY_RANGE)].flatMap((city) => cities.get(city)?.commodities ?? []));
  return {
    destinations: new Map(weights.map(([city, weight]) => [city, weight / Math.max(1, total)])),
    commodities: new Map([...named].sort().map((commodity) => [commodity, supplyCities(world, commodity)])),
    count: 2 + (me?.hubCity ? 1 : 0) + (me?.regionalOffice ? 1 : 0),
  };
}

/** The map without the routes the bot can't build on and doesn't own. */
export function openMap(world: BotWorld): Adjacency {
  const indies = independentRouteKeys(world);
  const keys = new Set([...mapAdjacency().values()].flatMap((edges) => edges.map((edge) => edge.route)));
  return adjacency(
    [...keys].filter((key) => {
      const owners = world.board.track[key] ?? [];
      return owners.includes(world.playerID) || (!indies.has(key) && owners.length < MAX_TRACKS_PER_ROUTE);
    })
  );
}

/** Segments the best offer of the next draw is expected to lack, for a network of these cities. */
export function expectedMissing(offers: LikelyOffers, network: Iterable<string>, open: Adjacency): number {
  const { dist } = bfs(network, open, FARTHEST);
  const missing = (city: string) => dist.get(city) ?? FARTHEST;
  const toDestination = new Array<number>(FARTHEST + 1).fill(0);
  for (const [city, chance] of offers.destinations) toDestination[missing(city)] += chance;
  const toSupplier = new Array<number>(FARTHEST + 1).fill(0);
  for (const suppliers of offers.commodities.values()) {
    toSupplier[Math.min(FARTHEST, ...suppliers.map(missing))] += 1 / offers.commodities.size;
  }
  let expected = 0;
  for (let k = 1; k <= 2 * FARTHEST; k++) {
    let atLeast = 0;
    toDestination.forEach((d, i) => toSupplier.forEach((s, j) => (atLeast += i + j >= k ? d * s : 0)));
    // The best offer lacks at least k segments only if they all do.
    expected += atLeast ** offers.count;
  }
  return expected;
}

/**
 * Up to `room` segments worth building before any contract needs them, best first, for at most
 * `budget` out of the `cash` the bot hasn't set aside for anything else. Each touches the cities in `from` (the network as this build leaves it) and reaches one
 * that isn't in `connected` (those, and the ones the bot's plans will reach). One is worth its price
 * (it would be built later anyway) and the wait it saves, times the chance that some later contract
 * needs it.
 */
export function trackAhead(
  world: BotWorld,
  p: Params,
  best: DeliveryPlan | null,
  {
    from,
    connected = from,
    room,
    budget,
    cash: uncommitted,
  }: { from: Iterable<string>; connected?: Iterable<string>; room: number; budget: number; cash: number }
): string[] {
  const reached = new Set(from);
  const network = new Set(connected);
  const chosen: string[] = [];
  if (room <= 0 || budget <= 0) return chosen;
  const offers = likelyOffers(world);
  const open = openMap(world);
  const { deliveriesPerTurn } = incomeEstimate(world, p, best);
  const draws = deliveriesPerTurn * PRIVATE_SHARE * roundsLeft(world);
  // A round is worth the typical deliveries the bot makes in one: the contracts this track is for
  // aren't the bot's current ones. A contract holds up only the engine working on it.
  const round = deliveriesPerTurn * (TYPICAL_PAYMENT + TYPICAL_TIES * p.tieDollars);
  const wait = (DELAY_PER_SEGMENT * round) / Math.max(1, engineTypes(world).filter(Boolean).length);
  let left = budget;
  let cash = uncommitted;
  while (chosen.length < room) {
    const now = expectedMissing(offers, network, open);
    const [next] = buildableRoutes(world, reached)
      .map((route) => ({ route, cost: trackCost(world, route), city: routeCities(route).find((c) => !network.has(c)) }))
      .filter(({ cost, city }) => city !== undefined && cost <= left)
      .map((option) => {
        const need = Math.min(1, Math.max(0, now - expectedMissing(offers, [...network, option.city!], open)));
        const chance = 1 - (1 - need) ** draws;
        return { ...option, score: chance * (option.cost + wait) - priceOf(option.cost, cash) };
      })
      .filter(({ score }) => score > 0)
      .sort((a, b) => b.score - a.score || a.route.localeCompare(b.route));
    if (!next) break;
    chosen.push(next.route);
    network.add(next.city!);
    reached.add(next.city!);
    left -= next.cost;
    cash -= next.cost;
  }
  return chosen;
}
