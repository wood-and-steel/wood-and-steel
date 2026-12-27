import { describe, expect, test } from 'vitest';
import type { GameContext, GameState } from '../../stores/gameStore';
import { createBotRecord } from '../state/botStates';
import { applyBoardOp, normalizeBoardState } from '../../board/boardOps';
import { westCoastOpen } from '../heuristic/endgame';
import { applyAction } from './actions';
import { ownedRoutes } from './network';
import { buildWorld } from './world';
import { startingPlayerBoard } from '../../stores/playerDefaults';

const G = {
  contracts: [],
  players: [
    ['0', { ...startingPlayerBoard(), name: 'Avery 🤖', activeCities: ['Boston', 'Portland ME'], hubCity: null, regionalOffice: null }],
    ['1', { ...startingPlayerBoard(), name: 'Ben', activeCities: ['Norfolk', 'Raleigh'], hubCity: null, regionalOffice: null }],
  ],
  independentRailroads: {},
} as unknown as GameState;
const ctx = { phase: 'play', currentPlayer: '0', numPlayers: 2, playOrder: ['0', '1'], playOrderPos: 0, turn: 2, round: 1 } as GameContext;
const bot = createBotRecord({ name: 'Avery', strategy: 'builder' }, 1);

describe('buildWorld', () => {
  test('seeds the board from G when there is no board row yet, as the board would', () => {
    const world = buildWorld({ G, ctx, board: null, bot, playerID: '0' });
    expect(world.board.track).toEqual({ 'Boston-Portland ME': ['0'], 'Norfolk-Raleigh': ['1'] });
    expect(world.board.engines['0']).toEqual([null, null]);
    expect(world).toMatchObject({ phase: 'play', round: 1, turn: 2, currentPlayer: '0' });
  });

  test('normalizes a stored board and copies inputs', () => {
    const board = { version: 2, seeded: true, track: { 'Boston-New York': ['0'] }, engines: {}, railyards: {}, seenIndependentRailroads: {} };
    const world = buildWorld({ G, ctx, board, bot, playerID: '0' });
    world.board.track['Boston-New York'].push('1');
    world.players[0][1].activeCities.push('Chicago');
    expect(board.track['Boston-New York']).toEqual(['0']);
    expect((G.players[0][1] as { activeCities: string[] }).activeCities).toEqual(['Boston', 'Portland ME']);
  });

  test('takes track from G, not from the board, in games that record it', () => {
    const recorded = {
      ...G,
      players: [
        ['0', { ...G.players[0][1], track: ['Boston-Portland ME', 'Boston-New York'] }],
        ['1', { ...G.players[1][1], track: ['Norfolk-Raleigh', 'Boston-New York'] }],
      ],
    } as GameState;
    // The board has a line the bot never bought, and none of the other player's.
    const board = {
      version: 2,
      seeded: true,
      track: { 'Boston-Portland ME': ['0'], 'Boston-Syracuse': ['0'], 'Boston-New York': ['0'] },
    };
    const world = buildWorld({ G: recorded, ctx, board, bot, playerID: '0' });
    expect(world.board.track).toEqual({
      'Boston-Portland ME': ['0'],
      'Boston-New York': ['0', '1'],
      'Norfolk-Raleigh': ['1'],
    });
    expect(ownedRoutes(world)).toEqual(['Boston-New York', 'Boston-Portland ME']);
    // Without recorded track, the board is all there is to go by.
    expect(buildWorld({ G, ctx, board, bot, playerID: '0' }).board.track).toEqual(board.track);
  });

  describe('track that came with an acquired railroad', () => {
    const COAST = 'Phoenix-San Diego';
    const recorded = (ben: object) =>
      ({
        ...G,
        players: [
          ['0', { ...G.players[0][1], cash: 50000, track: ['Boston-Portland ME'] }],
          ['1', { ...G.players[1][1], ...ben }],
        ],
      }) as GameState;
    const acquired = recorded({ track: ['Norfolk-Raleigh', COAST], acquiredTrack: [COAST] });
    const world = (game: GameState, board: object | null) =>
      buildWorld({ G: game, ctx, board: board && { version: 2, seeded: true, ...board }, bot, playerID: '0' });

    test.each([
      ['had not seen the railroad reach the coast', { seenIndependentRailroads: { Coastal: ['Phoenix-Santa Fe'] } }],
      ['never saw the railroad', {}],
      ['does not exist yet', null],
    ])("isn't taken for built track when the board %s", (_, board) => {
      const { board: seen, ...rest } = world(acquired, board);
      expect(seen.track[COAST]).toEqual(['1']);
      expect(seen.acquiredTrack).toEqual({ [COAST]: ['1'] });
      expect(westCoastOpen({ board: seen, ...rest })).toBe(true);
    });

    test('is still known after a bot acquires another railroad, and the board learns who has it', () => {
      const game = { ...acquired, independentRailroads: { Erie: { name: 'Erie', routes: [{ key: 'Boston-Syracuse', addedInRound: 0 }] } } };
      const before = world(game, { seenIndependentRailroads: { Coastal: [COAST], Erie: ['Boston-Syracuse'] } });
      const turn = { ...before, board: { ...before.board, engines: { ...before.board.engines, '0': ['Boston', null] as [string, null] } } };
      const result = applyAction(turn, { type: 'acquireRailroad', name: 'Erie' });
      if (!result.ok) throw new Error(result.error);
      const saved = result.effects
        .flatMap((e) => (e.kind === 'boardOp' ? [e.op] : []))
        .reduce(applyBoardOp, normalizeBoardState({ version: 2, seeded: true, seenIndependentRailroads: { Coastal: [COAST], Erie: ['Boston-Syracuse'] } }));
      expect(saved.track).toMatchObject({ [COAST]: ['1'], 'Boston-Syracuse': ['0'] });
      expect(result.world.players[0][1]).toMatchObject({
        track: ['Boston-Portland ME', 'Boston-Syracuse'],
        acquiredTrack: ['Boston-Syracuse'],
      });
      expect(westCoastOpen(world(acquired, saved))).toBe(true);
    });

    test('counts as built if the player builds it after undoing the acquisition', () => {
      const built = world(recorded({ track: ['Norfolk-Raleigh', COAST] }), { track: { [COAST]: ['1'] }, acquiredTrack: { [COAST]: ['1'] } });
      expect(built.board.acquiredTrack).toEqual({});
      expect(westCoastOpen(built)).toBe(false);
    });
  });

  test('takes money, engines, cargo and upgrades from G, not from the board or the bot record', () => {
    const withBoard = {
      ...G,
      players: [
        [
          '0',
          {
            ...G.players[0][1],
            cash: 4000,
            debt: 15000,
            westernDeliveryMade: true,
            engines: ['mogul', 'american'],
            cargo: ['coal', null],
            upgrades: ['timetable', 'railyard'],
            exchangeCommodity: 'grain',
          },
        ],
        G.players[1],
      ],
    } as GameState;
    const board = { version: 2, seeded: true, engineTypes: { '0': ['prairie', null] }, upgrades: { '0': ['roundhouse'] } };
    const world = buildWorld({ G: withBoard, ctx, board, bot, playerID: '0' });
    expect(world.bot).toMatchObject({ cash: 4000, debt: 15000, westernDeliveryMade: true, exchangeCommodity: 'grain' });
    expect(world.board.engineTypes['0']).toEqual(['mogul', 'american']);
    expect(world.board.cargo['0']).toEqual(['coal', null]);
    // The Railyard's ownership is in G, its city on the board; board.upgrades keeps the six checkbox upgrades.
    expect(world.board.upgrades['0']).toEqual(['timetable']);
    expect(world.board.engineTypes['1']).toEqual(['john-bull', null]);
  });
});
