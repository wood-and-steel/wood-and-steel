/// <reference types="@testing-library/jest-dom" />
/** Game end on Home: the toolbar's "Game ended" label and Go to Lobby, and the final scores sheet. */
import React from 'react';
import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { newPlayerProps } from '../stores/playerDefaults';
import type { GameContext, GameState, PlayerProps } from '../stores/gameStore';
import { PlayerToolbar } from './PlayerToolbar';
import { EndOfGameSheet } from './EndOfGameSheet';
import { WestCoastSheet } from './WestCoastSheet';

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

describe('WestCoastSheet', () => {
  test('asks who reached the west coast first, with a button per player and Nobody', () => {
    const onAnswer = vi.fn();
    render(<WestCoastSheet G={G} ctx={ctx} onAnswer={onAnswer} onClose={() => {}} />);
    expect(screen.getByText('Who reached the west coast first?')).toBeInTheDocument();
    const choices = within(screen.getByRole('group', { name: 'Who reached the west coast first?' })).getAllByRole('button');
    expect(choices.map((b) => b.textContent)).toEqual(['AAda', 'BBen', 'CCy', 'Nobody']);
    fireEvent.click(screen.getByRole('button', { name: /Cy/ }));
    expect(onAnswer).toHaveBeenLastCalledWith('2');
    fireEvent.click(screen.getByRole('button', { name: 'Nobody' }));
    expect(onAnswer).toHaveBeenLastCalledWith(null);
  });
});

describe('EndOfGameSheet', () => {
  test('reports the winner, with the West Coast bonus for the player named', () => {
    const onChange = vi.fn();
    render(<EndOfGameSheet G={{ ...G, westCoastFirst: '2' }} playerID="0" onChangeWestCoast={onChange} onClose={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Ben wins with 41 railroad ties.');
    expect(within(screen.getByRole('group', { name: "Cy's scoring" })).getByText('West Coast')).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: "Cy's scoring" })).getByText('25 ties')).toBeInTheDocument();
    expect(screen.getByText('First to reach the west coast: Cy')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Change' }));
    expect(onChange).toHaveBeenCalled();
  });

  test('a tie for first is reported as one, with the table’s tiebreakers', () => {
    const tied = { ...G, westCoastFirst: null, players: [G.players[0], G.players[1], ['2', player({ name: 'Cy', railroadsAcquired: 41 })]] } as GameState;
    render(<EndOfGameSheet G={tied} playerID="0" onChangeWestCoast={() => {}} onClose={() => {}} />);
    expect(screen.getByRole('status')).toHaveTextContent('Ben and Cy tie for the win with 41 railroad ties. Break the tie at the table');
    expect(screen.getByText('First to reach the west coast: Nobody')).toBeInTheDocument();
  });

  test('ranks everyone, then shows this player’s scoring, then the others’ in rank order', () => {
    render(<EndOfGameSheet G={{ ...G, westCoastFirst: null }} playerID="0" onChangeWestCoast={() => {}} onClose={() => {}} />);
    const standings = within(screen.getByRole('list', { name: 'Standings' })).getAllByRole('listitem');
    // Rank, avatar initial, name, ties.
    expect(standings.map((li) => li.textContent)).toEqual(['1BBen41 ties', '2CCy22 ties', '3AAda (you)12 ties']);
    const breakdowns = screen.getAllByRole('group').map((g) => g.getAttribute('aria-label'));
    expect(breakdowns).toEqual(['Your scoring', "Ben's scoring", "Cy's scoring"]);
    expect(within(screen.getByRole('group', { name: "Cy's scoring" })).getByText('Regional Office')).toBeInTheDocument();
  });
});
