import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { newPlayerProps } from '../stores/playerDefaults';
import type { GameContext, GameState } from '../stores/gameStore';
import type { TurnAction } from '../rules/turnActions';
import { PlayerToolbar } from './PlayerToolbar';
import { TurnActionsList } from './TurnActionsList';

const TAKEN: TurnAction[] = [
  {
    kind: 'runTrains',
    used: 0,
    lines: [
      { label: 'Delivered coal to Boston', amount: 9000 },
      { label: 'Debt service', amount: -2000 },
    ],
  },
  { kind: 'claimMarketContract', detail: 'Wine to Denver' },
  { kind: 'goFirstNextRound' },
  { kind: 'buyEngine', detail: 'Mogul', amount: -10000 },
];

const bullets = (root: Element) =>
  [...root.querySelectorAll('.actionBullet')].map((b) => b.className.match(/--(\w+)/)?.[1] ?? 'hollow');

describe('TurnActionsList', () => {
  test('names each action, with bullets on the counted ones and deliveries under Run trains', () => {
    const { container } = render(<TurnActionsList actions={TAKEN} />);
    const items = [...container.querySelectorAll('.turnActions__item')];
    expect(items.map((i) => bullets(i))).toEqual([['taken'], [], ['taken'], ['extra']]);
    expect(items[0]).toHaveTextContent(/^Run trainsDelivered coal to Boston\+\$9KDebt service/);
    expect(within(items[0] as HTMLElement).getAllByRole('listitem')).toHaveLength(2);
    expect(items[1]).toHaveTextContent('Claim market contract: Wine to Denver');
    expect(items[2]).toHaveTextContent(/^Go first next round$/);
    expect(items[3]).toHaveTextContent('Buy engine: Mogul');
  });

  test('says so when nothing has been done', () => {
    render(<TurnActionsList actions={[]} />);
    expect(screen.getByText('No actions yet.')).toBeInTheDocument();
  });
});

describe('the Actions button', () => {
  const button = (turnActions?: TurnAction[]) => {
    const G = { contracts: [], players: [['0', newPlayerProps('Ada')]], independentRailroads: {}, turnActions };
    const ctx = { phase: 'play', currentPlayer: '0', playOrder: ['0'], round: 3 };
    render(
      <PlayerToolbar
        G={G as unknown as GameState}
        ctx={ctx as unknown as GameContext}
        playerID="0"
        startingContractExists
        currentPhase="play"
      />
    );
    return screen.getByRole('button', { name: 'Actions' });
  };

  test.each([
    [undefined, ['hollow', 'hollow'], 0],
    [TAKEN.slice(0, 2), ['taken', 'hollow'], 1],
    [TAKEN, ['taken', 'taken', 'extra'], 3],
  ])('has a bullet for each action %#', (taken, expected, count) => {
    const actions = button(taken);
    expect(bullets(actions)).toEqual(expected);
    expect(actions).toHaveAccessibleDescription(`${count} of 2 actions taken this turn`);
  });
});
