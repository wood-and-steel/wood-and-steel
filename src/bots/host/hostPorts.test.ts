import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useGameStore, type GameContext, type GameState } from '../../stores/gameStore';
import { pendingShortfall } from '../../rules/bankruptcy';
import { sellTrack } from '../../stores/gameActions';
import { clearCurrentGameCode, saveGameState } from '../../utils/gameManager';
import { runBotTurn } from '../runner/runTurn';
import { fastClock, setUpHostGame, type HostGame } from '../runner/hostGame.testHelper';
import { simplePolicy } from '../runner/simplePolicy.testHelper';
import { settleStore, stableStringify, waitForSavedGame } from './hostPorts';

let game: HostGame;
const snapshot = () => structuredClone({ G: useGameStore.getState().G, ctx: useGameStore.getState().ctx });
const withTurn = (s: { G: GameState; ctx: GameContext }, currentPlayer: string, playOrderPos: number) => ({
  G: s.G,
  ctx: { ...s.ctx, currentPlayer, playOrderPos },
});

beforeEach(async () => {
  useGameStore.getState().resetState(2);
  game = await setUpHostGame({ phase: 'play' });
});

describe('stableStringify', () => {
  test('ignores key order and undefined values', () => {
    expect(stableStringify({ b: 1, a: [{ d: undefined, c: 2 }] })).toBe(stableStringify({ a: [{ c: 2 }], b: 1 }));
  });
});

describe('echo-safe saving', () => {
  test('re-saves the state the move produced, not a rewound store', async () => {
    const before = snapshot();
    const after = withTurn(before, '1', 1);
    // The row and the store both still show the older state (a slow save landed last, then echoed back).
    useGameStore.setState(before);
    await waitForSavedGame(game.code, after, { clock: fastClock, resaveAfterMs: 0 });
    const stored = await game.storage.loadGame(game.code);
    expect((stored!.ctx as unknown as GameContext).currentPlayer).toBe('1');
  });

  test('restores the store if it stays rewound', async () => {
    const before = snapshot();
    const after = withTurn(before, '1', 1);
    useGameStore.setState(before);
    await settleStore(after, fastClock, 150, 300);
    expect(useGameStore.getState().ctx.currentPlayer).toBe('1');
  });
});

describe('settling before a turn', () => {
  test('a bot doesn’t act on a store a stale echo rewound to its turn', async () => {
    // Stored: it's the human's turn. Store: rewound to the bot's.
    const stored = withTurn(snapshot(), '1', 1);
    await saveGameState(game.code, stored.G, stored.ctx);
    useGameStore.setState(withTurn(snapshot(), '0', 0));
    expect(await runBotTurn({ playerID: '0', ports: game.ports, policy: simplePolicy, paceMs: 0 })).toBe('not-my-turn');
    expect(useGameStore.getState().ctx.currentPlayer).toBe('1');
  });

  test('a bot plays when the host’s own end-turn save lands after settling starts', async () => {
    // Stored: still the human's turn. Store: the human just ended the turn; the save is in flight.
    const before = withTurn(snapshot(), '1', 1);
    await saveGameState(game.code, before.G, before.ctx);
    const after = withTurn(snapshot(), '0', 0);
    useGameStore.setState(after);
    const loadGame = game.storage.loadGame.bind(game.storage);
    let loads = 0;
    game.storage.loadGame = async (code: string) => {
      const stored = await loadGame(code);
      if (++loads === 1) await saveGameState(game.code, after.G, after.ctx);
      return stored;
    };
    await game.ports.game.settle();
    expect(useGameStore.getState().ctx.currentPlayer).toBe('0');
  });
});

describe('a bankrupt player’s sale', () => {
  const TRACK = ['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia'];
  const SALE = ['Boston-Portland ME'];
  const pending = (G: unknown) => pendingShortfall(G as GameState, '0');
  const stored = async () => {
    const loading = game.storage.loadGame(game.code);
    if (vi.isFakeTimers()) await vi.advanceTimersByTimeAsync(0); // loadGame waits a tick
    return (await loading)!;
  };

  beforeEach(async () => {
    useGameStore.getState().resetState(2);
    game = await setUpHostGame({
      phase: 'bankruptcy',
      currentPlayer: '1',
      players: { '0': { activeCities: ['Boston'], cash: 0, debt: 30000, track: TRACK } },
      roundReport: {
        round: 9, routesAdded: {}, marketExpired: [], marketAdded: [], marketLastRound: [],
        debtService: { '0': { paid: 1000, borrowed: 0, shortfall: 1000 } },
      },
    });
  });
  afterEach(() => vi.useRealTimers());

  test('is saved again after a save that failed, until the stored game has it', async () => {
    vi.useFakeTimers();
    const save = game.storage.saveGame.bind(game.storage);
    let failures = 2;
    const saveGame = vi.fn(async (...args: Parameters<typeof save>) => (failures-- > 0 ? { success: false } : save(...args)));
    game.storage.saveGame = saveGame as typeof save;
    expect(sellTrack('0', SALE)).toBe(true);
    await vi.advanceTimersByTimeAsync(5000);
    expect(pending((await stored()).G)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(5000);
    expect(pending((await stored()).G)).toBeNull();
    await vi.advanceTimersByTimeAsync(60000);
    expect(saveGame).toHaveBeenCalledTimes(3);
  });

  test('is not saved again once this device has a newer stored game', async () => {
    vi.useFakeTimers();
    const save = game.storage.saveGame.bind(game.storage);
    let failures = 1;
    const saveGame = vi.fn(async (...args: Parameters<typeof save>) => (failures-- > 0 ? { success: false } : save(...args)));
    game.storage.saveGame = saveGame as typeof save;
    sellTrack('0', SALE);
    await vi.advanceTimersByTimeAsync(1000);
    const { G, ctx } = snapshot();
    await saveGameState(game.code, G, ctx);
    await vi.advanceTimersByTimeAsync(60000);
    expect(saveGame).toHaveBeenCalledTimes(2);
  });

  test('is never made in another game opened meanwhile', async () => {
    const before = snapshot();
    game.storage.loadGame = async () => {
      // The host leaves for a game whose player 0 is bankrupt too.
      clearCurrentGameCode();
      useGameStore.setState(before);
      return before as never;
    };
    await expect(game.ports.game.sellTrack('0', SALE)).rejects.toThrow('no longer the open game');
    expect(useGameStore.getState().G.players[0][1].track).toEqual(TRACK);
  });

  test('can’t be undone by the next player when the host catches up from the stored game', async () => {
    const before = snapshot();
    sellTrack('0', SALE);
    const after = snapshot();
    expect(after.ctx.phase).toBe('play');
    await saveGameState(game.code, after.G, after.ctx);
    // This device still shows the bankruptcy: the sale was another device's, and its update is late.
    useGameStore.setState({ ...before, turnStartSnapshot: before, hasMovedThisTurn: false });
    await game.ports.game.settle();
    expect(useGameStore.getState().ctx.phase).toBe('play');
    useGameStore.getState().undoCurrentTurn();
    expect(useGameStore.getState().ctx.phase).toBe('play');
    expect(pending(useGameStore.getState().G)).toBeNull();
  });
});
