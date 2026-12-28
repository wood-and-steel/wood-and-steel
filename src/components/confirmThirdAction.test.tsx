/// <reference types="@testing-library/jest-dom" />
/**
 * A third action in a turn asks the player first (the app's count can be wrong), on the game page
 * with the real moves. Nothing is disabled.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { WoodAndSteelState } from '../Board';
import type { Contract } from '../Contract';
import { GameProvider } from '../providers/GameProvider';
import type { TurnActionKind } from '../rules/turnActions';
import { useGameStore, type PlayerProps } from '../stores/gameStore';
import { newPlayerProps } from '../stores/playerDefaults';

const MESSAGE = "It looks like you've already taken 2 actions this turn. Are you sure you want to take this action?";
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const game = () => useGameStore.getState().G;
const me = () => game().players[0][1];
const confirm = vi.fn((_message?: string) => true);

/** Ada's turn on the game page, with `taken` already counted. */
function openPage(taken: TurnActionKind[], props: Partial<PlayerProps> = {}) {
  useGameStore.getState().resetState(2);
  useGameStore.setState((s) => ({
    G: {
      ...s.G,
      contracts: [
        { id: 'a', commodity: 'coal', destinationKey: 'Boston', type: 'private', playerID: '0', fulfilled: false },
      ] as unknown as Contract[],
      independentRailroads: { Erie: { name: 'Erie', routes: [{ key: 'Buffalo-Cleveland', addedInRound: 0 }] } },
      players: [
        ['0', { ...newPlayerProps('Ada'), activeCities: ['New York', 'Philadelphia'], cash: 90000, debt: 40000, track: undefined, ...props }],
        ['1', { ...newPlayerProps('Ben'), activeCities: ['Norfolk', 'Raleigh'] }],
      ] as [string, PlayerProps][],
      turnActions: taken.map((kind) => ({ kind })),
    },
    ctx: { ...s.ctx, phase: 'play', turn: 3, round: 3 },
  }));
  render(
    <GameProvider playerID="0">
      <WoodAndSteelState gameManager={{ currentGameCode: 'ABCDE' }} />
    </GameProvider>
  );
}

beforeEach(() => {
  window.localStorage.clear();
  confirm.mockReset().mockReturnValue(true);
  vi.stubGlobal('confirm', confirm);
});
afterEach(() => vi.unstubAllGlobals());

const TWO: TurnActionKind[] = ['buyUpgrade', 'buyUpgrade'];
/** Each action that has a button, and what shows it happened. */
const ACTIONS: [string, () => void, () => boolean][] = [
  ['buying an engine', () => { click('Actions'); click(/^Buy engine/); click(/^Buy 4-4-0/); }, () => me().engines[0] !== 'john-bull'],
  ['buying an upgrade', () => { click('Actions'); click(/^Buy upgrade/); click(/^Timetable/); click(/^Buy Timetable/); }, () => me().upgrades.includes('timetable')],
  ['buying a railroad', () => { click('Actions'); click(/^Buy independent railroad/); click(/^Erie/); }, () => me().railroadsAcquired === 1],
  ['paying for track', () => {
    click('Actions');
    click(/^Build track/);
    fireEvent.change(screen.getByRole('textbox'), { target: { value: '4' } });
    click(/^Pay/);
  }, () => me().cash === 86000],
  ['going first', () => { click('Actions'); click(/^Go first/); }, () => game().goFirstNextRound === '0'],
  ['drawing a new contract', () => { click('Actions'); click(/^Discard and draw/); }, () => screen.queryByRole('dialog', { name: 'Choose a new contract' }) !== null],
  ['delivering', () => { click(/Coal to Boston/); click(/^Deliver and/); }, () => game().contracts.find((c) => c.id === 'a')!.fulfilled],
  ['borrowing', () => { click(/Loans/); click('Borrow $5K'); }, () => me().debt === 45000],
  ['repaying', () => { click(/Loans/); fireEvent.click(screen.getByRole('tab', { name: 'Repay' })); click('Repay $5K'); }, () => me().debt === 35000],
];

describe('a third action', () => {
  test.each(ACTIONS)('%s goes ahead if confirmed', (_name, act, happened) => {
    openPage(TWO);
    act();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(confirm).toHaveBeenCalledWith(MESSAGE);
    expect(happened()).toBe(true);
  });

  test.each(ACTIONS)('%s does nothing if declined, and its sheet stays open', (_name, act, happened) => {
    confirm.mockReturnValue(false);
    openPage(TWO);
    act();
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(happened()).toBe(false);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });

  test.each(ACTIONS)('%s as the second action is not asked about', (_name, act, happened) => {
    openPage(['buyUpgrade']);
    act();
    expect(confirm).not.toHaveBeenCalled();
    expect(happened()).toBe(true);
  });

  test('another delivery in the same Run Trains is not asked about', () => {
    openPage(['runTrains', 'buyUpgrade']);
    click(/Coal to Boston/);
    click(/^Deliver and/);
    expect(confirm).not.toHaveBeenCalled();
    expect(game().contracts.find((c) => c.id === 'a')!.fulfilled).toBe(true);
  });

  test('a loan taken while the new contract offers are open counts them', () => {
    openPage(['buyUpgrade']);
    click('Actions');
    click(/^Discard and draw/);
    expect(confirm).not.toHaveBeenCalled();
    confirm.mockReturnValue(false);
    click(/Loans/);
    click('Borrow $5K');
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(me().debt).toBe(40000);
  });

  test('planned track asks before it is bought, and the plan waits if declined', () => {
    confirm.mockReturnValue(false);
    openPage(TWO, { track: ['New York-Philadelphia'] });
    click('Actions');
    click(/^Build track/);
    click(/^Cleveland/);
    click('Add to plan');
    click(/^Buy 2 segments/);
    expect(confirm).toHaveBeenCalledWith(MESSAGE);
    expect(me().track).toHaveLength(1);
    expect(screen.getByRole('group', { name: 'Your plan' })).toBeInTheDocument();
    confirm.mockReturnValue(true);
    click(/^Buy 2 segments/);
    expect(me().track).toHaveLength(3);
  });
});
