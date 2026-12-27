/// <reference types="@testing-library/jest-dom" />
/**
 * After two actions in a turn, every sheet still opens to look and plan, but no button that would
 * take another action can be pressed.
 */
import React from 'react';
import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import type { Contract } from '../Contract';
import { newPlayerProps } from '../stores/playerDefaults';
import type { GameState, PlayerProps } from '../stores/gameStore';
import type { Moves } from '../stores/moves';
import type { TurnActionKind } from '../rules/turnActions';
import { ActionsSheet } from './ActionsSheet';
import { DeliveryReceipt } from './DeliveryReceipt';
import { LoansSheet } from './LoansSheet';

const NOTE = "You've taken two actions this turn.";
const moves = new Proxy({}, { get: () => () => { throw new Error('a move ran'); } }) as Moves;

function openActions(actions: TurnActionKind[], props: Partial<PlayerProps> = {}, planned: string[] = []) {
  const player = { ...newPlayerProps('Ada'), cash: 90000, ...props };
  const G = {
    contracts: [],
    players: [['0', player], ['1', newPlayerProps('Ben')]],
    independentRailroads: { Erie: { name: 'Erie', routes: [{ key: 'Buffalo-Cleveland', addedInRound: 0 }] } },
    turnActions: actions.map((kind) => ({ kind })),
  } as unknown as GameState;
  render(
    <ActionsSheet
      G={G}
      playerID="0"
      player={player}
      moves={moves}
      trackPlan={{ segments: planned.map((key) => ({ key, destination: 'Boston', price: 3000 })), setSegments: () => {} }}
      onNewPrivateContract={() => { throw new Error('offers opened'); }}
      onClose={() => {}}
    />
  );
}
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const SPENT: TurnActionKind[] = ['borrow', 'repay'];

describe('after two actions', () => {
  test('the menu still opens the sheets, but not the rows that act at once', () => {
    openActions(SPENT);
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    for (const name of [/^Buy engine/, /^Buy track/, /^Buy upgrade/, /^Buy railroad/]) {
      expect(screen.getByRole('button', { name })).toBeEnabled();
    }
    expect(screen.queryByRole('button', { name: /^Discard and draw/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Go first/ })).toBeNull();
  });

  test('after one action, nothing is blocked', () => {
    openActions(['borrow']);
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(screen.getByRole('button', { name: /^Discard and draw/ })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^Go first/ })).toBeEnabled();
    click(/^Buy engine/);
    expect(screen.getByRole('button', { name: /^Buy 4-4-0/ })).toBeEnabled();
  });

  test('engines, upgrades and railroads can be looked at, not bought', () => {
    openActions(SPENT);
    click(/^Buy engine/);
    expect(screen.getByRole('button', { name: /^Buy 4-4-0/ })).toBeDisabled();
    click('Back');
    click(/^Buy upgrade/);
    click(/^Timetable/);
    expect(screen.getByRole('button', { name: /^Buy Timetable/ })).toBeDisabled();
    click('Back');
    click('Back');
    click(/^Buy railroad/);
    expect(screen.getByText('Erie')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Erie/ })).toBeNull();
  });

  test('track can be planned, not bought', () => {
    openActions(SPENT, { track: ['New York-Philadelphia'] }, ['Boston-New York']);
    click(/^Buy track/);
    expect(screen.getByRole('button', { name: 'Add another destination' })).toBeEnabled();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Buy 1 segment/ })).toBeDisabled();
  });

  test('in a game that does not record track, neither Pay nor Enter pays', () => {
    openActions(SPENT, { track: undefined });
    click(/^Buy track/);
    const field = screen.getByRole('textbox');
    fireEvent.change(field, { target: { value: '4' } });
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(screen.getByRole('button', { name: /^Pay/ })).toBeDisabled();
  });

  test('loans can be stepped through, not borrowed or repaid', () => {
    const act = vi.fn(() => true);
    render(
      <LoansSheet
        player={{ ...newPlayerProps('Ada'), cash: 50000, debt: 40000 }}
        isMyTurn
        actionsSpent
        onBorrow={act}
        onRepay={act}
        onClose={() => {}}
      />
    );
    click('Borrow $5K more');
    expect(screen.getByRole('button', { name: 'Borrow $10K' })).toBeDisabled();
    fireEvent.click(screen.getByRole('tab', { name: 'Repay' }));
    expect(screen.getByRole('button', { name: 'Repay $5K' })).toBeDisabled();
  });

  test('a delivery can be looked at, not made', () => {
    const contract = { id: 'k', commodity: 'coal', destinationKey: 'Boston', type: 'private', playerID: '0' } as Contract;
    render(
      <DeliveryReceipt
        contract={contract}
        player={newPlayerProps('Ada')}
        playerID="0"
        ties={0}
        canAct
        actionsSpent
        onDeliver={() => true}
        onClose={() => {}}
      />
    );
    expect(screen.getByText('Contract value')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^Deliver/ })).toBeDisabled();
  });
});
