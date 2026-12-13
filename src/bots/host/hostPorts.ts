/**
 * Port implementations for the host's browser (docs/BOT_PLAN.md, Ports): moves go through the
 * app's own move functions on the shared store, the board row is edited directly, and bot
 * state is read and written with conditional saves.
 */
import { generatePrivateContractOffers } from '../../Contract';
import { seedBoardState, canSeedBoard } from '../../board/boardSeed';
import { saveBoardOp } from '../../board/boardRowOps';
import { getBoardStateAdapter } from '../../board/boardStateAdapter';
import * as gameActions from '../../stores/gameActions';
import { useGameStore, type GameContext, type GameState } from '../../stores/gameStore';
import { getCurrentGameCode, saveGameState } from '../../utils/gameManager';
import { serializeState } from '../../utils/stateSerialization';
import { getStorageAdapter } from '../../utils/storage';
import type { GameMove } from '../engine/actions';
import type { BotPorts, Clock, GamePort } from '../ports';
import { getBotStatesAdapter } from '../state/botStatesAdapter';
import { loadBotStates, updateBotStates } from '../state/botStatesSync';

/** JSON with sorted keys, so states compare equal however the database ordered them. */
export function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

type GameSnapshot = { G: GameState; ctx: GameContext };

function snapshotKey(state: { G: unknown; ctx: unknown }): string {
  return stableStringify(serializeState(state.G as Record<string, unknown>, state.ctx as Record<string, unknown>));
}

function storeState(): GameSnapshot {
  const { G, ctx } = useGameStore.getState();
  return structuredClone({ G, ctx });
}

/**
 * `expected` with every other player's cargo as `other` has it. Players record their own cargo off
 * turn, and the save queue merges it into the host's saves (utils/stateMerge), so the stored game
 * and the store can carry cargo the bot's move didn't. The bot's own cargo is never taken.
 */
export function withOthersCargo(expected: GameSnapshot, other: { G?: unknown } | null): GameSnapshot {
  const players = (other?.G as GameState | undefined)?.players;
  if (!Array.isArray(players)) return expected;
  const cargo = new Map(players.map(([id, p]) => [id, p?.cargo]));
  return {
    ...expected,
    G: {
      ...expected.G,
      players: expected.G.players.map(([id, p]) =>
        id !== expected.ctx.currentPlayer && cargo.get(id) !== undefined
          ? [id, { ...p, cargo: structuredClone(cargo.get(id)!) }]
          : [id, p]
      ) as GameState['players'],
    },
  };
}

/** Put a known-good state back in the store (keeping its other fields). */
function restoreStore(state: GameSnapshot): void {
  useGameStore.setState({ G: structuredClone(state.G), ctx: structuredClone(state.ctx) });
}

export interface WaitForSaveOptions {
  clock: Clock;
  /** Poll interval (ms). */
  intervalMs?: number;
  /** Re-save the expected state once if the stored game still differs after this long (ms). */
  resaveAfterMs?: number;
  /** Give up after this long (ms). */
  timeoutMs?: number;
}

/**
 * Wait until the stored game is `expected`, the state a move produced, give or take other
 * players' cargo (see withOthersCargo). Moves save in the background, and a save can be refused
 * if the row moved on (another device saved first); if the row is still different after a while,
 * save `expected` once more, with the other players' cargo as stored. (Never the live store: a
 * late realtime echo of an older save may have rewound it.)
 */
export async function waitForSavedGame(
  code: string,
  expected: GameSnapshot,
  { clock, intervalMs = 150, resaveAfterMs = 3000, timeoutMs = 15000 }: WaitForSaveOptions
): Promise<void> {
  let waited = 0;
  let resaved = false;
  for (;;) {
    const stored = await getStorageAdapter().loadGame(code);
    if (stored && snapshotKey(stored) === snapshotKey(withOthersCargo(expected, stored))) return;
    if (!resaved && waited >= resaveAfterMs) {
      resaved = true;
      const resave = withOthersCargo(expected, stored);
      await saveGameState(code, resave.G, resave.ctx);
      continue;
    }
    if (waited >= timeoutMs) throw new Error(`Game ${code} did not save within ${timeoutMs / 1000} seconds.`);
    await clock.sleep(intervalMs);
    waited += intervalMs;
  }
}

/**
 * Wait for the store to show `expected`, give or take other players' cargo: realtime echoes of
 * this device's own saves may still be arriving and briefly rewind it. If it hasn't caught up
 * after a while, restore it, keeping the other players' cargo it shows.
 */
export async function settleStore(expected: GameSnapshot, clock: Clock, intervalMs = 150, restoreAfterMs = 2000): Promise<void> {
  const matches = () => {
    const store = useGameStore.getState();
    return snapshotKey(store) === snapshotKey(withOthersCargo(expected, store));
  };
  for (let waited = 0; !matches(); waited += intervalMs) {
    if (waited >= restoreAfterMs) {
      restoreStore(withOthersCargo(expected, useGameStore.getState()));
      return;
    }
    await clock.sleep(intervalMs);
  }
}

/**
 * Wait for the store and the stored game to agree before a bot acts. Either may be ahead: a late
 * realtime echo can rewind the store, and the host's own last move (e.g. ending the turn) may
 * still be saving. So re-read the row while waiting, and if they still differ, restore the store
 * to the newest row (never the first one read, which may predate the host's move).
 */
export async function settleOnStoredGame(code: string, clock: Clock, intervalMs = 150, restoreAfterMs = 2000): Promise<void> {
  for (let waited = 0; ; waited += intervalMs) {
    const stored = (await getStorageAdapter().loadGame(code)) as unknown as GameSnapshot | null;
    if (!stored?.G || !stored.ctx) return;
    if (snapshotKey(stored) === snapshotKey(useGameStore.getState())) return;
    if (waited >= restoreAfterMs) {
      restoreStore(stored);
      return;
    }
    await clock.sleep(intervalMs);
  }
}

/** Call an app move by name, exactly as the UI would. */
export function callMove(move: GameMove): void {
  switch (move.name) {
    case 'generateStartingContract':
      return gameActions.generateStartingContract(move.args[0], move.args[1]);
    case 'toggleContractFulfilled':
      gameActions.toggleContractFulfilled(move.args[0], move.args[1]);
      return;
    case 'claimMarketContract':
      gameActions.claimMarketContract(move.args[0]);
      return;
    case 'fillMarketTableau':
      return gameActions.fillMarketTableau();
    case 'addContract':
      return gameActions.addContract(move.args[0], move.args[1], move.args[2]);
    case 'deleteContract':
      return gameActions.deleteContract(move.args[0]);
    case 'acquireIndependentRailroad':
      gameActions.acquireIndependentRailroad(move.args[0]);
      return;
    case 'claimHubCity':
      gameActions.claimHubCity(move.args[0]);
      return;
    case 'claimRegionalOffice':
      gameActions.claimRegionalOffice(move.args[0]);
      return;
    case 'endTurn':
      return gameActions.endTurn();
    case 'borrow':
      gameActions.borrow(move.args[0]);
      return;
    case 'repay':
      gameActions.repay(move.args[0]);
      return;
    case 'payForTrack':
      gameActions.payForTrack(move.args[0]);
      return;
    case 'buyEngine':
      gameActions.buyEngine(move.args[0], move.args[1]);
      return;
    case 'buyUpgrade':
      gameActions.buyUpgrade(move.args[0], move.args[1]);
      return;
    case 'setCargo':
      gameActions.setCargo(move.args[0], move.args[1]);
      return;
    case 'goFirstNextRound':
      gameActions.goFirstNextRound();
      return;
  }
}

export const browserClock: Clock = {
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => new Date().toISOString(),
};

export function createHostPorts(code: string, clock: Clock = browserClock): BotPorts {
  const game: GamePort = {
    getState: () => {
      const { G, ctx } = useGameStore.getState();
      return { G, ctx };
    },
    async applyMove(move) {
      if (getCurrentGameCode() !== code) throw new Error(`Game ${code} is no longer the open game.`);
      callMove(move);
      // Moves change the store at once; this is the state the move produced.
      const expected = storeState();
      await waitForSavedGame(code, expected, { clock });
      await settleStore(expected, clock);
    },
    settle: () => settleOnStoredGame(code, clock),
    privateContractOffers: () => {
      const { G, ctx } = useGameStore.getState();
      return generatePrivateContractOffers(G, ctx);
    },
  };

  return {
    game,
    board: {
      load: async () => (await getBoardStateAdapter().load(code))?.state ?? null,
      async apply(op) {
        const { G, ctx } = useGameStore.getState();
        await saveBoardOp(getBoardStateAdapter(), code, op, () => (canSeedBoard(G, ctx) ? seedBoardState(G, ctx) : null));
      },
    },
    bots: {
      load: async () => (await loadBotStates(code, getBotStatesAdapter()))?.states ?? null,
      update: async (change) => (await updateBotStates(code, change, { adapter: getBotStatesAdapter() })).states,
    },
    clock,
  };
}
