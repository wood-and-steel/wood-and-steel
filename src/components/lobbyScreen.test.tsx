/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { describe, test, expect, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { LobbyScreen } from './LobbyScreen';
import { useLobbyStore } from '../stores/lobbyStore';
import { getListedPlayerNames, isDeviceInGame } from '../utils/gameManager';
import { formatGameStatus } from '../utils/formatPhase';
import type { GameListItem } from '../utils/storage/storageAdapter';

const MY_DEVICE = 'device-mine';

vi.mock('../providers/StorageProvider', () => ({
  useStorage: () => ({ getDeviceId: () => MY_DEVICE, joinGame: vi.fn() }),
}));

function game(overrides: Partial<GameListItem>): GameListItem {
  return {
    code: 'ABCD',
    phase: 'play',
    turn: 1,
    numPlayers: 2,
    lastModified: '2026-12-01T12:00:00Z',
    playerNames: [],
    metadata: { gameMode: 'byod', playerSeats: {} },
    ...overrides,
  };
}

describe('getListedPlayerNames', () => {
  test('uses the names in the game state', () => {
    expect(getListedPlayerNames(game({ playerNames: ['Ada', 'Bo'] }))).toEqual(['Ada', 'Bo']);
  });

  test('falls back to seat names in join order before the game starts', () => {
    const metadata = {
      gameMode: 'byod',
      playerSeats: {
        b: { joinedAt: '2026-12-01T12:05:00Z', playerName: 'Second' },
        a: { joinedAt: '2026-12-01T12:00:00Z', playerName: 'First' },
      },
    };
    expect(getListedPlayerNames(game({ metadata }))).toEqual(['First', 'Second']);
  });
});

describe('isDeviceInGame', () => {
  test('is true only for a device with a seat', () => {
    const metadata = { gameMode: 'byod', playerSeats: { [MY_DEVICE]: { joinedAt: '', playerName: 'Me' } } };
    expect(isDeviceInGame(metadata, MY_DEVICE)).toBe(true);
    expect(isDeviceInGame(metadata, 'someone-else')).toBe(false);
    expect(isDeviceInGame(undefined, MY_DEVICE)).toBe(false);
  });
});

describe('LobbyScreen game list', () => {
  test('lists player names and highlights games this browser plays in', async () => {
    const games = [
      game({
        code: 'MINE',
        round: 4,
        playerNames: ['Ada', 'Bo', 'Cy'],
        metadata: { gameMode: 'byod', playerSeats: { [MY_DEVICE]: { joinedAt: '', playerName: 'Ada' } } },
      }),
      game({ code: 'THEM', phase: 'waiting_for_players', metadata: { gameMode: 'byod', playerSeats: {
        other: { joinedAt: '', playerName: 'Dee' },
      } } }),
    ];
    render(
      <MemoryRouter>
        <LobbyScreen gameManager={{ onListGames: async () => games, onDeleteGame: async () => true }} />
      </MemoryRouter>
    );

    const mineRow = (await screen.findByText('MINE')).closest('tr')!;
    const theirRow = screen.getByText('THEM').closest('tr')!;
    expect(within(mineRow).getByText('Ada, Bo, Cy')).toBeInTheDocument();
    expect(within(theirRow).getByText('Dee')).toBeInTheDocument();
    expect(within(mineRow).getByText('Round 4')).toBeInTheDocument();
    expect(within(theirRow).getByText('Setting up')).toBeInTheDocument();
    expect(mineRow).toHaveClass('lobbyGames__game--mine');
    expect(theirRow).not.toHaveClass('lobbyGames__game--mine');
  });
});

describe('LobbyScreen game list keyboard', () => {
  test('each game opens from a button named for its code, under column headers', async () => {
    const games = [
      game({
        code: 'MINE',
        metadata: { gameMode: 'byod', playerSeats: { [MY_DEVICE]: { joinedAt: '', playerName: 'Ada' } } },
      }),
    ];
    const onEnterGame = vi.fn(async () => {});
    render(
      <MemoryRouter>
        <LobbyScreen gameManager={{ onListGames: async () => games, onDeleteGame: async () => true }} onEnterGame={onEnterGame} />
      </MemoryRouter>
    );

    const open = await screen.findByRole('button', { name: 'Open game MINE, you play in it' });
    expect(screen.getByRole('columnheader', { name: 'Players' })).toBeInTheDocument();
    fireEvent.click(open);
    await waitFor(() => expect(onEnterGame).toHaveBeenCalledTimes(1));
    expect(onEnterGame).toHaveBeenCalledWith('MINE');
  });
});

describe('LobbyScreen new game and title', () => {
  test("names each new-game button for its player count, and the tab for the lobby", async () => {
    render(
      <MemoryRouter>
        <LobbyScreen gameManager={{ onListGames: async () => [], onDeleteGame: async () => true }} />
      </MemoryRouter>
    );
    expect(await screen.findByRole('button', { name: 'New 3-player game' })).toHaveTextContent('3');
    expect(document.title).toBe('Lobby · Wood & Steel');
  });
});

describe('LobbyScreen notice', () => {
  test('shows the notice as a status, not an error, until leaving the lobby', async () => {
    useLobbyStore.getState().setLobbyNotice('The host cancelled the game.');
    // StrictMode, as in index.tsx: in development it runs each effect, its cleanup, then the effect again
    const { unmount } = render(
      <React.StrictMode>
        <MemoryRouter>
          <LobbyScreen gameManager={{ onListGames: async () => [], onDeleteGame: async () => true }} />
        </MemoryRouter>
      </React.StrictMode>
    );
    expect(await screen.findByRole('status')).toHaveTextContent('The host cancelled the game.');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(useLobbyStore.getState().lobbyNotice).toBeNull();
    unmount();

    render(
      <MemoryRouter>
        <LobbyScreen gameManager={{ onListGames: async () => [], onDeleteGame: async () => true }} />
      </MemoryRouter>
    );
    await screen.findByText('No games found.');
    expect(screen.queryByRole('status')).toBeNull();
  });
});

describe('formatGameStatus', () => {
  test('reads Setting up, then the round, then Game over', () => {
    expect(formatGameStatus('waiting_for_players', undefined)).toBe('Setting up');
    expect(formatGameStatus('setup', 0)).toBe('Setting up');
    expect(formatGameStatus('play', 4)).toBe('Round 4');
    expect(formatGameStatus('game-end', 12)).toBe('Game over');
  });
});
