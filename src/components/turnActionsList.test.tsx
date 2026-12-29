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
      { kind: 'delivery', commodity: 'coal', destinationKey: 'Boston', amount: 9000 },
      { kind: 'debtService', amount: -2000 },
      { kind: 'newContract', commodity: 'steel', destinationKey: 'Tampa' },
    ],
  },
  { kind: 'claimMarketContract', contract: { commodity: 'wine', destinationKey: 'Denver' } },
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
    const lines = within(items[0] as HTMLElement).getAllByRole('listitem');
    expect(lines.map((l) => l.textContent!.trim())).toEqual(['Deliver  Coal to Boston+$9K', 'Debt service-$2K', 'Draw  Steel to Tampa']);
    expect(lines.map((l) => l.querySelectorAll('.commodityIcon').length)).toEqual([1, 0, 1]);
    expect(items[1]).toHaveTextContent(/^Claim Wine to Denver$/);
    expect(items[1].querySelectorAll('.commodityIcon')).toHaveLength(1);
    expect(items[2]).toHaveTextContent(/^Go first next round$/);
    expect(items[3]).toHaveTextContent('Buy engine: Mogul');
  });

  test('says which contract was drawn for a discarded one', () => {
    render(<TurnActionsList actions={[{ kind: 'redrawPrivateContract', contract: { commodity: 'coal', destinationKey: 'Boston' } }]} />);
    expect(screen.getByRole('listitem')).toHaveTextContent(/^Discard and draw Coal to Boston$/);
  });

  test('says so when nothing has been done', () => {
    render(<TurnActionsList actions={[]} />);
    expect(screen.getByRole('heading', { name: 'No actions yet' })).toBeInTheDocument();
    expect(screen.queryByText('Actions this turn')).toBeNull();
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
