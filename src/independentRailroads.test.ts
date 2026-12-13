import { describe, test, expect } from 'vitest';
import { routes } from './data';
import {
  canIndependentRailroadOccupy,
  initializeIndependentRailroads,
  growIndependentRailroads,
  growableRailroadCount,
  MIN_GROWABLE_RAILROADS_AT_START,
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

  test('new games always start with enough railroads that can grow', () => {
    for (let game = 0; game < 200; game++) {
      const railroads = initializeIndependentRailroads();
      expect(growableRailroadCount(railroads)).toBeGreaterThanOrEqual(MIN_GROWABLE_RAILROADS_AT_START);
    }
  });
});
