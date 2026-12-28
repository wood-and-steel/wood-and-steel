import { describe, expect, it } from 'vitest';
import { cities, routes } from '../data';
import { STARTING_CITY_PAIRS } from '../data/startingRoutes';
import {
  buildStateFor,
  destinations,
  networkCities,
  routesTo,
  segmentBetween,
  trackPurchase,
  type BuildState,
} from './network';

/** Red's network in the rulebook's Build Track example: New York – Philadelphia. */
const state = (changes: Partial<BuildState> = {}): BuildState => ({
  track: ['New York-Philadelphia'],
  othersTrack: new Map(),
  railroadTrack: new Set(),
  hubCity: null,
  limit: 2,
  ...changes,
});

const PITTSBURGH = 'Philadelphia-Pittsburgh';
const CLEVELAND = 'Cleveland-Pittsburgh';

const total = (s: BuildState, keys: string[]) => {
  const result = trackPurchase(s, keys);
  if (!result.ok) throw new Error(result.reason);
  return result.total;
};

const reason = (s: BuildState, keys: string[]) => {
  const result = trackPurchase(s, keys);
  return result.ok ? null : result.reason;
};

describe('map data', () => {
  it('finds every segment on the map from either end', () => {
    for (const [key, { cities: [a, b] }] of routes) {
      expect(segmentBetween(a, b)).toBe(key);
      expect(segmentBetween(b, a)).toBe(key);
    }
  });

  it('has a segment for every starting pair', () => {
    for (const [a, b] of STARTING_CITY_PAIRS) {
      expect(routes.get(segmentBetween(a, b)!)?.cities.slice().sort()).toEqual([a, b].sort());
    }
    expect(segmentBetween('Boston', 'Seattle')).toBeUndefined();
  });
});

describe('buildStateFor', () => {
  const player = (track: string[] | undefined, upgrades: string[] = [], hubCity: string | null = null) => ({
    ...(track && { track }),
    upgrades,
    hubCity,
  });

  it("collects other players' and railroads' segments, and the Employment Office's limit", () => {
    const built = buildStateFor(
      [
        ['0', player(['Boston-New York'], ['employment-office'], 'Boston')],
        ['1', player([PITTSBURGH])],
        ['2', player([PITTSBURGH, CLEVELAND])],
      ],
      { 'Iowa Coal': { routes: [{ key: 'Des Moines-Omaha' }] } },
      '0'
    );
    expect(built).toEqual({
      track: ['Boston-New York'],
      othersTrack: new Map([[PITTSBURGH, 2], [CLEVELAND, 1]]),
      railroadTrack: new Set(['Des Moines-Omaha']),
      hubCity: 'Boston',
      limit: 3,
    });
  });

  it("is null when the game doesn't record track, or the player isn't in it", () => {
    expect(buildStateFor([['0', player(undefined)]], {}, '0')).toBeNull();
    expect(buildStateFor([['0', player([])]], {}, '5')).toBeNull();
  });
});

describe('trackPurchase', () => {
  it("matches the rulebook's Build Track example", () => {
    // Blue already has Philadelphia – Pittsburgh, a Mountain Segment.
    const parallel = state({ othersTrack: new Map([[PITTSBURGH, 1]]) });
    expect(total(state(), [PITTSBURGH, CLEVELAND])).toBe(8000);
    expect(total(parallel, [PITTSBURGH, CLEVELAND])).toBe(10000);
    expect(total({ ...parallel, hubCity: 'Philadelphia' }, [PITTSBURGH, CLEVELAND])).toBe(8000);
  });

  it('charges more for the third track on a segment, and refuses a fourth', () => {
    expect(total(state({ othersTrack: new Map([[PITTSBURGH, 2]]) }), [PITTSBURGH])).toBe(10000);
    expect(reason(state({ othersTrack: new Map([[PITTSBURGH, 3]]) }), [PITTSBURGH])).toMatch(/already has 3 tracks/);
  });

  it('puts segments in an order they can be built, whatever order they come in', () => {
    const result = trackPurchase(state(), [CLEVELAND, PITTSBURGH]);
    expect(result.ok && result.segments.map((s) => s.key)).toEqual([PITTSBURGH, CLEVELAND]);
  });

  it('allows two segments in different places, and one between two of your own cities', () => {
    expect(reason(state(), ['Boston-New York', PITTSBURGH])).toBeNull();
    const loop = state({ track: ['New York-Philadelphia', PITTSBURGH, CLEVELAND] });
    expect(total(loop, ['Cleveland-New York'])).toBeGreaterThan(0);
  });

  it('refuses what the rules refuse', () => {
    expect(reason(state(), [])).toMatch(/No segments/);
    expect(reason(state(), [PITTSBURGH, CLEVELAND, 'Boston-New York'])).toMatch(/Only 2/);
    expect(reason(state({ limit: 3 }), [PITTSBURGH, CLEVELAND, 'Boston-New York'])).toBeNull();
    expect(reason(state(), [PITTSBURGH, PITTSBURGH])).toMatch(/twice/);
    expect(reason(state(), ['Boston-Seattle'])).toMatch(/Unknown/);
    expect(reason(state(), ['New York-Philadelphia'])).toMatch(/already yours/);
    expect(reason(state({ railroadTrack: new Set([PITTSBURGH]) }), [PITTSBURGH])).toMatch(/independent railroad/);
    expect(reason(state(), [CLEVELAND])).toMatch(/doesn't connect/);
    expect(reason(state({ track: [] }), [PITTSBURGH])).toMatch(/doesn't connect/);
  });
});

describe('routesTo', () => {
  it('finds each way to a new city, cheapest first, from the network outward', () => {
    const found = routesTo(state(), 'Cleveland');
    expect(found.map((r) => [r.from, r.via, r.cost])).toEqual([
      ['Philadelphia', ['Pittsburgh'], 8000],
      ['New York', ['Syracuse'], 9000],
      ['New York', [], 10000],
    ]);
    expect(found[0].segments.map((s) => s.key)).toEqual([PITTSBURGH, CLEVELAND]);
  });

  it('finds none when the plan is at or over the limit, as it can be after Undo', () => {
    expect(routesTo(state(), 'Chicago', [PITTSBURGH, CLEVELAND])).toEqual([]);
    expect(routesTo(state(), 'Chicago', [PITTSBURGH, CLEVELAND, 'Cleveland-Detroit'])).toEqual([]);
  });

  it("leaves out railroads' segments and counts parallel prices", () => {
    const blocked = state({ railroadTrack: new Set([CLEVELAND]), othersTrack: new Map([['Cleveland-New York', 1]]) });
    expect(routesTo(blocked, 'Cleveland').map((r) => [r.via, r.cost])).toEqual([
      [['Syracuse'], 9000],
      [[], 12000],
    ]);
  });

  it('leaves out segments that already have three tracks', () => {
    const full = state({ othersTrack: new Map([[PITTSBURGH, 3], ['Cleveland-New York', 2]]) });
    expect(routesTo(full, 'Cleveland').map((r) => [r.via, r.cost])).toEqual([
      [['Syracuse'], 9000],
      [[], 14000],
    ]);
  });

  it('puts direct segments first into a city already in the network, even when they cost more', () => {
    const loop = state({ track: ['New York-Philadelphia', PITTSBURGH, CLEVELAND] });
    const found = routesTo(loop, 'Cleveland');
    expect(found[0]).toMatchObject({ from: 'New York', via: [], cost: 10000 });
    expect(found.some((r) => r.cost < 10000)).toBe(true);
  });

  it('counts planned segments as network, and only the segments left', () => {
    expect(routesTo(state(), 'Chicago', [PITTSBURGH])).toEqual([]);
    expect(routesTo(state(), 'Cleveland', [PITTSBURGH])[0]).toMatchObject({ from: 'Pittsburgh', via: [], cost: 2000 });
    expect(routesTo(state(), 'Cleveland', [PITTSBURGH, 'Boston-New York'])).toEqual([]);
  });

  it('only ever offers routes that can be bought, at the price they are bought for', () => {
    const s = state({
      track: ['New York-Philadelphia', PITTSBURGH, CLEVELAND, 'Chicago-Cleveland'],
      othersTrack: new Map([['Chicago-Detroit', 1], ['Cincinnati-Saint Louis', 2], ['Detroit-Toronto', 3]]),
      railroadTrack: new Set(['Des Moines-Omaha']),
      hubCity: 'Chicago',
      limit: 3,
    });
    const network = networkCities(s.track);
    let checked = 0;
    for (const city of cities.keys()) {
      for (const route of routesTo(s, city)) {
        expect(total(s, route.segments.map((x) => x.key))).toBe(route.cost);
        expect(route.via.some((c) => network.has(c))).toBe(false);
        checked++;
      }
    }
    expect(checked).toBeGreaterThan(50);
  });
});

describe('destinations', () => {
  it('lists each reachable city with its distance, lowest price and number of routes', () => {
    const found = new Map(destinations(state()).map((d) => [d.city, d]));
    expect(found.get('Cleveland')).toEqual({
      city: 'Cleveland',
      inNetwork: false,
      distance: 1,
      lowestCost: 8000,
      routeCount: 3,
    });
    expect(found.has('Seattle')).toBe(false);
  });

  it('includes your own cities only when there is a new way into them', () => {
    // From New York – Philadelphia alone, no two segments lead back into the network.
    expect(destinations(state()).filter((d) => d.inNetwork)).toEqual([]);
    const loop = destinations(state({ track: ['New York-Philadelphia', PITTSBURGH, CLEVELAND] }));
    expect(loop.find((d) => d.city === 'Cleveland')).toMatchObject({ inNetwork: true, distance: 1 });
  });

  it('is empty once the plan is full', () => {
    expect(destinations(state(), [PITTSBURGH, CLEVELAND])).toEqual([]);
  });
});
