/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { WaitingForPlayersScreen } from './WaitingForPlayersScreen';
import { StorageProvider } from '../providers/StorageProvider';
import {
  assignPlayerSeat,
  createNewGame,
  deleteGame,
  getGameMetadata,
  orderedSeatKeys,
  removePlayerSeat,
  seatColors,
  updatePlayerName,
  type GameMetadata,
} from '../utils/gameManager';
import { PLAYER_AVATAR_COLORS } from '../utils/playerAvatar';
import { setStorageAdapter } from '../utils/storage';
import { MemoryStorageAdapter } from '../utils/storage/memoryStorageAdapter.testHelper';

const HOST = 'host-device';
const [GOLD, RED, , GREEN] = PLAYER_AVATAR_COLORS;
const adapter = new MemoryStorageAdapter();
let code: string;

async function metadata(): Promise<GameMetadata> {
  return (await getGameMetadata(code)) as unknown as GameMetadata;
}

async function renderScreen(
  deviceId: string,
  props: { onRemoved?: () => void; onGameCancelled?: () => void } = {}
) {
  localStorage.setItem('device_id', deviceId);
  await act(async () => {
    render(
      <StorageProvider>
        <WaitingForPlayersScreen gameCode={code} numPlayers={4} {...props} />
      </StorageProvider>
    );
  });
  await screen.findByText(/Players \(3\/4\)/);
}

function playerRows(): string[] {
  const list = screen.getByRole('list', { name: /^Players/ });
  return within(list)
    .getAllByRole('listitem')
    .map((row) => row.querySelector('.waitingScreen__playerName')?.textContent ?? '');
}

beforeEach(async () => {
  localStorage.clear();
  adapter.clear();
  setStorageAdapter(adapter);
  code = await createNewGame({ hostDeviceId: HOST, numPlayers: 4, hostPlayerName: 'Hana' });
  await assignPlayerSeat(code, 'ana');
  await updatePlayerName(code, 'ana', 'Ana');
  await assignPlayerSeat(code, 'ben');
  await updatePlayerName(code, 'ben', 'Ben');
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('Your name', () => {
  test('changes only with Save, and Cancel puts it back', async () => {
    await renderScreen('ana');
    const input = screen.getByLabelText('Your name');
    const save = screen.getByRole('button', { name: 'Save' });
    const cancel = screen.getByRole('button', { name: 'Cancel' });
    expect(save).toBeDisabled();
    expect(cancel).toBeDisabled();

    fireEvent.change(input, { target: { value: 'Annie' } });
    expect(save).toBeEnabled();
    fireEvent.click(cancel);
    expect(input).toHaveValue('Ana');
    expect((await metadata()).playerSeats!.ana.playerName).toBe('Ana');

    fireEvent.change(input, { target: { value: 'Annie' } });
    fireEvent.blur(input);
    expect((await metadata()).playerSeats!.ana.playerName).toBe('Ana');
    await act(async () => {
      fireEvent.click(save);
    });
    await waitFor(async () => expect((await metadata()).playerSeats!.ana.playerName).toBe('Annie'));
    expect(screen.getByText('Saved')).toBeInTheDocument();
  });

  test('Cancel restores a cleared name', async () => {
    await renderScreen('ana');
    const input = screen.getByLabelText('Your name');
    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(input).toHaveValue('Ana');
  });

  test('Enter saves and Escape cancels', async () => {
    await renderScreen('ana');
    const input = screen.getByLabelText('Your name');
    fireEvent.change(input, { target: { value: 'Zed' } });
    fireEvent.keyDown(input, { key: 'Escape' });
    expect(input).toHaveValue('Ana');

    fireEvent.change(input, { target: { value: 'Annie' } });
    await act(async () => {
      fireEvent.keyDown(input, { key: 'Enter' });
    });
    await waitFor(async () => expect((await metadata()).playerSeats!.ana.playerName).toBe('Annie'));
  });
});

describe('Your color', () => {
  test('taking a color moves its owner to the first free color', async () => {
    await renderScreen('ana');
    expect(screen.getByRole('button', { name: 'Red, your color' })).toHaveAttribute('aria-pressed', 'true');

    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: "Gold, Hana's color" }));
    });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Gold, your color' })).toBeInTheDocument());
    expect(seatColors(await metadata())).toMatchObject({ ana: GOLD, [HOST]: GREEN });
    expect(screen.getByRole('button', { name: 'Red, free' })).toBeInTheDocument();
    expect(seatColors(await metadata()).ben).not.toBe(RED);
  });
});

describe('Seat order (host)', () => {
  test('players see the order but not the host controls', async () => {
    await renderScreen('ana');
    expect(playerRows()).toEqual(['Hana (Host)', 'Ana (You)', 'Ben', 'Open seat']);
    expect(screen.queryByRole('button', { name: 'Shuffle' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Options for/ })).not.toBeInTheDocument();
  });

  test('the host moves a player down and up with the row menu', async () => {
    await renderScreen(HOST);
    fireEvent.click(screen.getByRole('button', { name: 'Options for Ana' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Move down' }));
    });
    await waitFor(async () => expect(orderedSeatKeys(await metadata())).toEqual([HOST, 'ben', 'ana']));
    await waitFor(() => expect(playerRows()).toEqual(['Hana (You)', 'Ben', 'Ana', 'Open seat']));

    fireEvent.click(screen.getByRole('button', { name: 'Options for Ben' }));
    expect(screen.getByRole('menuitem', { name: 'Move up' })).not.toHaveAttribute('aria-disabled');
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Move up' }));
    });
    await waitFor(async () => expect(orderedSeatKeys(await metadata())).toEqual(['ben', HOST, 'ana']));
  });

  test('the first row cannot move up, the last cannot move down, and the host cannot remove themself', async () => {
    await renderScreen(HOST);
    fireEvent.click(screen.getByRole('button', { name: 'Options for Hana' }));
    // Unavailable items stay in the menu, reachable, and say so (aria-disabled).
    const menu = screen.getByRole('menu', { name: 'Options for Hana' });
    expect(within(menu).getByRole('menuitem', { name: 'Move up' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(menu).getByRole('menuitem', { name: 'Remove from game' })).toHaveAttribute('aria-disabled', 'true');
    expect(within(menu).getByRole('menuitem', { name: 'Move up' })).toHaveFocus();
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(within(menu).getByRole('menuitem', { name: 'Move down' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Options for Hana' }));

    fireEvent.click(screen.getByRole('button', { name: 'Options for Ben' }));
    expect(screen.getByRole('menuitem', { name: 'Move down' })).toHaveAttribute('aria-disabled', 'true');
  });

  test('the host removes a player', async () => {
    await renderScreen(HOST);
    fireEvent.click(screen.getByRole('button', { name: 'Options for Ben' }));
    await act(async () => {
      fireEvent.click(screen.getByRole('menuitem', { name: 'Remove from game' }));
    });
    await waitFor(async () => expect(orderedSeatKeys(await metadata())).toEqual([HOST, 'ana']));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Options for Ben' })).toBeNull());
  });

  test('Shuffle writes a new order of the same seats', async () => {
    await renderScreen(HOST);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
    });
    random.mockRestore();
    // Fisher-Yates with every pick 0: [Hana, Ana, Ben] -> [Ana, Ben, Hana]
    await waitFor(async () => expect(orderedSeatKeys(await metadata())).toEqual(['ana', 'ben', HOST]));
  });

  test('Shuffle fades the list out and the rows back in, even when it deals the same order', async () => {
    await renderScreen(HOST);
    const list = screen.getByRole('list', { name: /^Players/ });
    vi.useFakeTimers();
    try {
      // Fisher-Yates with every pick 0.999 leaves [Hana, Ana, Ben] as it is
      vi.spyOn(Math, 'random').mockReturnValue(0.999);
      fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
      expect(list).toHaveClass('waitingScreen__playersList--shuffleOut');
      expect(playerRows()).toEqual(['Hana (You)', 'Ana', 'Ben', 'Open seat']);

      act(() => vi.advanceTimersByTime(200));
      expect(list).not.toHaveClass('waitingScreen__playersList--shuffleOut');
      expect(list).toHaveClass('waitingScreen__playersList--shuffleIn');
      const rows = within(list).getAllByRole('listitem');
      expect(rows.map((row) => row.style.getPropertyValue('--row-index'))).toEqual(['0', '1', '2', '3']);

      // Four rows: fade-ins start at 0, 100, 200 and 300 ms and last 200 ms
      act(() => vi.advanceTimersByTime(499));
      expect(list).toHaveClass('waitingScreen__playersList--shuffleIn');
      act(() => vi.advanceTimersByTime(1));
      expect(list.className).toBe('waitingScreen__playersList');
    } finally {
      vi.useRealTimers();
    }
    expect(orderedSeatKeys(await metadata())).toEqual([HOST, 'ana', 'ben']);
  });
});

test('a removed player is sent back to the lobby', async () => {
  const onRemoved = vi.fn();
  await renderScreen('ben', { onRemoved });
  await removePlayerSeat(code, HOST, 'ben');
  await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1), { timeout: 3000 });
});

test('when the host cancels the game, the other players are sent back to the lobby', async () => {
  const onGameCancelled = vi.fn();
  await renderScreen('ben', { onGameCancelled });
  await deleteGame(code);
  await waitFor(() => expect(onGameCancelled).toHaveBeenCalledTimes(1), { timeout: 3000 });
  expect(screen.queryByText('Failed to load game data')).toBeNull();
});

test('the host is not told their own cancelled game was cancelled', async () => {
  const onGameCancelled = vi.fn();
  await renderScreen(HOST, { onGameCancelled });
  await deleteGame(code);
  await new Promise((resolve) => setTimeout(resolve, 2500));
  expect(onGameCancelled).not.toHaveBeenCalled();
});

test('a failed load is an error, not a cancelled game', async () => {
  const onGameCancelled = vi.fn();
  await renderScreen('ben', { onGameCancelled });
  vi.spyOn(adapter, 'findGameMetadata').mockRejectedValue(new Error('statement timeout'));
  await screen.findByText('Failed to load game data', undefined, { timeout: 3000 });
  expect(onGameCancelled).not.toHaveBeenCalled();
});

test('a device with no seat when the screen loads is sent back to the lobby', async () => {
  const onRemoved = vi.fn();
  await removePlayerSeat(code, HOST, 'ben');
  localStorage.setItem('device_id', 'ben');
  await act(async () => {
    render(
      <StorageProvider>
        <WaitingForPlayersScreen gameCode={code} numPlayers={4} onRemoved={onRemoved} />
      </StorageProvider>
    );
  });
  await waitFor(() => expect(onRemoved).toHaveBeenCalledTimes(1));
});

test('Start Game waits for a pending reorder', async () => {
  await assignPlayerSeat(code, 'cleo');
  localStorage.setItem('device_id', HOST);
  await act(async () => {
    render(
      <StorageProvider>
        <WaitingForPlayersScreen gameCode={code} numPlayers={4} />
      </StorageProvider>
    );
  });
  const start = await screen.findByRole('button', { name: 'Start Game' });
  await waitFor(() => expect(start).toBeEnabled());

  // Hold the reorder's write until the test lets it go
  let releaseWrite!: () => void;
  const writeHeld = new Promise<void>((resolve) => {
    releaseWrite = resolve;
  });
  const write = adapter.updateGameMetadata.bind(adapter);
  const update = vi.spyOn(adapter, 'updateGameMetadata').mockImplementation(async (...args) => {
    await writeHeld;
    return write(...args);
  });

  // An unmocked shuffle can deal the same order (1 in 24 with four seats), and that writes nothing.
  // Fisher-Yates with every pick 0: [Hana, Ana, Ben, Cleo] -> [Ana, Ben, Cleo, Hana]
  const random = vi.spyOn(Math, 'random').mockReturnValue(0);
  fireEvent.click(screen.getByRole('button', { name: 'Shuffle' }));
  random.mockRestore();
  expect(start).toBeDisabled();

  await waitFor(() => expect(update).toHaveBeenCalled());
  expect(start).toBeDisabled();
  expect(orderedSeatKeys(await metadata())).toEqual([HOST, 'ana', 'ben', 'cleo']);

  await act(async () => {
    releaseWrite();
  });
  await waitFor(async () => expect(orderedSeatKeys(await metadata())).toEqual(['ana', 'ben', 'cleo', HOST]));
  await waitFor(() => expect(start).toBeEnabled());
});
