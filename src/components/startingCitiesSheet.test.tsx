/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useGameStore } from '../stores/gameStore';
import { StartingCitiesSheet } from './StartingCitiesSheet';

function setUp(numPlayers: number, { benName = 'Ben', myCities = [] as string[] } = {}) {
  useGameStore.getState().resetState(numPlayers);
  const { G, ctx } = structuredClone({ G: useGameStore.getState().G, ctx: useGameStore.getState().ctx });
  G.players[0][1] = { ...G.players[0][1], activeCities: myCities };
  G.players[1][1] = { ...G.players[1][1], name: benName, activeCities: ['Norfolk', 'Raleigh'] };
  const onSelect = vi.fn();
  render(<StartingCitiesSheet G={G} ctx={ctx} playerID="0" onSelect={onSelect} />);
  return onSelect;
}

describe('StartingCitiesSheet', () => {
  test('lists every pair; bonuses and penalties for this player count get a second line', () => {
    setUp(4);
    expect(screen.getByRole('button', { name: 'New York & Philadelphia With a $3K starting cash bonus' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Montreal & Quebec City With a $4K starting cash bonus' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Boston & Portland ME With a $3K starting cash penalty' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Charleston & Savannah With a $4K starting cash bonus' })).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole('button', { name: 'Boston & Portland ME' }));
    expect(onSelect).toHaveBeenCalledWith(['Boston', 'Portland ME']);
  });
});
