/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useGameStore } from '../stores/gameStore';
import { PlayerBoard } from './PlayerBoard';
import { StartingCitiesSheet } from './StartingCitiesSheet';

const ERIE = {
  'Erie Railroad': { name: 'Erie Railroad', routes: [{ key: 'Cleveland-Pittsburgh', addedInRound: 0 }] },
};
const ERIE_MAP = 'Erie Railroad: starting route Cleveland – Pittsburgh';

function setUp(numPlayers: number, { benName = 'Ben', myCities = [] as string[], railroads = {} } = {}) {
  useGameStore.getState().resetState(numPlayers);
  const { G, ctx } = structuredClone({ G: useGameStore.getState().G, ctx: useGameStore.getState().ctx });
  G.players[0][1] = { ...G.players[0][1], activeCities: myCities };
  G.players[1][1] = { ...G.players[1][1], name: benName, activeCities: ['Norfolk', 'Raleigh'] };
  G.independentRailroads = railroads;
  const onSelect = vi.fn();
  render(<StartingCitiesSheet G={G} ctx={ctx} playerID="0" onSelect={onSelect} />);
  return onSelect;
}

describe('StartingCitiesSheet', () => {
  test('lists every pair with its starting cash for this player count', () => {
    setUp(4);
    expect(screen.getByRole('button', { name: 'New York & Philadelphia $13K starting cash' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Montreal & Quebec City $14K starting cash' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Boston & Portland ME $7K starting cash' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Charleston & Savannah $14K starting cash' })).toBeInTheDocument();
  });

  test('a taken pair says who took it and can’t be chosen', () => {
    setUp(5);
    expect(screen.getByText('Taken by Ben')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Norfolk & Raleigh/ })).toBeNull();
  });

  test('a pair taken by a player with a blank name is still taken', () => {
    setUp(5, { benName: '' });
    expect(screen.getByText('Taken by another player')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Norfolk & Raleigh/ })).toBeNull();
  });

  test('with cities already chosen (an older save), only the player’s own pair can be chosen', () => {
    const onSelect = setUp(3, { myCities: ['Boston', 'Portland ME'] });
    expect(screen.queryByRole('button', { name: /New York & Philadelphia/ })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Boston & Portland ME Your starting cities' }));
    expect(onSelect).toHaveBeenCalledWith(['Boston', 'Portland ME']);
  });

  test('choosing a pair passes it on; there is no Close', () => {
    const onSelect = setUp(2);
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Boston & Portland ME $10K starting cash' }));
    expect(onSelect).toHaveBeenCalledWith(['Boston', 'Portland ME']);
  });

  test('shows the independent railroads, so the choice can depend on where they are', () => {
    setUp(3, { railroads: ERIE });
    expect(screen.getByRole('img', { name: ERIE_MAP })).toBeInTheDocument();
  });

  test('leaves the railroads out when there are none', () => {
    setUp(3);
    expect(screen.queryByText(/independent railroads/i)).toBeNull();
  });
});

describe('Home during setup', () => {
  test('shows the independent railroads to a player waiting for another to choose', () => {
    useGameStore.getState().resetState(3);
    const { G, ctx } = structuredClone({ G: useGameStore.getState().G, ctx: useGameStore.getState().ctx });
    G.independentRailroads = ERIE;
    const waiting = ctx.playOrder.find((id) => id !== ctx.currentPlayer)!;
    const board = { G, ctx, playerID: waiting, startingContractExists: false, onToggleFulfilled: () => {} };
    const { rerender } = render(<PlayerBoard {...board} currentPhase="setup" />);
    expect(screen.getByText(/^Waiting for .* to choose starting cities\.$/)).toBeInTheDocument();
    expect(screen.getByRole('img', { name: ERIE_MAP })).toBeInTheDocument();
    rerender(<PlayerBoard {...board} currentPhase="play" />);
    expect(screen.queryByRole('img', { name: ERIE_MAP })).toBeNull();
  });
});
