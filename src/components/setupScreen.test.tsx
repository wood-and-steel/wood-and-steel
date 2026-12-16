/// <reference types="@testing-library/jest-dom" />
/** Setup on the game page: the start-of-game report first, then the starting cities sheet. */
import React from 'react';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { WoodAndSteelState } from '../Board';
import { GameProvider } from '../providers/GameProvider';
import { useGameStore } from '../stores/gameStore';

const ERIE = {
  'Erie Railroad': { name: 'Erie Railroad', routes: [{ key: 'Cleveland-Pittsburgh', addedInRound: 0 }] },
};
const ERIE_MAP = 'Erie Railroad: starting route Cleveland – Pittsburgh';

const report = () => screen.queryByRole('heading', { name: 'Start of game' });
const cities = () => screen.queryByRole('heading', { name: 'Choose your starting cities' });

function setUp(playerID: string, railroads = {}) {
  useGameStore.getState().resetState(3);
  const { G, ctx } = useGameStore.getState();
  useGameStore.setState({
    G: { ...G, independentRailroads: railroads },
    ctx: { ...ctx, phase: 'setup', currentPlayer: '0', playOrder: ['0', '1', '2'], playOrderPos: 0 },
  });
  return render(
    <GameProvider playerID={playerID}>
      <WoodAndSteelState gameManager={{ currentGameCode: 'ABCDE' }} />
    </GameProvider>
  );
}

describe('setup screen', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  test('shows the start-of-game report on its own, then the starting cities sheet', () => {
    setUp('0', ERIE);
    expect(report()).toBeInTheDocument();
    expect(screen.getByRole('img', { name: ERIE_MAP })).toBeInTheDocument();
    expect(cities()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(report()).toBeNull();
    expect(cities()).toBeInTheDocument();
  });

  test('a waiting player gets the report too, and the starting cities sheet waits until they close it', () => {
    setUp('1', ERIE);
    expect(report()).toBeInTheDocument();
    act(() => useGameStore.setState((s) => ({ ctx: { ...s.ctx, currentPlayer: '1', playOrderPos: 1 } })));
    expect(report()).toBeInTheDocument();
    expect(cities()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(cities()).toBeInTheDocument();
  });

  test('Home says who is choosing to a waiting player, and nothing to the one choosing', () => {
    setUp('1', ERIE);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    expect(cities()).toBeNull();
    expect(screen.getByText(/^Waiting for .* to choose starting cities\.$/)).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: ERIE_MAP })).toBeNull();
    act(() => useGameStore.setState((s) => ({ ctx: { ...s.ctx, currentPlayer: '1', playOrderPos: 1 } })));
    expect(cities()).toBeInTheDocument();
    expect(screen.queryByText(/to choose starting cities\.$|^Choose your starting cities\.$/)).toBeNull();
  });

  test("a report seen in setup doesn't open again when setup ends, but the round label reopens it", () => {
    setUp('1', ERIE);
    fireEvent.click(screen.getByRole('button', { name: 'Done' }));
    act(() =>
      useGameStore.setState((s) => ({
        G: {
          ...s.G,
          roundReport: { round: 0, routesAdded: {}, marketExpired: [], marketAdded: [], marketLastRound: [] },
        },
        ctx: { ...s.ctx, phase: 'play', round: 1 },
      }))
    );
    expect(report()).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Round \d+$/ }));
    expect(report()).toBeInTheDocument();
  });

  test('with no railroads to show, goes straight to the starting cities', () => {
    setUp('0');
    expect(report()).toBeNull();
    expect(cities()).toBeInTheDocument();
  });
});
