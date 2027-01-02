/// <reference types="@testing-library/jest-dom" />
/** Game end on Home: the toolbar's "Game ended" label and Go to Lobby, and the final scores sheet. */
import React from 'react';
import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { newPlayerProps } from '../stores/playerDefaults';
import type { GameContext, GameState, PlayerProps } from '../stores/gameStore';
import { PlayerToolbar } from './PlayerToolbar';
import { EndOfGameSheet } from './EndOfGameSheet';

const player = (props: Partial<PlayerProps>): PlayerProps => ({ ...newPlayerProps('Ada'), ...props });

const G = {
  players: [
    ['0', player({ name: 'Ada', railroadsAcquired: 12 })],
    ['1', player({ name: 'Ben', railroadsAcquired: 41 })],
    ['2', player({ name: 'Cy', railroadsAcquired: 20, regionalOffice: 'NE' })],
  ],
  contracts: [],
  independentRailroads: {},
} as unknown as GameState;
const ctx = { phase: 'game-end', currentPlayer: '0', playOrder: ['0', '1', '2'], playOrderPos: 0, numPlayers: 3, turn: 30, round: 10 } as GameContext;

describe('PlayerToolbar at game end', () => {
  test('reads "Game ended", shows nobody as current, and offers only Go to Lobby', () => {
    const onOpenEndOfGame = vi.fn();
    const onGoToLobby = vi.fn();
    render(
      <PlayerToolbar
        G={G}
        ctx={ctx}
        playerID="0"
        startingContractExists
        currentPhase="game-end"
        onOpenEndOfGame={onOpenEndOfGame}
        onGoToLobby={onGoToLobby}
      />
    );
    expect(document.querySelector('.playerAvatar--currentTurn')).toBeNull();
    expect(screen.queryByRole('button', { name: /^Round/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'End Turn' })).toBeNull();
    expect(screen.queryByText('Your turn')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Game ended' }));
    expect(onOpenEndOfGame).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Go to Lobby' }));
    expect(onGoToLobby).toHaveBeenCalled();
  });
});

describe('EndOfGameSheet', () => {
  test('shows the final round’s debt service, with nothing about what’s next', () => {
    const roundReport = { round: 12, routesAdded: {}, marketExpired: [], marketAdded: [], marketLastRound: [], debtService: { '0': { paid: 3000, borrowed: 5000, shortfall: 3000, sold: [] } } };
    const game = { ...G, roundReport, players: [['0', player({ bankruptcies: 1, railroadsAcquired: 12 })], ...G.players.slice(1)] } as GameState;
    render(<EndOfGameSheet G={game} playerID="0" onClose={() => {}} />);
    const box = screen.getByRole('region', { name: 'Debt service' });
    expect(box).toHaveTextContent('Charged at the end of round 12');
    expect(box).toHaveTextContent('$5K went on');
    expect(box).not.toHaveTextContent(/due/i);
    expect(within(screen.getByRole('group', { name: 'Your scoring' })).getByText('Bankruptcy')).toBeInTheDocument();
  });

  test('has no debt service box when the final round charged none', () => {
    render(<EndOfGameSheet G={G} playerID="0" onClose={() => {}} />);
    expect(screen.queryByRole('region', { name: 'Debt service' })).toBeNull();
  });

  test('reports the winner, with the West Coast bonus for the player who reached it first', () => {
    render(<EndOfGameSheet G={{ ...G, westCoastFirst: '2' }} playerID="0" onClose={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Ben wins with 41 railroad ties.');
    expect(within(screen.getByRole('group', { name: "Cy's scoring" })).getByText('West Coast')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: "Cy's scoring" })).getByText('25 ties')).toBeInTheDocument();
  });

  test('a tie for first is reported as one, with the table’s tiebreakers', () => {
    const tied = { ...G, players: [G.players[0], G.players[1], ['2', player({ name: 'Cy', railroadsAcquired: 41 })]] } as GameState;
    render(<EndOfGameSheet G={tied} playerID="0" onClose={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Ben and Cy tie for the win with 41 railroad ties. Break the tie at the table');
  });

  test('ranks everyone, then shows this player’s scoring, then the others’ in rank order', () => {
    render(<EndOfGameSheet G={G} playerID="0" onClose={() => {}} />);
    const standings = within(screen.getByRole('list', { name: 'Standings' })).getAllByRole('listitem');
    // Rank (shown, then said), avatar initial, name, ties.
    expect(standings.map((li) => li.textContent)).toEqual([
      '1Place 1:BBen41 ties',
      '2Place 2:CCy22 ties',
      '3Place 3:AAda (you)12 ties',
    ]);
    const breakdowns = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'));
    expect(breakdowns).toEqual(['Your scoring', "Ben's scoring", "Cy's scoring"]);
    expect(within(screen.getByRole('group', { name: "Cy's scoring" })).getByText('Regional Office')).toBeInTheDocument();
  });
});
