import React from 'react';
import { beforeEach, describe, expect, test } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { StorageProvider } from '../../providers/StorageProvider';
import { useGameStore, type GameState } from '../../stores/gameStore';
import { addBotSeat, assignPlayerSeat, assignPlayerIDs, createNewGame } from '../../utils/gameManager';
import { setStorageAdapter } from '../../utils/storage';
import { MemoryStorageAdapter } from '../../utils/storage/memoryStorageAdapter.testHelper';
import { setBotStatesAdapter } from '../state/botStatesAdapter';
import { loadBotStates } from '../state/botStatesSync';
import { MemoryBotStatesAdapter } from '../state/memoryBotStatesAdapter.testHelper';
import { BotRunner } from './BotRunner';
import { HOST as GAME_HOST, setUpHostGame } from '../runner/hostGame.testHelper';
import { normalizeBotStates } from '../state/botStates';

const HOST = 'host-device';
const storageAdapter = new MemoryStorageAdapter();
let botAdapter: MemoryBotStatesAdapter;
let code: string;

async function renderRunner(deviceId = HOST) {
  localStorage.setItem('device_id', deviceId);
  await act(async () => {
    render(
      <StorageProvider>
        <BotRunner gameCode={code} />
      </StorageProvider>
    );
  });
}

function setPhase(phase: string, currentPlayer?: string) {
  useGameStore.setState((s) => ({ ctx: { ...s.ctx, phase, ...(currentPlayer ? { currentPlayer } : {}) } }));
}

/** Let pending async work in the runner settle. */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
  });
}

beforeEach(async () => {
  localStorage.clear();
  storageAdapter.clear();
  setStorageAdapter(storageAdapter);
  botAdapter = new MemoryBotStatesAdapter();
  setBotStatesAdapter(botAdapter);
  useGameStore.getState().resetState(3);
  code = await createNewGame({ hostDeviceId: HOST, numPlayers: 3 });
});

describe('BotRunner: bot state setup', () => {
  test('host creates bot_states once the game has started', async () => {
    await addBotSeat(code, HOST, { name: 'Avery', strategy: 'builder' });
    await addBotSeat(code, HOST, { name: 'Sage', strategy: 'merchant' });
    const { assignments } = await assignPlayerIDs(code, HOST);
    // A human's turn, so the runner only sets up state here.
    setPhase('setup', assignments![HOST]);

    await renderRunner();

    await waitFor(async () => expect(await loadBotStates(code, botAdapter)).not.toBeNull());
    const { states } = (await loadBotStates(code, botAdapter))!;
    const botIDs = Object.entries(assignments!).filter(([seat]) => seat !== HOST).map(([, id]) => id);
    expect(Object.keys(states.bots).sort()).toEqual(botIDs.sort());
    expect(Object.values(states.bots).map((b) => b.name).sort()).toEqual(['Avery', 'Sage']);
  });

  test('does nothing before the game starts', async () => {
    await addBotSeat(code, HOST, { name: 'Avery', strategy: 'builder' });
    setPhase('waiting_for_players');
    await renderRunner();
    await settle();
    expect(botAdapter.saves).toBe(0);
  });

  test('does nothing on a non-host device', async () => {
    await addBotSeat(code, HOST, { name: 'Avery', strategy: 'builder' });
    await assignPlayerSeat(code, 'guest-device');
    await assignPlayerIDs(code, HOST);
    setPhase('setup');
    await renderRunner('guest-device');
    await settle();
    expect(botAdapter.saves).toBe(0);
  });

  test('does nothing in a game without bots', async () => {
    await assignPlayerSeat(code, 'guest-1');
    await assignPlayerSeat(code, 'guest-2');
    await assignPlayerIDs(code, HOST);
    setPhase('setup');
    await renderRunner();
    await settle();
    expect(botAdapter.saves).toBe(0);
  });
});

describe('BotRunner: playing turns', () => {
  async function renderFor(game: Awaited<ReturnType<typeof setUpHostGame>>) {
    localStorage.setItem('device_id', GAME_HOST);
    await act(async () => {
      render(
        <StorageProvider>
          <BotRunner gameCode={game.code} ports={game.ports} paceMs={0} retryMs={20} />
        </StorageProvider>
      );
    });
  }

  test('keeps retrying setup after a failure, showing the host why, then plays', async () => {
    const game = await setUpHostGame({ phase: 'setup' });
    const load = game.botAdapter.load.bind(game.botAdapter);
    let failures = 2;
    game.botAdapter.load = (code: string) =>
      failures-- > 0 ? Promise.reject(new Error('The bot_states table does not exist')) : load(code);
    await renderFor(game);
    expect(await screen.findByRole('alert')).toHaveTextContent('Bots paused: The bot_states table does not exist.');
    await waitFor(() => expect(useGameStore.getState().ctx.currentPlayer).toBe('1'));
    await waitFor(() => expect(screen.queryByRole('alert')).not.toBeInTheDocument());
  });

  test('plays the bot’s turn when it is current, then waits for the human', async () => {
    const game = await setUpHostGame({ phase: 'setup' });
    await renderFor(game);
    await waitFor(() => expect(useGameStore.getState().ctx.currentPlayer).toBe('1'));
    const me = useGameStore.getState().G.players.find(([id]) => id === '0')![1];
    expect(me.activeCities).toHaveLength(2);
    await settle();
    expect(useGameStore.getState().ctx.currentPlayer).toBe('1');
  });

  test('sells track for a bankrupt bot, and waits for a bankrupt human', async () => {
    const game = await setUpHostGame({
      phase: 'bankruptcy',
      players: {
        '0': { activeCities: ['Boston', 'Portland ME'], cash: 0, debt: 30000, track: ['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia'] },
        '1': { activeCities: ['Norfolk', 'Raleigh'], cash: 0, debt: 30000, track: ['Norfolk-Raleigh'] },
      },
      roundReport: {
        round: 9, routesAdded: {}, marketExpired: [], marketAdded: [], marketLastRound: [],
        debtService: { '0': { paid: 3000, borrowed: 0, shortfall: 3000 }, '1': { paid: 3000, borrowed: 0, shortfall: 3000 } },
      },
    });
    await renderFor(game);
    const charges = () => useGameStore.getState().G.roundReport!.debtService!;
    await waitFor(() => expect(charges()['0'].sold?.length).toBeGreaterThan(0));
    await settle();
    expect(charges()['1'].sold).toBeUndefined();
    expect(useGameStore.getState().ctx.phase).toBe('bankruptcy');
    const stored = await game.storage.loadGame(game.code);
    expect((stored!.G as unknown as GameState).roundReport!.debtService!['0'].sold).toEqual(charges()['0'].sold);
  });

  test('keeps a heartbeat on each bot', async () => {
    const game = await setUpHostGame({ phase: 'play', currentPlayer: '1' });
    await renderFor(game);
    await waitFor(() =>
      expect(normalizeBotStates(game.botAdapter.rows.get(game.code)!.state).bots['0'].runnerSeenAt).not.toBeNull()
    );
  });
});

