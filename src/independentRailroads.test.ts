import { describe, test, expect } from 'vitest';
import { routes } from './data';
import {
  canIndependentRailroadOccupy,
  initializeIndependentRailroads,
  growIndependentRailroads,
  growableRailroadCount,
  MIN_GROWABLE_RAILROADS_AT_START,
  MAX_PLACEMENT_DRAWS,
} from './independentRailroads';
import type { GameContext, GameState } from './stores/gameStore';

const longMountainousRoutes = [...routes.entries()]
  .filter(([, r]) => r.mountainous && r.length >= 4)
  .map(([key]) => key);

function allIndieRouteKeys(G: Pick<GameState, 'independentRailroads'>): string[] {
  return Object.values(G.independentRailroads).flatMap((rr) =>
    rr.routes.map((r) => r.key)
  );
}

describe('canIndependentRailroadOccupy', () => {
  test('rejects mountainous routes of length 4 or more', () => {
    expect(longMountainousRoutes.length).toBeGreaterThan(0);
    for (const key of longMountainousRoutes) {
      expect(canIndependentRailroadOccupy(key)).toBe(false);
    }
  });

  test('allows short mountainous routes and long flat routes', () => {
    expect(canIndependentRailroadOccupy('Boise-Butte')).toBe(true); // mountainous, length 2
    expect(canIndependentRailroadOccupy('Denver-Kansas City')).toBe(true); // flat, length 5
  });
});

describe('independent railroads avoid long mountainous routes', () => {
  test('starting and grown routes are never long and mountainous', () => {
    const forbidden = new Set(longMountainousRoutes);
    for (let game = 0; game < 30; game++) {
      const G: GameState = {
        contracts: [],
        players: [],
        independentRailroads: initializeIndependentRailroads(),
      };
      for (const key of allIndieRouteKeys(G)) expect(forbidden.has(key)).toBe(false);

      for (let round = 1; round <= 15; round++) {
        const ctx = { round } as GameContext;
        growIndependentRailroads(G, ctx);
      }
      for (const key of allIndieRouteKeys(G)) expect(forbidden.has(key)).toBe(false);
    }
  });
});

describe('starting layouts leave room to grow', () => {
  const single = (key: string) => ({ name: key, routes: [{ key, addedInRound: 0 }] });

  test('a cluster where every railroad is next to another can never grow', () => {
    // Game TJNBB's starting layout: every route out of each railroad ends next to another one.
    const keys = [
      'Boise-Salt Lake City',
      'Fargo-Winnipeg',
      'Seattle-Vancouver',
      'Calgary-Spokane',
      'Bismarck-Regina',
    ];
    const railroads = Object.fromEntries(keys.map((k) => [k, single(k)]));
    expect(growableRailroadCount(railroads)).toBe(0);
  });

  test('a lone railroad can grow', () => {
    expect(growableRailroadCount({ 'Fargo-Winnipeg': single('Fargo-Winnipeg') })).toBe(1);
  });

  test('after the draw limit, keeps the layout where the most railroads can grow', () => {
    // Two railroads next to each other: neither can grow. Two far apart: both can.
    const stuck = { 'Fargo-Winnipeg': single('Fargo-Winnipeg'), 'Bismarck-Regina': single('Bismarck-Regina') };
    const best = { 'Fargo-Winnipeg': single('Fargo-Winnipeg'), 'Boise-Butte': single('Boise-Butte') };
    expect(growableRailroadCount(stuck)).toBe(0);
    expect(growableRailroadCount(best)).toBe(2);
    expect(2).toBeLessThan(MIN_GROWABLE_RAILROADS_AT_START);

    let draws = 0;
    const result = initializeIndependentRailroads(() => {
      draws++;
      return draws === 10 ? best : stuck;
    });
    expect(draws).toBe(MAX_PLACEMENT_DRAWS);
    expect(result).toBe(best);
  });

  test('stops at the first layout where enough railroads can grow', () => {
    const lone = (key: string) => ({ [key]: single(key) });
    const good = { ...lone('Fargo-Winnipeg'), ...lone('Boise-Butte'), ...lone('Denver-Kansas City') };
    expect(growableRailroadCount(good)).toBeGreaterThanOrEqual(MIN_GROWABLE_RAILROADS_AT_START);
    let draws = 0;
    const result = initializeIndependentRailroads(() => {
      draws++;
      return good;
    });
    expect(draws).toBe(1);
    expect(result).toBe(good);
  });

  test('new games always start with enough railroads that can grow', () => {
    for (let game = 0; game < 200; game++) {
      const railroads = initializeIndependentRailroads();
      expect(growableRailroadCount(railroads)).toBeGreaterThanOrEqual(MIN_GROWABLE_RAILROADS_AT_START);
    }
  });
});

describe('growth and players\' track', () => {
  const grow = (track: string[]): { taken: string[]; grown: number } => {
    const G = {
      players: [['0', { activeCities: ['Boston', 'Portland ME'], track }]],
      independentRailroads: { Line: { name: 'Line', routes: [{ key: 'Fargo-Winnipeg', addedInRound: 0 }] } },
    } as unknown as GameState;
    for (let round = 1; round <= 15; round++) growIndependentRailroads(G, { round } as GameContext);
    const keys = allIndieRouteKeys(G);
    return { taken: keys.filter((key) => track.includes(key)), grown: keys.length - 1 };
  };

  test('railroads never take a segment a player has built, but still grow around it', () => {
    let grown = 0;
    for (let game = 0; game < 40; game++) {
      const result = grow(['Boston-Portland ME', 'Fargo-Minneapolis', 'Duluth-Winnipeg', 'Regina-Winnipeg']);
      expect(result.taken).toEqual([]);
      grown += result.grown;
    }
    expect(grown).toBeGreaterThan(0);
  });

  test('a railroad with players on every way out stays as it is', () => {
    const waysOut = [...routes.entries()]
      .filter(([key, r]) => key !== 'Fargo-Winnipeg' && r.cities.some((c) => c === 'Fargo' || c === 'Winnipeg'))
      .map(([key]) => key);
    for (let game = 0; game < 10; game++) expect(grow(waysOut).grown).toBe(0);
  });
});
