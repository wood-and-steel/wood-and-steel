/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useGameStore } from '../stores/gameStore';
import { StartingCitiesSheet } from './StartingCitiesSheet';

function setUp(numPlayers: number) {
  useGameStore.getState().resetState(numPlayers);
  const { G, ctx } = structuredClone({ G: useGameStore.getState().G, ctx: useGameStore.getState().ctx });
  G.players[1][1] = { ...G.players[1][1], name: 'Ben', activeCities: ['Norfolk', 'Raleigh'] };
  const onSelect = vi.fn();
  render(<StartingCitiesSheet G={G} ctx={ctx} onSelect={onSelect} />);
  return onSelect;
}

describe('StartingCitiesSheet', () => {
  test('lists every pair; bonuses for this player count get a second line', () => {
    setUp(4);
    expect(screen.getByRole('button', { name: 'New York & Philadelphia With a $3,000 starting cash bonus' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Montreal & Quebec City With a $4,000 starting cash bonus' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Boston & Portland ME' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Charleston & Savannah' })).toBeInTheDocument();
  });

  test('a taken pair says who took it and can’t be chosen', () => {
    setUp(5);
    expect(screen.getByText('Taken by Ben')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Norfolk & Raleigh/ })).toBeNull();
  });

  test('choosing a pair passes it on; there is no Close', () => {
    const onSelect = setUp(2);
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Boston & Portland ME' }));
    expect(onSelect).toHaveBeenCalledWith(['Boston', 'Portland ME']);
  });
});
