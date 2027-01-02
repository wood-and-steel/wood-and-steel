/**
 * The round report (docs/PLAYER_APP_REDESIGN_PLAN.md, Stage 4): written by the end-of-round
 * hook from what changed in the independent railroads and the open market.
 */
import { describe, expect, test } from 'vitest';
import type { Contract } from '../Contract';
import { newPlayerProps } from './playerDefaults';
import type { GameContext, GameState, PlayerProps } from './gameStore';
import { executeTurnOnEnd } from './phaseConfig';
import { reportHasNews, roundReportFrom, snapshotForReport } from './roundReport';

function market(id: string, overrides: Partial<Contract> = {}): Contract {
  return {
    id,
    destinationKey: 'Chicago',
    commodity: 'coal',
    type: 'market',
    fulfilled: false,
    playerID: null,
    creationTime: 0,
    turnsHeld: null,
    ...overrides,
  };
}

function game(overrides: Partial<GameState> = {}): GameState {
  return {
    contracts: [],
    players: [],
    independentRailroads: {
      'Erie Railroad': { name: 'Erie Railroad', routes: [{ key: 'Buffalo-Rochester', addedInRound: 1 }] },
    },
    ...overrides,
  } as GameState;
}

describe('roundReportFrom', () => {
  test('lists the routes each railroad gained, and only railroads that grew', () => {
    const before = snapshotForReport(
      game({
        independentRailroads: {
          'Erie Railroad': { name: 'Erie Railroad', routes: [{ key: 'Pittsburgh-Cleveland', addedInRound: 1 }] },
          'Gulf Line': { name: 'Gulf Line', routes: [{ key: 'Houston-New Orleans', addedInRound: 1 }] },
        },
      })
    );
    const after = game({
      independentRailroads: {
        'Erie Railroad': {
          name: 'Erie Railroad',
          routes: [
            { key: 'Pittsburgh-Cleveland', addedInRound: 1 },
            { key: 'Cleveland-Detroit', addedInRound: 3 },
          ],
        },
        'Gulf Line': { name: 'Gulf Line', routes: [{ key: 'Houston-New Orleans', addedInRound: 1 }] },
        'New Line': { name: 'New Line', routes: [{ key: 'Boise-Butte', addedInRound: 3 }] },
      },
    });
    expect(roundReportFrom(before, after, 3).routesAdded).toEqual({
      'Erie Railroad': ['Cleveland-Detroit'],
      'New Line': ['Boise-Butte'],
    });
  });

  test('lists the open market contracts that left and the ones that replaced them, as copies', () => {
    const before = snapshotForReport(
      game({ contracts: [market('old', { commodity: 'cattle', destinationKey: 'Boston' }), market('stays')] })
    );
    const after = game({
      contracts: [market('new', { commodity: 'wine', destinationKey: 'Denver' }), market('stays'), market('claimed', { playerID: '0' })],
    });
    const report = roundReportFrom(before, after, 4);
    expect(report.round).toBe(4);
    expect(report.marketExpired).toEqual([{ id: 'old', commodity: 'cattle', destinationKey: 'Boston' }]);
    expect(report.marketAdded).toEqual([{ id: 'new', commodity: 'wine', destinationKey: 'Denver' }]);
    expect(reportHasNews(report)).toBe(true);
  });

  test('lists open market contracts entering their last round, which counts as news', () => {
    const before = snapshotForReport(game({ contracts: [market('a', { roundsLeft: 2 }), market('b', { roundsLeft: 1 })] }));
    const after = game({ contracts: [market('a', { roundsLeft: 1, commodity: 'wine' }), market('b', { roundsLeft: 1 })] });
    const report = roundReportFrom(before, after, 5);
    expect(report.marketLastRound).toEqual([{ id: 'a', commodity: 'wine', destinationKey: 'Chicago' }]);
    expect(report.marketExpired).toEqual([]);
    expect(report.marketAdded).toEqual([]);
    expect(reportHasNews(report)).toBe(true);
  });

  test('a round with no changes has no news', () => {
    const G = game({ contracts: [market('a')] });
    expect(reportHasNews(roundReportFrom(snapshotForReport(G), G, 2))).toBe(false);
  });

  test('debt service charged, or due at the end of the next round, counts as news', () => {
    const quiet = { routesAdded: {}, marketExpired: [], marketAdded: [], marketLastRound: [] };
    const news = [3, 4, 5, 6, 7, 8, 9].filter((round) => reportHasNews({ ...quiet, round }));
    expect(news).toEqual([4, 8, 9]);
    expect(reportHasNews({ ...quiet, round: 5, debtService: { '0': { paid: 0, borrowed: 0 } } })).toBe(true);
  });
});

describe('end-of-round hook', () => {
  const ctx = (overrides: Partial<GameContext>): GameContext => ({
    phase: 'play',
    currentPlayer: '1',
    numPlayers: 2,
    playOrder: ['0', '1'],
    playOrderPos: 1,
    turn: 4,
    round: 0,
    ...overrides,
  });

  test('writes the report for the round that ended when the last player ends their turn', () => {
    const G = game({ contracts: [market('a')] });
    const c = ctx({ round: 0 });
    executeTurnOnEnd('play', G, c);
    expect(c.round).toBe(1);
    expect(G.roundReport).toEqual({ round: 0, routesAdded: {}, marketExpired: [], marketAdded: [], marketLastRound: [] });
  });

  test('counts a game saved without a round as round 0, so setup ends with the start-of-game report', () => {
    const G = game();
    const c = ctx({});
    delete (c as Partial<GameContext>).round;
    executeTurnOnEnd('play', G, c);
    expect(c.round).toBe(1);
    expect(G.roundReport?.round).toBe(0);
  });

  test('replaces the report at each round end, and leaves it alone mid-round', () => {
    const G = game();
    executeTurnOnEnd('play', G, ctx({ round: 0 }));
    executeTurnOnEnd('play', G, ctx({ round: 1, playOrderPos: 0, currentPlayer: '0' }));
    expect(G.roundReport?.round).toBe(0);
    executeTurnOnEnd('play', G, ctx({ round: 1 }));
    expect(G.roundReport?.round).toBe(1);
  });
});

describe('debt service at the end of a round', () => {
  const endRound = (round: number, ...players: Partial<PlayerProps>[]) => {
    const G = game({ players: players.map((p, i) => [String(i), { ...newPlayerProps(`P${i}`), ...p }]) });
    const ctx = { phase: 'play', currentPlayer: '1', numPlayers: 2, playOrder: ['0', '1'], playOrderPos: 1, turn: 4, round } as GameContext;
    executeTurnOnEnd('play', G, ctx);
    return { G, player: (id: number) => G.players[id][1] };
  };

  test('is charged once after round 5, then after every round from round 9', () => {
    const charged = Array.from({ length: 12 }, (_, round) => round).filter((round) => {
      const { G, player } = endRound(round, { cash: 9000, debt: 20000 });
      expect(player(0).cash).toBe(G.roundReport!.debtService ? 7000 : 9000);
      return G.roundReport!.debtService !== undefined;
    });
    expect(charged).toEqual([5, 9, 10, 11]);
  });

  test('takes cash from every player, and bankrupts those short of it, who owe the rest until they sell track', () => {
    const { G, player } = endRound(9, { cash: 3000, debt: 30000 }, { cash: 2000, debt: 30000 }, { cash: 0, debt: 60000 }, { cash: 4000, debt: 0 });
    expect(player(0)).toMatchObject({ cash: 0, debt: 30000, bankruptcies: 0 });
    expect(player(1)).toMatchObject({ cash: 0, debt: 30000, bankruptcies: 1 });
    expect(player(2)).toMatchObject({ cash: 0, debt: 60000, bankruptcies: 1 });
    expect(player(3)).toMatchObject({ cash: 4000, debt: 0, bankruptcies: 0 });
    expect(G.roundReport!.debtService).toEqual({
      '0': { paid: 3000, borrowed: 0 },
      '1': { paid: 3000, borrowed: 0, shortfall: 1000 },
      '2': { paid: 6000, borrowed: 0, shortfall: 6000 },
      '3': { paid: 0, borrowed: 0 },
    });
  });

  test('counts each bankruptcy', () => {
    expect(endRound(10, { cash: 0, debt: 30000, bankruptcies: 2 }).player(0).bankruptcies).toBe(3);
  });

  test("puts the shortfall on the debt at once in a game that doesn't record track", () => {
    const { G, player } = endRound(9, { cash: 2000, debt: 60000, track: undefined });
    expect(player(0)).toMatchObject({ cash: 1000, debt: 65000, bankruptcies: 1 });
    expect(G.roundReport!.debtService!['0']).toEqual({ paid: 6000, borrowed: 5000, shortfall: 4000, sold: [] });
  });

  test('isn’t charged when a turn ends mid-round', () => {
    const G = game({ players: [['0', { ...newPlayerProps('Ada'), debt: 20000 }]] });
    executeTurnOnEnd('play', G, { phase: 'play', currentPlayer: '0', numPlayers: 2, playOrder: ['0', '1'], playOrderPos: 0, turn: 4, round: 9 } as GameContext);
    expect(G.players[0][1].cash).toBe(10000);
  });
});
