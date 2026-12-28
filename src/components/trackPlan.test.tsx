/// <reference types="@testing-library/jest-dom" />
/**
 * The saved track plan (docs/TRACK_BUYING_PLAN.md) on the game page, with the real moves: what
 * keeps it, what ends it, and planning during other players' turns.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { WoodAndSteelState } from '../Board';
import type { Contract } from '../Contract';
import { useTrackPlan, type PlannedSegment } from '../hooks/useTrackPlan';
import { GameProvider } from '../providers/GameProvider';
import { useGameStore, type PlayerProps } from '../stores/gameStore';
import { newPlayerProps } from '../stores/playerDefaults';

const START = 'New York-Philadelphia';
const PITTSBURGH = 'Philadelphia-Pittsburgh';
const CLEVELAND = 'Cleveland-Pittsburgh';

const segment = (key: string, destination = 'Pittsburgh'): PlannedSegment => ({ key, price: 6000, destination });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const planText = () => screen.getByRole('group', { name: 'Your plan' });

beforeEach(() => window.localStorage.clear());
afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
});

/** A two-player game in play. Ada ('0') is this device's player. */
function startGame({ current = '0', me = {} }: { current?: string; me?: Partial<PlayerProps> } = {}) {
  useGameStore.getState().resetState(2);
  useGameStore.setState((s) => {
    const G = {
      ...s.G,
      contracts: [
        { id: 'a', commodity: 'coal', destinationKey: 'Chicago', type: 'private', playerID: '0', fulfilled: false },
      ] as unknown as Contract[],
      players: [
        ['0', { ...newPlayerProps('Ada'), track: [START], activeCities: ['New York', 'Philadelphia'], cash: 20000, ...me }],
        ['1', { ...newPlayerProps('Ben'), track: ['Boston-Portland ME'], activeCities: ['Boston', 'Portland ME'], cash: 20000 }],
      ] as [string, PlayerProps][],
    };
    const ctx = { ...s.ctx, phase: 'play' as const, currentPlayer: current, playOrder: ['0', '1'], playOrderPos: Number(current), turn: 3, round: 3 };
    return { G, ctx, turnStartSnapshot: structuredClone({ G, ctx }), hasMovedThisTurn: false };
  });
}
const openPage = (code = 'ABCDE') =>
  render(
    <GameProvider playerID="0">
      <WoodAndSteelState gameManager={{ currentGameCode: code }} />
    </GameProvider>
  );
const openTrack = () => {
  click('Actions');
  click(/^Build track/);
};
/** Plans Philadelphia – Pittsburgh – Cleveland, $8K, from Where to?. */
const planCleveland = () => {
  click(/^Cleveland/);
  click('Add to plan');
};
const myTrack = () => useGameStore.getState().G.players[0][1].track;

describe('the plan on the game page', () => {
  test('survives closing the sheet and reloading the page', () => {
    startGame();
    openPage();
    openTrack();
    planCleveland();
    click('Close');
    cleanup();
    openPage();
    openTrack();
    expect(planText()).toHaveTextContent('Philadelphia to Pittsburgh');
    expect(button('Buy 2 segments for $8K')).toBeEnabled();
  });

  test('survives a loan and undoing it', () => {
    startGame({ me: { cash: 5000 } });
    openPage();
    openTrack();
    planCleveland();
    expect(button(/^Buy 2 segments/)).toBeDisabled();
    act(() => void useGameStore.setState((s) => ({
      G: { ...s.G, players: s.G.players.map(([id, p]) => [id, id === '0' ? { ...p, cash: 10000, debt: 5000 } : p]) as typeof s.G.players },
      hasMovedThisTurn: true,
    })));
    expect(button(/^Buy 2 segments/)).toBeEnabled();
    act(() => useGameStore.getState().undoCurrentTurn());
    expect(planText()).toBeInTheDocument();
    expect(button(/^Buy 2 segments/)).toBeDisabled();
  });

  test('is gone once bought, and comes back if the purchase is undone', () => {
    startGame();
    openPage();
    openTrack();
    planCleveland();
    click('Buy 2 segments for $8K');
    expect(myTrack()).toEqual([START, PITTSBURGH, CLEVELAND]);
    click('Actions');
    expect(button(/^Build track/)).toHaveTextContent('Up to 2 segments');
    click('Close');
    click('Undo all actions this turn');
    expect(myTrack()).toEqual([START]);
    click('Actions');
    expect(button(/^Build track/)).toHaveTextContent('Your plan: 2 segments, $8K');
  });

  test('comes back from Undo with what was planned since, over the limit until some is removed', () => {
    startGame({ me: { cash: 40000 } });
    openPage();
    openTrack();
    planCleveland();
    click('Buy 2 segments for $8K');
    openTrack();
    click(/^Detroit/);
    fireEvent.click(screen.getByRole('radio', { name: /^From Cleveland \$\d+K( |$)/ }));
    click('Add to plan');
    expect(planText()).toHaveTextContent('Cleveland to Detroit');
    act(() => useGameStore.getState().undoCurrentTurn());
    expect(planText()).toHaveTextContent('Philadelphia to Pittsburgh');
    expect(planText()).toHaveTextContent('Pittsburgh to Cleveland');
    expect(planText()).not.toHaveTextContent('No longer connects to your track');
    expect(screen.getByText('Only 2 segments can be built at once.')).toBeInTheDocument();
    expect(button('Buy track')).toBeDisabled();
    click('Remove Cleveland to Detroit');
    expect(button('Buy 2 segments for $8K')).toBeEnabled();
  });

  test('comes back from Undo even if a plan made since was discarded', () => {
    startGame({ me: { cash: 40000 } });
    openPage();
    openTrack();
    planCleveland();
    click('Buy 2 segments for $8K');
    openTrack();
    click(/^Detroit/);
    click('Add to plan');
    click('Discard plan');
    act(() => useGameStore.getState().undoCurrentTurn());
    click('Close');
    openTrack();
    expect(button('Buy 2 segments for $8K')).toBeEnabled();
  });

  test('survives End Turn, and is forgotten after the turn it was bought in', () => {
    const key = 'woodAndSteel.trackPlan.ABCDE.0';
    startGame();
    openPage();
    openTrack();
    planCleveland();
    click('Close');
    click('End Turn');
    expect(JSON.parse(window.localStorage.getItem(key)!)).toHaveLength(2);
    act(() => useGameStore.setState((s) => ({ ctx: { ...s.ctx, currentPlayer: '0', playOrderPos: 0 } })));
    openTrack();
    click('Buy 2 segments for $8K');
    expect(window.localStorage.getItem(key)).not.toBeNull();
    click('End Turn');
    expect(window.localStorage.getItem(key)).toBeNull();
  });

  test('drops a segment gained by acquiring its railroad', () => {
    startGame();
    openPage();
    openTrack();
    planCleveland();
    act(() => useGameStore.setState((s) => ({
      G: { ...s.G, players: s.G.players.map(([id, p]) => [id, id === '0' ? { ...p, track: [START, PITTSBURGH] } : p]) as typeof s.G.players },
    })));
    expect(planText()).not.toHaveTextContent('Philadelphia to Pittsburgh');
    expect(button('Buy 1 segment for $2K')).toBeEnabled();
  });
});

describe("during another player's turn", () => {
  test('Plan track makes a plan that can be bought once the turn starts, in the same sheet', () => {
    startGame({ current: '1' });
    openPage();
    click('Plan track');
    expect(screen.getByRole('dialog', { name: 'Where to?' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    planCleveland();
    expect(button(/^Buy 2 segments/)).toBeDisabled();
    expect(screen.getByText('Your plan will wait until your turn.')).toBeInTheDocument();
    act(() => useGameStore.setState((s) => ({ ctx: { ...s.ctx, currentPlayer: '0', playOrderPos: 0, turn: 4 } })));
    expect(button('Buy 2 segments for $8K')).toBeEnabled();
    expect(screen.queryByText('Your plan will wait until your turn.')).toBeNull();
    click('Buy 2 segments for $8K');
    expect(myTrack()).toEqual([START, PITTSBURGH, CLEVELAND]);
  });

  test("isn't offered in games that don't record track, on the player's turn, or in setup", () => {
    startGame({ current: '1', me: { track: undefined } });
    openPage();
    expect(screen.getByText("Ben's turn")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Plan track' })).toBeNull();
    cleanup();
    startGame();
    openPage();
    expect(screen.queryByRole('button', { name: 'Plan track' })).toBeNull();
    cleanup();
    startGame({ current: '1' });
    useGameStore.setState((s) => ({ ctx: { ...s.ctx, phase: 'setup' } }));
    openPage();
    expect(screen.queryByRole('button', { name: 'Plan track' })).toBeNull();
  });
});

describe('useTrackPlan', () => {
  const use = (code: string, id = '0') => renderHook(() => useTrackPlan(code, id, [START], '1:0')).result;
  const keys = (plan: { current: { segments: readonly PlannedSegment[] } }) => plan.current.segments.map((s) => s.key);

  test('keeps one plan per game and player', () => {
    const { result, rerender } = renderHook(({ code, id }) => useTrackPlan(code, id, [START], '1:0'), {
      initialProps: { code: 'ABCDE', id: '0' },
    });
    act(() => result.current.setSegments([segment(PITTSBURGH)]));
    rerender({ code: 'FGHJK', id: '0' });
    expect(result.current.segments).toEqual([]);
    act(() => result.current.setSegments([segment(CLEVELAND)]));
    rerender({ code: 'ABCDE', id: '0' });
    expect(result.current.segments).toEqual([segment(PITTSBURGH)]);
    rerender({ code: 'ABCDE', id: '1' });
    expect(result.current.segments).toEqual([]);
    expect(keys(use('FGHJK'))).toEqual([CLEVELAND]);
  });

  test('works without storage, until the page reloads', () => {
    const blocked = () => {
      throw new Error('blocked');
    };
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(blocked);
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(blocked);
    const plan = use('ABCDE');
    act(() => plan.current.setSegments([segment(PITTSBURGH)]));
    expect(keys(plan)).toEqual([PITTSBURGH]);
    act(() => plan.current.setSegments([]));
    expect(keys(plan)).toEqual([]);
  });

  test.each([
    ['not JSON', '{'],
    ['not a list', '{"a":1}'],
    ['null', 'null'],
  ])('ignores a saved plan that is %s', (_, saved) => {
    window.localStorage.setItem('woodAndSteel.trackPlan.ABCDE.0', saved);
    expect(keys(use('ABCDE'))).toEqual([]);
  });

  test('ignores saved segments it does not recognize', () => {
    window.localStorage.setItem(
      'woodAndSteel.trackPlan.ABCDE.0',
      JSON.stringify([null, 'x', { key: 'Nowhere-Else', price: 1, destination: 'x' }, segment(PITTSBURGH)])
    );
    expect(keys(use('ABCDE'))).toEqual([PITTSBURGH]);
  });
});
