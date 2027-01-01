/** The West Coast bonus: claimed by the move that first takes a player's track to a West Coast city. */
import { beforeEach, describe, expect, test } from 'vitest';
import { acquireIndependentRailroad, buyTrack, setPlayerBoard } from './gameActions';
import { useGameStore, type GameState, type PlayerProps } from './gameStore';
import { westCoastFirst } from '../rules/westCoast';
import { deserializeState, serializeState } from '../utils/stateSerialization';

const INLAND = 'Phoenix-Santa Fe';
const COAST = 'Phoenix-San Diego';
const state = () => useGameStore.getState();
const first = () => state().G.westCoastFirst;

/** Player 0's turn, with each player's track; an independent railroad owns COAST if `railroad`. */
function setUp(mine: string[] | undefined, theirs: string[] | undefined, { railroad = false, current = '0' } = {}) {
  state().resetState(2);
  useGameStore.setState((s) => ({
    G: {
      ...s.G,
      players: s.G.players.map(([id, p]) => [id, { ...p, cash: 90000, track: id === '0' ? mine : theirs } as PlayerProps]),
      independentRailroads: railroad ? { Coastal: { name: 'Coastal', routes: [{ key: COAST, addedInRound: 0 }] } } : {},
    } as GameState,
    ctx: { ...s.ctx, phase: 'play', currentPlayer: current },
  }));
  const { G, ctx } = state();
  state().setTurnStartSnapshot({ G, ctx });
}

beforeEach(() => setUp([INLAND], [INLAND]));

describe('the West Coast bonus', () => {
  test('goes to the player who builds there first, and stays theirs', () => {
    expect(buyTrack([COAST])).toBe(true);
    expect(first()).toBe('0');
    useGameStore.setState((s) => ({ ctx: { ...s.ctx, currentPlayer: '1' } }));
    expect(buyTrack([COAST])).toBe(true);
    expect(first()).toBe('0');
  });

  test('goes to the player who acquires an independent railroad that reaches it', () => {
    setUp([INLAND], [INLAND], { railroad: true });
    expect(acquireIndependentRailroad('Coastal')).toBe(true);
    expect(first()).toBe('0');
  });

  test('is not claimed by track elsewhere, nor by an unowned railroad on the coast', () => {
    setUp(['Boston-Portland ME'], [INLAND], { railroad: true });
    expect(buyTrack(['Boston-New York'])).toBe(true);
    expect(first()).toBeUndefined();
    expect(westCoastFirst(state().G)).toBeNull();
  });

  test('Undo gives it back', () => {
    buyTrack([COAST]);
    state().undoCurrentTurn();
    expect(first()).toBeUndefined();
  });

  test('survives a save', () => {
    buyTrack([COAST]);
    const saved = serializeState(state().G as never, state().ctx as never);
    expect(deserializeState(JSON.parse(JSON.stringify(saved))).G.westCoastFirst).toBe('0');
  });

  test('a playtest fix-up to track can claim it, pass it on, or give it up', () => {
    setPlayerBoard('1', { track: [INLAND, COAST] });
    expect(first()).toBe('1');
    setPlayerBoard('0', { track: [COAST] });
    expect(first()).toBe('1');
    setPlayerBoard('1', { track: [INLAND] });
    expect(first()).toBe('0');
    setPlayerBoard('0', { track: [INLAND] });
    expect(first()).toBeUndefined();
  });

  test('in a game saved before it was recorded, a player already there was first', () => {
    setUp([INLAND], ['Boston-Portland ME', INLAND, COAST]);
    expect(westCoastFirst(state().G)).toBe('1'); // with no move made since
    expect(buyTrack([COAST])).toBe(true);
    expect(first()).toBe('1');
  });

  test('an answer players gave when the app asked at game end stands', () => {
    expect(westCoastFirst({ players: [['0', {}]], westCoastFirst: '0' })).toBe('0');
    expect(westCoastFirst({ players: [['0', { track: [COAST] }]], westCoastFirst: null })).toBeNull();
  });
});
