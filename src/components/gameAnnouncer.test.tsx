/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { afterEach, describe, expect, test } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { Contract } from '../Contract';
import { newPlayerProps } from '../stores/playerDefaults';
import { useGameStore, type GameContext, type GameState, type PlayerProps } from '../stores/gameStore';
import { GameAnnouncer } from './GameAnnouncer';
import { Sheet } from './Sheet';

const player = (name: string, props: Partial<PlayerProps> = {}): PlayerProps => ({ ...newPlayerProps(name), ...props });

const ctx = (props: Partial<GameContext> = {}): GameContext =>
  ({ phase: 'play', currentPlayer: '0', playOrder: ['0', '1'], playOrderPos: 0, turn: 3, numPlayers: 2, ...props }) as GameContext;

const G = (props: Partial<GameState> = {}, cash = 20000): GameState =>
  ({
    contracts: [],
    players: [
      ['0', player('Ada', { cash })],
      ['1', player('Ben')],
    ],
    independentRailroads: {},
    ...props,
  }) as GameState;

const status = () => screen.getByRole('status');

afterEach(() => useGameStore.setState({ hasMovedThisTurn: false }));

describe('GameAnnouncer', () => {
  test('says whose turn it is when a turn starts', () => {
    const { rerender } = render(<GameAnnouncer G={G()} ctx={ctx()} playerID="0" />);
    expect(status()).toHaveTextContent('Your turn.');
    rerender(<GameAnnouncer G={G()} ctx={ctx({ currentPlayer: '1', playOrderPos: 1 })} playerID="0" />);
    expect(status()).toHaveTextContent("Ben's turn.");
    rerender(<GameAnnouncer G={G()} ctx={ctx({ phase: 'game-end', currentPlayer: '1', playOrderPos: 1 })} playerID="0" />);
    expect(status()).toHaveTextContent('The game has ended.');
  });

  test('says what a move did to the money, and the cash after it', () => {
    const { rerender } = render(<GameAnnouncer G={G()} ctx={ctx()} playerID="0" />);
    act(() => useGameStore.setState({ hasMovedThisTurn: true }));
    rerender(
      <GameAnnouncer
        G={G({ turnLedger: { playerID: '0', entries: [{ label: 'Bought Hub', amount: -15000 }] } }, 5000)}
        ctx={ctx()}
        playerID="0"
      />
    );
    expect(status()).toHaveTextContent('Bought Hub, -$15K. Cash $5K.');
  });

  test('says a contract the player gained, and Undo', () => {
    const contract = { id: 'c1', commodity: 'coal', destinationKey: 'Denver', type: 'market', playerID: '0', fulfilled: false } as Contract;
    const { rerender } = render(<GameAnnouncer G={G()} ctx={ctx()} playerID="0" />);
    act(() => useGameStore.setState({ hasMovedThisTurn: true }));
    rerender(<GameAnnouncer G={G({ contracts: [contract] })} ctx={ctx()} playerID="0" />);
    expect(status()).toHaveTextContent('Claimed Coal to Denver.');
    act(() => useGameStore.setState({ hasMovedThisTurn: false }));
    rerender(<GameAnnouncer G={G()} ctx={ctx()} playerID="0" />);
    expect(status()).toHaveTextContent('Undone: this turn is back to how it started. Cash $20K.');
  });

  test('stays live while a sheet makes the rest of the page inert', () => {
    render(
      <>
        <GameAnnouncer G={G()} ctx={ctx()} playerID="0" />
        <Sheet title="Actions" onClose={() => {}}>
          <button type="button">Buy</button>
        </Sheet>
      </>
    );
    expect(status().closest('[inert]')).toBeNull();
  });
});
