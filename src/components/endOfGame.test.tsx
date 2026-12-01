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
  test('ranks everyone, then shows this player’s scoring, then the others’ in rank order', () => {
    render(<EndOfGameSheet G={G} playerID="0" onClose={() => {}} />);
    const standings = within(screen.getByRole('list', { name: 'Standings' })).getAllByRole('listitem');
    // Rank, avatar initial, name, ties.
    expect(standings.map((li) => li.textContent)).toEqual(['1BBen41 ties', '2CCy22 ties', '3AAda (you)12 ties']);
    const breakdowns = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'));
    expect(breakdowns).toEqual(['Your scoring', "Ben's scoring", "Cy's scoring"]);
    expect(within(screen.getByRole('group', { name: "Cy's scoring" })).getByText('Regional Office')).toBeInTheDocument();
    expect(screen.getByText('Add 3 railroad ties to the first player to reach the west coast.')).toBeInTheDocument();
  });
});
