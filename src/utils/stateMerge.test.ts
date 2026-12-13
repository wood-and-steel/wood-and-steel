/**
 * Merging two devices' changes: a side that changed only cargo merges with the other side's
 * state; two sides that both changed more than cargo don't merge.
 */
import { describe, expect, test } from 'vitest';
import type { SerializedState } from './stateSerialization';
import {
  cargoOnlyChanges,
  mergeCargoChanges,
  mergeIncomingState,
  mergeSavedState,
  sameState,
} from './stateMerge';

const base: SerializedState = {
  G: {
    contracts: [],
    players: [
      ['0', { name: 'Ada', cash: 10000, cargo: [null, null] }],
      ['1', { name: 'Ben', cash: 10000, cargo: [null, null] }],
    ],
    independentRailroads: {},
  },
  ctx: { phase: 'play', currentPlayer: '0', turn: 4, playOrderPos: 0 },
};

/** `state` with player `id`'s props changed. */
function withPlayer(state: SerializedState, id: string, props: Record<string, unknown>): SerializedState {
  return {
    ...state,
    G: {
      ...state.G,
      players: (state.G.players as [string, Record<string, unknown>][]).map(([pid, p]) =>
        pid === id ? [pid, { ...p, ...props }] : [pid, p]
      ),
    },
  };
}

const move = (state: SerializedState, cash: number): SerializedState => withPlayer(state, '0', { cash });
const turn = (state: SerializedState, n: number): SerializedState => ({ ...state, ctx: { ...state.ctx, turn: n } });
const cargoOf = (state: SerializedState, id: string): unknown =>
  (state.G.players as [string, Record<string, unknown>][]).find(([pid]) => pid === id)![1].cargo;

describe('cargoOnlyChanges', () => {
  test('lists the players whose cargo changed, and nothing else may change', () => {
    const changed = withPlayer(base, '1', { cargo: ['wine', null] });
    expect(cargoOnlyChanges(base, changed)).toEqual(new Map([['1', ['wine', null]]]));
    expect(cargoOnlyChanges(base, base)).toEqual(new Map());
    expect(cargoOnlyChanges(base, move(changed, 5000))).toBeNull();
    expect(cargoOnlyChanges(base, turn(changed, 5))).toBeNull();
  });

  test("ignores key order and undefined values, as a state stored as JSON comes back", () => {
    const stored = JSON.parse(JSON.stringify({ ctx: base.ctx, G: { ...base.G, westCoastFirst: undefined } }));
    stored.G.players[0][1] = { cargo: [null, null], cash: 10000, name: 'Ada' };
    expect(sameState(base, stored)).toBe(true);
  });
});

describe('mergeCargoChanges', () => {
  test("puts the other device's cargo on top of this device's moves", () => {
    const ours = turn(move(base, 5000), 5);
    const theirs = withPlayer(base, '1', { cargo: ['wine', null] });
    const merged = mergeCargoChanges(ours, base, theirs)!;
    expect(merged.ctx.turn).toBe(5);
    expect(cargoOf(merged, '1')).toEqual(['wine', null]);
    expect(sameState(withPlayer(merged, '1', { cargo: [null, null] }), ours)).toBe(true);
  });

  test("puts this device's cargo on top of the other device's moves", () => {
    const ours = withPlayer(base, '1', { cargo: ['wine', null] });
    const theirs = turn(move(base, 5000), 5);
    const merged = mergeCargoChanges(ours, base, theirs)!;
    expect(merged.ctx.turn).toBe(5);
    expect(cargoOf(merged, '1')).toEqual(['wine', null]);
  });

  test('two sides that both changed more than cargo do not merge', () => {
    expect(mergeCargoChanges(turn(base, 5), base, turn(base, 6))).toBeNull();
  });
});

describe('mergeIncomingState', () => {
  test('with no moves waiting to be saved, catches up with the stored state', () => {
    const incoming = turn(base, 5);
    expect(mergeIncomingState(base, base, incoming)).toEqual({ state: incoming, caughtUp: true });
    expect(mergeIncomingState(move(base, 1), null, incoming)).toEqual({ state: incoming, caughtUp: true });
  });

  test("keeps this device's waiting moves and adds the other device's cargo", () => {
    const local = move(base, 5000);
    const { state, caughtUp } = mergeIncomingState(local, base, withPlayer(base, '1', { cargo: ['wine', null] }));
    expect(caughtUp).toBe(false);
    expect(state).toEqual(withPlayer(local, '1', { cargo: ['wine', null] }));
  });

  test('another device that changed more than cargo wins, as before', () => {
    const incoming = turn(base, 5);
    expect(mergeIncomingState(move(base, 5000), base, incoming)).toEqual({ state: incoming, caughtUp: true });
  });
});

describe('mergeSavedState', () => {
  test("adds the other device's cargo to moves made since the save", () => {
    const made = move(base, 5000);
    const saved = withPlayer(made, '1', { cargo: ['wine', null] });
    const local = turn(made, 5);
    const next = mergeSavedState(local, made, saved)!;
    expect(next.ctx.turn).toBe(5);
    expect(cargoOf(next, '1')).toEqual(['wine', null]);
  });

  test('a device that already caught up with the other device takes what was saved', () => {
    const made = withPlayer(base, '1', { cargo: ['wine', null] });
    const saved = withPlayer(turn(base, 5), '1', { cargo: ['wine', null] });
    // Caught up with turn 5 before the save landed, losing its own cargo for a moment.
    expect(mergeSavedState(turn(base, 5), made, saved)).toEqual(saved);
  });
});
