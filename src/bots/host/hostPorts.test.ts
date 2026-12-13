import { beforeEach, describe, expect, test } from 'vitest';
import { useGameStore, type GameContext, type GameState } from '../../stores/gameStore';
import { getCachedLastModified, saveGameState } from '../../utils/gameManager';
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

  test("accepts another player's cargo merged into the save, and keeps it when re-saving or restoring", async () => {
    const before = snapshot();
    const after = withTurn(before, '1', 1);
    // Player 0 records cargo off turn on their device while the bot (player 1) moves.
    const withCargo = {
      G: { ...after.G, players: after.G.players.map(([id, p]) => [id, id === '0' ? { ...p, cargo: ['wine', null] } : p]) },
      ctx: after.ctx,
    } as typeof after;
    await game.storage.saveGame(game.code, withCargo as never, getCachedLastModified(game.code));
    // Matches at once: no re-save that would erase the cargo.
    await waitForSavedGame(game.code, after, { clock: fastClock, resaveAfterMs: 0 });
    const stored = await game.storage.loadGame(game.code);
    expect((stored!.G as unknown as GameState).players[0][1].cargo).toEqual(['wine', null]);

    useGameStore.setState(withCargo);
    await settleStore(after, fastClock, 150, 300);
    expect(useGameStore.getState().G.players[0][1].cargo).toEqual(['wine', null]);

    // A rewound store is restored with the cargo it shows, not the bot's snapshot without it.
    useGameStore.setState({ G: withCargo.G, ctx: before.ctx });
    await settleStore(after, fastClock, 150, 300);
    expect(useGameStore.getState().ctx.currentPlayer).toBe('1');
    expect(useGameStore.getState().G.players[0][1].cargo).toEqual(['wine', null]);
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
