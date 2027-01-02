/** A bankruptcy from the round end that causes it to the next turn: the phase, the sellTrack move, and what it leaves. */
import { beforeEach, describe, expect, test } from 'vitest';
import { printedTrackPrice } from '../rules/track';
import { borrow, endTurn, sellTrack, setPlayerBoard } from './gameActions';
import { useGameStore, type PlayerProps } from './gameStore';

const state = () => useGameStore.getState();
const player = (id: string): PlayerProps => state().G.players.find(([pid]) => pid === id)![1];
const charge = (id: string) => state().G.roundReport!.debtService![id];

const LINE = ['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia'];
const END = 'Boston-Portland ME';
const price = printedTrackPrice(END);

/** Two players, the second about to end round 9. Each owes $3,000 and has the cash unless told otherwise. */
function setUp(...boards: Partial<PlayerProps>[]) {
  state().resetState(2);
  useGameStore.setState((s) => ({
    G: {
      ...s.G,
      players: s.G.players.map(([id, p], i) => [
        id,
        { ...p, name: ['Ada', 'Ben'][i], cash: 3000, debt: 30000, track: LINE, activeCities: ['Boston', 'Portland ME', 'New York', 'Philadelphia'], ...boards[i] },
      ]),
    },
    ctx: { ...s.ctx, phase: 'play', currentPlayer: '1', playOrder: ['0', '1'], playOrderPos: 1, turn: 19, round: 9 },
  }));
  endTurn();
}
const short = (by: number, more: Partial<PlayerProps> = {}): Partial<PlayerProps> => ({ cash: 3000 - by, ...more });

beforeEach(() => localStorage.clear());

describe('a bankruptcy', () => {
  test('stops play until the track is sold, then the next round starts', () => {
    setUp({}, short(price));
    expect(state().ctx).toMatchObject({ phase: 'bankruptcy', round: 10, currentPlayer: '0' });
    expect(player('1')).toMatchObject({ cash: 0, bankruptcies: 1 });
    expect(charge('1')).toEqual({ paid: 3000, borrowed: 0, shortfall: price });
    borrow(5000);
    endTurn();
    expect(state().ctx).toMatchObject({ phase: 'bankruptcy', currentPlayer: '0' });
    expect(player('0').debt).toBe(30000);

    expect(sellTrack('1', [END])).toBe(true);
    expect(state().ctx).toMatchObject({ phase: 'play', round: 10, currentPlayer: '0' });
    expect(player('1')).toMatchObject({ cash: 0, debt: 30000, track: LINE.slice(1) });
    expect(player('1').activeCities).toEqual(['Boston', 'New York', 'Philadelphia']);
    expect(charge('1')).toMatchObject({ sold: [{ key: END, value: price }], cutOff: [{ city: 'Portland ME', nearest: ['Boston'] }] });
  });

  test('keeps the change from a sale', () => {
    setUp({}, short(1000));
    expect(sellTrack('1', [END])).toBe(true);
    expect(player('1').cash).toBe(price - 1000);
  });

  test('does not count as the next player having moved, and they cannot undo it', () => {
    setUp({}, short(1000));
    sellTrack('1', [END]);
    expect(state().hasMovedThisTurn).toBe(false);
    borrow(5000);
    state().undoCurrentTurn();
    expect(player('0').debt).toBe(30000);
    expect(player('1').track).toEqual(LINE.slice(1));
    expect(state().ctx.phase).toBe('play');
  });

  test('of two players: either sells first, and play waits for both', () => {
    setUp(short(1000), short(1000));
    expect(sellTrack('1', [END])).toBe(true);
    expect(state().ctx.phase).toBe('bankruptcy');
    expect(sellTrack('1', ['New York-Philadelphia'])).toBe(false);
    expect(sellTrack('0', ['New York-Philadelphia'])).toBe(true);
    expect(state().ctx.phase).toBe('play');
  });

  test('refuses a sale that breaks the rules, and one from a player who is not bankrupt', () => {
    setUp({}, short(1000));
    for (const keys of [[], ['Boston-New York'], ['Norfolk-Raleigh'], [END, 'New York-Philadelphia']]) {
      expect(sellTrack('1', keys)).toBe(false);
    }
    expect(sellTrack('0', [END])).toBe(false);
    expect(player('1').track).toEqual(LINE);
    sellTrack('1', [END]);
    expect(sellTrack('1', ['New York-Philadelphia'])).toBe(false);
  });

  test('puts on their debt what selling everything they may does not cover', () => {
    setUp({}, short(3000, { track: [END] }));
    expect(sellTrack('1', [])).toBe(true);
    expect(player('1')).toMatchObject({ cash: 2000, debt: 35000, track: [END] });
    expect(charge('1')).toMatchObject({ sold: [], borrowed: 5000 });
  });

  test('can sell track that came with a railroad, which still counts as acquired', () => {
    setUp({}, short(1000, { acquiredTrack: [END], railroadsAcquired: 1 }));
    sellTrack('1', [END]);
    expect(player('1').acquiredTrack).toBeUndefined();
    expect(player('1').railroadsAcquired).toBe(1);
  });

  test('loses the West Coast bonus for good with their last connection to it', () => {
    const coast = ['Boise-Portland OR', 'Boise-Salt Lake City'];
    setUp({}, short(1000, { track: coast, activeCities: ['Boise', 'Portland OR'] }));
    useGameStore.setState((s) => ({ G: { ...s.G, westCoastFirst: '1' } }));
    expect(sellTrack('1', [coast[0]])).toBe(true);
    expect(state().G.westCoastFirst).toBeNull();
    expect(charge('1').westCoastLost).toBe(true);
  });

  test('can be skipped with a playtest edit, for a player who has left', () => {
    setUp({}, short(3000));
    setPlayerBoard('1', { skipSale: true });
    expect(state().ctx.phase).toBe('play');
    expect(player('1')).toMatchObject({ cash: 2000, debt: 35000, track: LINE });
    expect(charge('1')).toMatchObject({ sold: [], borrowed: 5000 });
  });
});
