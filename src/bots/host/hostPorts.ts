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
import { replacingState, useGameStore, type GameContext, type GameState } from '../../stores/gameStore';
import { pendingShortfall } from '../../rules/bankruptcy';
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

/** Put a known-good state in the store. */
function restoreStore(state: GameSnapshot): void {
  useGameStore.setState((current) => replacingState(current, structuredClone(state.G), structuredClone(state.ctx)));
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
 * Wait until the stored game is `expected`, the state a move produced. Moves save in the
 * background, and a save can be refused if the row moved on (another device saved first); if the
 * row is still different after a while, save `expected` once more. (Never the live store: a late
 * realtime echo of an older save may have rewound it.)
 */
export async function waitForSavedGame(
  code: string,
  expected: GameSnapshot,
  { clock, intervalMs = 150, resaveAfterMs = 3000, timeoutMs = 15000 }: WaitForSaveOptions
): Promise<void> {
  const key = snapshotKey(expected);
  let waited = 0;
  let resaved = false;
  for (;;) {
    const stored = await getStorageAdapter().loadGame(code);
    if (stored && snapshotKey(stored) === key) return;
    if (!resaved && waited >= resaveAfterMs) {
      resaved = true;
      await saveGameState(code, expected.G, expected.ctx);
      continue;
    }
    if (waited >= timeoutMs) throw new Error(`Game ${code} did not save within ${timeoutMs / 1000} seconds.`);
    await clock.sleep(intervalMs);
    waited += intervalMs;
  }
}

/**
 * Wait for the store to show `expected`: realtime echoes of this device's own saves may still be
 * arriving and briefly rewind it. If it hasn't caught up after a while, restore it.
 */
export async function settleStore(expected: GameSnapshot, clock: Clock, intervalMs = 150, restoreAfterMs = 2000): Promise<void> {
  const key = snapshotKey(expected);
  for (let waited = 0; snapshotKey(useGameStore.getState()) !== key; waited += intervalMs) {
    if (waited >= restoreAfterMs) {
      restoreStore(expected);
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
 * Does nothing once another game is open: the store is that game's.
 */
export async function settleOnStoredGame(code: string, clock: Clock, intervalMs = 150, restoreAfterMs = 2000): Promise<void> {
  for (let waited = 0; ; waited += intervalMs) {
    const stored = (await getStorageAdapter().loadGame(code)) as unknown as GameSnapshot | null;
    if (!stored?.G || !stored.ctx || getCurrentGameCode() !== code) return;
    if (snapshotKey(stored) === snapshotKey(useGameStore.getState())) return;
    if (waited >= restoreAfterMs) {
      restoreStore(stored);
      return;
    }
    await clock.sleep(intervalMs);
  }
}

/**
 * Sell a bankrupt player's track and wait until the stored game has the sale. Only this player's sale
 * counts, not the whole state as in waitForSavedGame: other bankrupt players sell at the same time,
 * and saving over the stored game again could undo theirs. If one of theirs was saved first, this
 * device's save was refused and its store now has their sale and not this one, so sell again.
 */
export async function sellAndWait(code: string, playerID: string, segments: string[], { clock, intervalMs = 150, timeoutMs = 15000 }: WaitForSaveOptions): Promise<void> {
  for (let waited = 0; ; waited += intervalMs) {
    // Checked every time: the host may open another game while this waits.
    if (getCurrentGameCode() !== code) throw new Error(`Game ${code} is no longer the open game.`);
    const pending = pendingShortfall(useGameStore.getState().G, playerID) !== null;
    if (pending && !gameActions.sellTrack(playerID, segments)) throw new Error(`Player ${playerID} can't make this sale.`);
    const stored = (await getStorageAdapter().loadGame(code)) as unknown as GameSnapshot | null;
    if (stored?.G && pendingShortfall(stored.G, playerID) === null) return;
    if (waited >= timeoutMs) throw new Error(`Game ${code} did not save within ${timeoutMs / 1000} seconds.`);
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
    case 'buyTrack':
      gameActions.buyTrack(move.args[0]);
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
    async sellTrack(playerID, segments) {
      await sellAndWait(code, playerID, segments, { clock });
      await settleOnStoredGame(code, clock);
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
