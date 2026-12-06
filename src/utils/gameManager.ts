/**
 * Game Manager - Handles multiple game instances with unique four-letter codes
 * Works with Zustand store state persistence
 * Games are stored in Supabase via the storage adapter (see ./storage).
 */

import { getStorageAdapter } from './storage/index';
import { CloudUnavailableError } from './storage/cloudErrors';
import type { StorageAdapter, GameListItem } from './storage/storageAdapter';
import { serializeState } from './stateSerialization';
import type { SerializedState } from './stateSerialization';
import { shuffleArray } from './random';
import type { GameState, GameContext } from '../stores/gameStore';

/** localStorage key for this device's current game code. */
const CURRENT_GAME_KEY = 'current_game_cloud';

/**
 * Metadata stored per game. `gameMode` is always 'byod' for games this app creates;
 * rows created by older app versions may have another value and are rejected.
 */
export interface GameMetadata {
  /** Written by older app versions (from the device's clock); no longer kept up to date. Use the row's lastModified. */
  lastModified?: string;
  gameMode: string;
  hostDeviceId?: string;
  playerSeats?: Record<string, PlayerSeat>;
}

export interface PlayerSeat {
  joinedAt: string;
  playerName: string;
  playerID?: string;
  /** Present only on bot seats (playtest-only, docs/BOT_PLAN.md). Bot seats are keyed by BOT_SEAT_PREFIX, not a device ID. */
  bot?: BotSeatInfo;
}

/** A bot's base name ("Avery", shown as "Avery 🤖") and strategy ID. */
export interface BotSeatInfo {
  name: string;
  strategy: string;
}

/** Seat-key prefix for bot seats. Bots have no device, so their seats use `bot:<uuid>` keys. */
export const BOT_SEAT_PREFIX = 'bot:';

/** Result of assignPlayerSeat / updatePlayerName. */
export interface SeatAssignmentResult {
  success: boolean;
  error?: string;
  seat?: PlayerSeat;
}

/** Result of assignRandomPlayerIDs. */
export interface AssignPlayerIDsResult {
  success: boolean;
  error?: string;
  assignments?: Record<string, string>;
}

/** Five-letter code, consonants only (avoids accidental words). */
export function generateGameCode(): string {
  const letters = 'BCDFGHJKLMNPQRSTVWXYZ';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += letters.charAt(Math.floor(Math.random() * letters.length));
  }
  return code;
}

/** How many fresh codes createNewGame tries before giving up (each clash is 1 in 4 million per game). */
const CREATE_GAME_ATTEMPTS = 10;

export function normalizeGameCode(code: string): string {
  return code ? code.toUpperCase().trim() : '';
}

/** Valid format: 4 or 5 letters A–Z (case-insensitive). */
export function isValidGameCode(code: string): boolean {
  if (!code) return false;
  const normalized = normalizeGameCode(code);
  return /^[A-Z]{4,5}$/.test(normalized);
}

function getAdapter(): StorageAdapter {
  return getStorageAdapter();
}

/** Let "cloud unreachable" through to the UI, which shows it instead of "game not found". */
function rethrowIfCloudUnavailable(e: unknown): void {
  if (e instanceof CloudUnavailableError) {
    throw e;
  }
}

/** True for games created by this app (BYOD). Rows from older app versions return false. */
export function isSupportedGameMetadata(metadata: Record<string, unknown> | null | undefined): boolean {
  return metadata?.gameMode === 'byod';
}

/**
 * The names a game list shows for a game: the players in the game state, or, before the game
 * starts (when the state has none yet), the joined seats in join order.
 */
export function getListedPlayerNames(game: Pick<GameListItem, 'playerNames' | 'metadata'>): string[] {
  const names = game.playerNames.filter(Boolean);
  if (names.length > 0) return names;
  const seats = Object.values((game.metadata as Partial<GameMetadata>).playerSeats ?? {});
  return seats
    .slice()
    .sort((a, b) => a.joinedAt.localeCompare(b.joinedAt))
    .map((seat) => seat.playerName)
    .filter(Boolean);
}

/** Whether this device (browser) holds a seat in the game. */
export function isDeviceInGame(metadata: Record<string, unknown> | null | undefined, deviceId: string): boolean {
  const seats = (metadata as Partial<GameMetadata> | null | undefined)?.playerSeats;
  return !!deviceId && !!seats && Object.prototype.hasOwnProperty.call(seats, deviceId);
}

export async function switchToGame(
  code: string
): Promise<boolean> {
  const operation = 'switchToGame';

  if (!isValidGameCode(code)) {
    console.error(`[${operation}] Invalid game code format:`, code);
    return false;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();
    const exists = await adapter.gameExists(normalizedCode);
    if (!exists) {
      console.warn(`[${operation}] Game not found:`, normalizedCode);
      return false;
    }

    setCurrentGameCode(normalizedCode);
    return true;
  } catch (e) {
    rethrowIfCloudUnavailable(e);
    const err = e as Error;
    console.error(`[${operation}] Unexpected error switching to game "${normalizedCode}":`, err.message);
    console.error(`[${operation}] Error details:`, e);
    return false;
  }
}

export async function deleteGame(
  code: string
): Promise<boolean> {
  const operation = 'deleteGame';

  if (!isValidGameCode(code)) {
    console.error(`[${operation}] Invalid game code format:`, code);
    return false;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    return await getAdapter().deleteGame(normalizedCode);
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Unexpected error deleting game "${normalizedCode}":`, err.message);
    console.error(`[${operation}] Error details:`, e);
    return false;
  }
}

export async function listGameCodes(): Promise<string[]> {
  const games = await listGames();
  return games.map((game) => game.code).sort();
}

export async function gameExists(code: string): Promise<boolean> {
  if (!isValidGameCode(code)) {
    return false;
  }

  const normalizedCode = normalizeGameCode(code);
  const adapter = getAdapter();
  return await adapter.gameExists(normalizedCode);
}

export function getCurrentGameCode(): string | null {
  return localStorage.getItem(CURRENT_GAME_KEY);
}

export function setCurrentGameCode(code: string): void {
  const operation = 'setCurrentGameCode';

  if (!isValidGameCode(code)) {
    const error = new Error(`Invalid game code format: ${code}`);
    console.error(`[${operation}]`, error.message);
    throw error;
  }

  try {
    localStorage.setItem(CURRENT_GAME_KEY, normalizeGameCode(code));
  } catch (e) {
    const err = e as Error;
    const error = new Error(`Failed to set current game code: ${err.message}`);
    console.error(`[${operation}]`, error.message);
    console.error(`[${operation}] Error details:`, e);
    throw error;
  }
}

export function clearCurrentGameCode(): void {
  localStorage.removeItem(CURRENT_GAME_KEY);
}

/** Games with codes and basic info; sorted by lastModified descending (most recent first). */
export async function listGames(): Promise<GameListItem[]> {
  const operation = 'listGames';

  try {
    const adapter = getAdapter();
    return await adapter.listGames();
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Unexpected error listing games:`, err.message);
    console.error(`[${operation}] Error details:`, e);
    // Re-throw so callers (e.g. lobby) can surface cloud outages such as a paused Supabase project.
    throw e;
  }
}

export interface CreateNewGameOptions {
  hostDeviceId: string;
  numPlayers?: number;
  hostPlayerName?: string;
}

/** Create a new game hosted by `hostDeviceId`. It starts in waiting_for_players. */
export async function createNewGame(options: CreateNewGameOptions): Promise<string> {
  const operation = 'createNewGame';

  const { hostDeviceId, numPlayers = 3, hostPlayerName } = options;

  if (!hostDeviceId) {
    throw new Error('New games require a hostDeviceId');
  }

  try {
    const adapter = getAdapter();

    const initialHostName =
      hostPlayerName && hostPlayerName.trim() ? hostPlayerName.trim() : 'Host';
    const metadata: GameMetadata = {
      gameMode: 'byod',
      hostDeviceId,
      playerSeats: {
        [hostDeviceId]: {
          joinedAt: new Date().toISOString(),
          playerName: initialHostName,
        },
      },
    };

    const initialState: SerializedState = {
      G: { contracts: [], players: [], independentRailroads: {} },
      ctx: {
        phase: 'waiting_for_players',
        currentPlayer: '0',
        numPlayers,
        playOrder: Array.from({ length: numPlayers }, (_, i) => String(i)),
        playOrderPos: 0,
        turn: 0,
      },
    };

    // createGame never overwrites, so a clash with an existing game just means drawing again.
    for (let attempt = 0; attempt < CREATE_GAME_ATTEMPTS; attempt++) {
      const code = generateGameCode();
      const result = await adapter.createGame(code, initialState, metadata as unknown as Record<string, unknown>);
      if (result.codeTaken) {
        continue;
      }
      if (!result.success) {
        throw new Error('Failed to save new game to storage. Please check your connection and try again.');
      }

      setCurrentGameCode(code);
      if (result.lastModified) {
        advanceLastModified(code, result.lastModified);
      }
      console.info(
        `[${operation}] Created new game with code:`,
        code,
        `(numPlayers: ${numPlayers})`
      );
      return code;
    }

    throw new Error('Failed to generate unique game code after multiple attempts');
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Failed to create new game:`, err.message);
    console.error(`[${operation}] Error details:`, e);
    throw e;
  }
}

/**
 * Per game, the version (lastModified) of the stored state that this device's state is based on.
 * It only moves forward: when a save lands, when the game is loaded, and when a newer stored
 * state is applied (updateLastModifiedCache). A late answer can't move it back.
 */
const lastModifiedCache = new Map<string, string>();

/**
 * Per game, counts how often this device's state was replaced by a stored state it didn't save
 * (a load, another device's update, catching up after a conflict). Saves made from the same
 * replacement form one chain: each expects the version the one before it produced.
 */
const baseGenerations = new Map<string, number>();

/** How a queued save ended, for the save queued after it. */
interface SaveLink {
  saved: boolean;
  /** The stored version this device's state is based on after this save. */
  version: string | null;
  /** Refused because the stored state moved on; later saves in the same chain are stale too. */
  stale: boolean;
}

/** Per game, the last save queued. Saves run one at a time, in the order they're made. */
const lastQueuedSave = new Map<string, { generation: number; link: Promise<SaveLink> }>();

/** Move the cached version forward; true if `lastModified` was newer than what was cached. */
function advanceLastModified(normalizedCode: string, lastModified: string): boolean {
  const current = lastModifiedCache.get(normalizedCode);
  if (current && Date.parse(lastModified) <= Date.parse(current)) {
    return false;
  }
  lastModifiedCache.set(normalizedCode, lastModified);
  return true;
}

/** Called when a save didn't land because another device saved first; gets the stored state. */
export type SaveConflictListener = (
  code: string,
  state: SerializedState,
  lastModified: string
) => void;

const saveConflictListeners = new Set<SaveConflictListener>();

/** Hear about saves that lost to another device's save. Returns a function that stops listening. */
export function onSaveConflict(listener: SaveConflictListener): () => void {
  saveConflictListeners.add(listener);
  return () => {
    saveConflictListeners.delete(listener);
  };
}

/**
 * Save the game's state (its metadata is left alone). Saves for a game run in the order they're
 * made. Each lands only if the stored state is still the version this device last saw; if another
 * device saved first, nothing is written, this returns false, and onSaveConflict listeners get
 * the stored state so this device can catch up.
 */
export async function saveGameState(
  code: string,
  G: GameState,
  ctx: GameContext
): Promise<boolean> {
  const operation = 'saveGameState';

  if (!isValidGameCode(code)) {
    console.error(`[${operation}] Invalid game code format:`, code);
    return false;
  }

  const normalizedCode = normalizeGameCode(code);

  if (!G || typeof G !== 'object') {
    console.error(
      `[${operation}] Invalid G parameter for game "${normalizedCode}": expected object, got ${typeof G}`
    );
    return false;
  }

  if (!ctx || typeof ctx !== 'object') {
    console.error(
      `[${operation}] Invalid ctx parameter for game "${normalizedCode}": expected object, got ${typeof ctx}`
    );
    return false;
  }

  let state: SerializedState;
  try {
    // Serialize now: the store may move on before this save's turn in the queue.
    state = serializeState(
      G as unknown as Record<string, unknown>,
      ctx as unknown as Record<string, unknown>
    );
  } catch (e) {
    console.error(`[${operation}] Could not serialize state for game "${normalizedCode}":`, (e as Error).message);
    return false;
  }

  // A save made since the last replacement of this device's state follows the save before it
  // and expects the version that save produced. The first save after a replacement expects
  // the version of the state that replaced it.
  const generation = baseGenerations.get(normalizedCode) ?? 0;
  const previous = lastQueuedSave.get(normalizedCode);
  const chained = previous?.generation === generation;
  const base = lastModifiedCache.get(normalizedCode) ?? null;

  const link = (async (): Promise<SaveLink> => {
    const before = previous ? await previous.link : null;
    if (chained && before) {
      if (before.stale) {
        console.warn(
          `[${operation}] Game "${normalizedCode}": an earlier save from this state was refused, so this one is dropped too.`
        );
        return before;
      }
      return writeGameState(normalizedCode, state, before.version);
    }
    return writeGameState(normalizedCode, state, base);
  })();

  const queued = { generation, link };
  lastQueuedSave.set(normalizedCode, queued);
  void link.then(() => {
    if (lastQueuedSave.get(normalizedCode) === queued) {
      lastQueuedSave.delete(normalizedCode);
    }
  });
  return (await link).saved;
}

/** One queued save, expecting the stored state to be `expectedLastModified`. Never throws. */
async function writeGameState(
  normalizedCode: string,
  state: SerializedState,
  expectedLastModified: string | null
): Promise<SaveLink> {
  const operation = 'saveGameState';

  try {
    const result = await getAdapter().saveGame(normalizedCode, state, expectedLastModified);

    if (result.success) {
      if (result.lastModified) {
        advanceLastModified(normalizedCode, result.lastModified);
      }
      return { saved: true, version: result.lastModified ?? expectedLastModified, stale: false };
    }

    if (result.conflict) {
      console.warn(
        `[${operation}] Game "${normalizedCode}" was saved by another device first; this save was not applied.`
      );
      const { currentState, lastModified } = result;
      if (currentState && lastModified) {
        for (const listener of saveConflictListeners) {
          try {
            listener(normalizedCode, currentState, lastModified);
          } catch (e) {
            console.error(`[${operation}] Save conflict listener failed:`, (e as Error).message);
          }
        }
      }
    }
    // Refused (conflict, or the game is gone): later saves from the same state are stale.
    // Failed otherwise (e.g. network): the stored state didn't move, so later saves, which
    // include this one's change, can still expect the same version.
    const stale = result.conflict === true || result.notFound === true;
    return { saved: false, version: expectedLastModified, stale };
  } catch (e) {
    const err = e as Error;
    console.error(
      `[${operation}] Unexpected error saving state for game "${normalizedCode}":`,
      err.message
    );
    console.error(`[${operation}] Error details:`, e);
    return { saved: false, version: expectedLastModified, stale: false };
  }
}

/** The stored-state version this device's state is based on, if known. */
export function getCachedLastModified(code: string): string | null {
  return isValidGameCode(code) ? lastModifiedCache.get(normalizeGameCode(code)) ?? null : null;
}

export function clearLastModifiedCache(code: string): void {
  if (isValidGameCode(code)) {
    const normalizedCode = normalizeGameCode(code);
    lastModifiedCache.delete(normalizedCode);
  }
}

/**
 * Call after putting a stored state from elsewhere (realtime, a conflict) into the store.
 * Ignores versions that aren't newer, such as the echo of this device's own save.
 */
export function updateLastModifiedCache(code: string, lastModified: string): void {
  if (isValidGameCode(code) && lastModified) {
    const normalizedCode = normalizeGameCode(code);
    if (advanceLastModified(normalizedCode, lastModified)) {
      startNewSaveChain(normalizedCode);
    }
  }
}

/** This device's state was replaced: saves made from now on don't follow saves made before. */
function startNewSaveChain(normalizedCode: string): void {
  baseGenerations.set(normalizedCode, (baseGenerations.get(normalizedCode) ?? 0) + 1);
}

export async function loadGameState(
  code: string
): Promise<{ G: GameState; ctx: GameContext } | null> {
  const operation = 'loadGameState';

  if (!isValidGameCode(code)) {
    console.error(`[${operation}] Invalid game code format:`, code);
    return null;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();
    // Version first, then state: if a save lands in between, the version is older than the
    // state and this device's next save reports a conflict, instead of overwriting that save.
    const lastModified = await adapter.getLastModified(normalizedCode);
    const state = await adapter.loadGame(normalizedCode);

    if (state) {
      if (lastModified) {
        advanceLastModified(normalizedCode, lastModified);
      }
      startNewSaveChain(normalizedCode);
    }

    return state as { G: GameState; ctx: GameContext } | null;
  } catch (e) {
    rethrowIfCloudUnavailable(e);
    const err = e as Error;
    console.error(
      `[${operation}] Unexpected error loading state for game "${normalizedCode}":`,
      err.message
    );
    console.error(`[${operation}] Error details:`, e);
    console.error(`[${operation}] Stack trace:`, (e as Error).stack);
    return null;
  }
}

export const SeatAssignmentError = {
  INVALID_CODE: 'INVALID_CODE',
  GAME_NOT_FOUND: 'GAME_NOT_FOUND',
  WRONG_GAME_MODE: 'WRONG_GAME_MODE',
  GAME_FULL: 'GAME_FULL',
  ALREADY_JOINED: 'ALREADY_JOINED',
  GAME_STARTED: 'GAME_STARTED',
  NOT_JOINED: 'NOT_JOINED',
  NOT_HOST: 'NOT_HOST',
  NOT_A_BOT: 'NOT_A_BOT',
  INVALID_BOT: 'INVALID_BOT',
  UPDATE_FAILED: 'UPDATE_FAILED',
} as const;

export async function getGameMetadata(
  code: string
): Promise<Record<string, unknown> | null> {
  const operation = 'getGameMetadata';

  if (!isValidGameCode(code)) {
    console.error(`[${operation}] Invalid game code format:`, code);
    return null;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();
    return await adapter.getGameMetadata(normalizedCode);
  } catch (e) {
    const err = e as Error;
    console.error(
      `[${operation}] Error getting metadata for game "${normalizedCode}":`,
      err.message
    );
    return null;
  }
}

export async function updateGameMetadata(
  code: string,
  metadata: Record<string, unknown>
): Promise<boolean> {
  const operation = 'updateGameMetadata';

  if (!isValidGameCode(code)) {
    console.error(`[${operation}] Invalid game code format:`, code);
    return false;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();
    return await adapter.updateGameMetadata(normalizedCode, metadata);
  } catch (e) {
    const err = e as Error;
    console.error(
      `[${operation}] Error updating metadata for game "${normalizedCode}":`,
      err.message
    );
    return false;
  }
}

/** A metadata change decided from the game's current metadata: what to report, and what to write. */
interface MetadataDecision<R> {
  result: R;
  /** Keys to set; none means write nothing. */
  patch?: Record<string, unknown>;
}

/**
 * Decide a metadata change from the game's current metadata and write it. If another device
 * changes the metadata first, the adapter re-reads it and `decide` runs again, so checks like
 * "is there a free seat?" always see the metadata that's written over.
 * Returns `outcomes.notFound` if there's no such game, `outcomes.failed` if the write didn't land.
 */
async function updateMetadataWith<R>(
  normalizedCode: string,
  decide: (metadata: GameMetadata) => MetadataDecision<R>,
  outcomes: { notFound: R; failed: R }
): Promise<R> {
  const latest: { decision?: MetadataDecision<R> } = {};
  const written = await getAdapter().updateGameMetadata(normalizedCode, (current) => {
    latest.decision = decide(current as unknown as GameMetadata);
    return latest.decision.patch ?? null;
  });
  const { decision } = latest;
  if (!decision) return outcomes.notFound;
  if (decision.patch && !written) return outcomes.failed;
  return decision.result;
}

/** Outcomes for seat changes when the game is missing or the write fails. */
const SEAT_UPDATE_OUTCOMES = {
  notFound: { success: false, error: SeatAssignmentError.GAME_NOT_FOUND },
  failed: { success: false, error: SeatAssignmentError.UPDATE_FAILED },
} as const;

/** True once the host has started the game (playerIDs are assigned). */
function hasGameStarted(playerSeats: Record<string, PlayerSeat>): boolean {
  return Object.values(playerSeats).some((seat) => seat.playerID !== undefined);
}

export async function assignPlayerSeat(
  code: string,
  deviceId: string
): Promise<SeatAssignmentResult> {
  const operation = 'assignPlayerSeat';

  if (!isValidGameCode(code)) {
    console.error(`[${operation}] Invalid game code format:`, code);
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }

  if (!deviceId || typeof deviceId !== 'string') {
    console.error(`[${operation}] Invalid deviceId:`, deviceId);
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();

    const metadata = (await adapter.getGameMetadata(normalizedCode)) as unknown as GameMetadata | null;

    if (!metadata) {
      console.error(`[${operation}] Game not found:`, normalizedCode);
      return { success: false, error: SeatAssignmentError.GAME_NOT_FOUND };
    }

    if (!isSupportedGameMetadata(metadata as unknown as Record<string, unknown>)) {
      console.error(
        `[${operation}] Game "${normalizedCode}" uses an unsupported mode (${metadata.gameMode})`
      );
      return { success: false, error: SeatAssignmentError.WRONG_GAME_MODE };
    }

    const existingSeat = metadata.playerSeats?.[deviceId];
    if (existingSeat) {
      // Reconnection: device already has a seat
      console.info(
        `[${operation}] Device ${deviceId} already has a seat in game "${normalizedCode}" (reconnection)`
      );
      return { success: true, seat: existingSeat };
    }

    const state = await adapter.loadGame(normalizedCode);
    if (!state || !state.ctx) {
      console.error(`[${operation}] Could not load game state for "${normalizedCode}"`);
      return { success: false, error: SeatAssignmentError.GAME_NOT_FOUND };
    }

    const ctx = state.ctx as unknown as GameContext;
    const numPlayers = ctx.numPlayers ?? 3;

    const result = await updateMetadataWith<SeatAssignmentResult>(
      normalizedCode,
      (current) => {
        const playerSeats = current.playerSeats ?? {};

        if (playerSeats[deviceId]) {
          return { result: { success: true, seat: playerSeats[deviceId] } };
        }

        // Cannot join after playerIDs have been assigned (game started)
        if (hasGameStarted(playerSeats)) {
          console.error(
            `[${operation}] Game "${normalizedCode}" has already started (playerIDs assigned)`
          );
          return { result: { success: false, error: SeatAssignmentError.GAME_STARTED } };
        }

        const currentJoined = Object.keys(playerSeats).length;
        if (currentJoined >= numPlayers) {
          console.error(
            `[${operation}] Game "${normalizedCode}" is full (${currentJoined}/${numPlayers})`
          );
          return { result: { success: false, error: SeatAssignmentError.GAME_FULL } };
        }

        const seat: PlayerSeat = {
          joinedAt: new Date().toISOString(),
          playerName: numPlayers === 2 ? 'Guest' : `Guest ${currentJoined}`,
        };
        return {
          result: { success: true, seat },
          patch: { playerSeats: { ...playerSeats, [deviceId]: seat } },
        };
      },
      SEAT_UPDATE_OUTCOMES
    );

    if (result.success) {
      console.info(`[${operation}] Device ${deviceId} has a seat in game "${normalizedCode}"`);
    } else {
      console.error(`[${operation}] Could not seat device ${deviceId} in game "${normalizedCode}": ${result.error}`);
    }
    return result;
  } catch (e) {
    rethrowIfCloudUnavailable(e);
    const err = e as Error;
    console.error(
      `[${operation}] Unexpected error assigning seat for game "${normalizedCode}":`,
      err.message
    );
    return { success: false, error: SeatAssignmentError.UPDATE_FAILED };
  }
}

export async function updatePlayerName(
  code: string,
  deviceId: string,
  playerName: string
): Promise<{ success: boolean; error?: string }> {
  const operation = 'updatePlayerName';

  if (!isValidGameCode(code)) {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }

  if (!deviceId || typeof deviceId !== 'string') {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const result = await updateMetadataWith<{ success: boolean; error?: string }>(
      normalizedCode,
      (current) => {
        const playerSeats = current.playerSeats ?? {};
        if (!playerSeats[deviceId]) {
          console.error(
            `[${operation}] Device ${deviceId} does not have a seat in game "${normalizedCode}"`
          );
          return { result: { success: false, error: SeatAssignmentError.NOT_JOINED } };
        }
        return {
          result: { success: true },
          patch: {
            playerSeats: {
              ...playerSeats,
              [deviceId]: { ...playerSeats[deviceId], playerName: playerName || '' },
            },
          },
        };
      },
      SEAT_UPDATE_OUTCOMES
    );

    if (result.success) {
      console.info(
        `[${operation}] Updated player name for device ${deviceId} in game "${normalizedCode}" to "${playerName}"`
      );
    }
    return result;
  } catch (e) {
    const err = e as Error;
    console.error(
      `[${operation}] Unexpected error updating player name:`,
      err.message
    );
    return { success: false, error: SeatAssignmentError.UPDATE_FAILED };
  }
}

/** True for a bot seat (see addBotSeat). */
export function isBotSeat(seat: PlayerSeat | null | undefined): boolean {
  return seat?.bot != null;
}

/** Display name for a bot seat: "Avery 🤖". */
export function botSeatName(name: string): string {
  return `${name} 🤖`;
}

function newBotSeatKey(): string {
  const id =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${BOT_SEAT_PREFIX}${id}`;
}

/** Shared host-and-waiting checks for bot seat changes. Returns the metadata and numPlayers, or an error. */
async function loadForBotSeatChange(
  normalizedCode: string,
  hostDeviceId: string
): Promise<
  | { ok: true; metadata: GameMetadata; playerSeats: Record<string, PlayerSeat>; numPlayers: number }
  | { ok: false; error: string }
> {
  const adapter = getAdapter();
  const metadata = (await adapter.getGameMetadata(normalizedCode)) as unknown as GameMetadata | null;
  if (!metadata) return { ok: false, error: SeatAssignmentError.GAME_NOT_FOUND };
  if (!isSupportedGameMetadata(metadata as unknown as Record<string, unknown>)) {
    return { ok: false, error: SeatAssignmentError.WRONG_GAME_MODE };
  }
  if (metadata.hostDeviceId !== hostDeviceId) return { ok: false, error: SeatAssignmentError.NOT_HOST };

  const playerSeats = metadata.playerSeats ?? {};
  if (hasGameStarted(playerSeats)) {
    return { ok: false, error: SeatAssignmentError.GAME_STARTED };
  }

  const state = await adapter.loadGame(normalizedCode);
  if (!state || !state.ctx) return { ok: false, error: SeatAssignmentError.GAME_NOT_FOUND };
  const ctx = state.ctx as unknown as GameContext;
  if (ctx.phase !== 'waiting_for_players') return { ok: false, error: SeatAssignmentError.GAME_STARTED };

  return { ok: true, metadata, playerSeats, numPlayers: ctx.numPlayers ?? 3 };
}

/**
 * Host only, before the game starts: fill an open seat with a bot (playtest-only, docs/BOT_PLAN.md).
 * The caller chooses the bot's name and strategy; the seat is named "Name 🤖".
 */
export async function addBotSeat(
  code: string,
  hostDeviceId: string,
  bot: BotSeatInfo
): Promise<SeatAssignmentResult & { seatKey?: string }> {
  const operation = 'addBotSeat';

  if (!isValidGameCode(code) || !hostDeviceId) {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }
  const name = bot?.name?.trim();
  const strategy = bot?.strategy?.trim();
  if (!name || !strategy) {
    return { success: false, error: SeatAssignmentError.INVALID_BOT };
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const loaded = await loadForBotSeatChange(normalizedCode, hostDeviceId);
    if (!loaded.ok) {
      console.error(`[${operation}] Cannot add bot to game "${normalizedCode}": ${loaded.error}`);
      return { success: false, error: loaded.error };
    }

    const { numPlayers } = loaded;
    const seatKey = newBotSeatKey();
    const seat: PlayerSeat = {
      joinedAt: new Date().toISOString(),
      playerName: botSeatName(name),
      bot: { name, strategy },
    };

    const result = await updateMetadataWith<SeatAssignmentResult & { seatKey?: string }>(
      normalizedCode,
      (current) => {
        const playerSeats = current.playerSeats ?? {};
        if (hasGameStarted(playerSeats)) {
          return { result: { success: false, error: SeatAssignmentError.GAME_STARTED } };
        }
        if (Object.keys(playerSeats).length >= numPlayers) {
          return { result: { success: false, error: SeatAssignmentError.GAME_FULL } };
        }
        return {
          result: { success: true, seat, seatKey },
          patch: { playerSeats: { ...playerSeats, [seatKey]: seat } },
        };
      },
      SEAT_UPDATE_OUTCOMES
    );

    if (result.success) {
      console.info(`[${operation}] Added bot "${name}" (${strategy}) to game "${normalizedCode}"`);
    }
    return result;
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Unexpected error adding bot:`, err.message);
    return { success: false, error: SeatAssignmentError.UPDATE_FAILED };
  }
}

/** Host only, before the game starts: remove a bot seat. Human seats can't be removed this way. */
export async function removeBotSeat(
  code: string,
  hostDeviceId: string,
  seatKey: string
): Promise<{ success: boolean; error?: string }> {
  const operation = 'removeBotSeat';

  if (!isValidGameCode(code) || !hostDeviceId || !seatKey) {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const loaded = await loadForBotSeatChange(normalizedCode, hostDeviceId);
    if (!loaded.ok) {
      console.error(`[${operation}] Cannot remove bot from game "${normalizedCode}": ${loaded.error}`);
      return { success: false, error: loaded.error };
    }

    const result = await updateMetadataWith<{ success: boolean; error?: string }>(
      normalizedCode,
      (current) => {
        const playerSeats = current.playerSeats ?? {};
        if (hasGameStarted(playerSeats)) {
          return { result: { success: false, error: SeatAssignmentError.GAME_STARTED } };
        }
        const seat = playerSeats[seatKey];
        if (!seat) return { result: { success: false, error: SeatAssignmentError.NOT_JOINED } };
        if (!isBotSeat(seat)) return { result: { success: false, error: SeatAssignmentError.NOT_A_BOT } };

        const remaining = { ...playerSeats };
        delete remaining[seatKey];
        return { result: { success: true }, patch: { playerSeats: remaining } };
      },
      SEAT_UPDATE_OUTCOMES
    );

    if (result.success) {
      console.info(`[${operation}] Removed bot seat ${seatKey} from game "${normalizedCode}"`);
    }
    return result;
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Unexpected error removing bot:`, err.message);
    return { success: false, error: SeatAssignmentError.UPDATE_FAILED };
  }
}

export async function isHost(
  code: string,
  deviceId: string
): Promise<boolean> {
  const operation = 'isHost';

  if (!isValidGameCode(code) || !deviceId) {
    return false;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();
    const metadata = (await adapter.getGameMetadata(normalizedCode)) as unknown as GameMetadata | null;

    if (!metadata) {
      return false;
    }

    return metadata.hostDeviceId === deviceId;
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Error checking host status:`, err.message);
    return false;
  }
}

export async function getNumPlayersJoined(
  code: string
): Promise<{ joined: number; total: number } | null> {
  const operation = 'getNumPlayersJoined';

  if (!isValidGameCode(code)) {
    return null;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();

    const metadata = await adapter.getGameMetadata(normalizedCode);
    if (!metadata) {
      return null;
    }

    const state = await adapter.loadGame(normalizedCode);
    if (!state || !state.ctx) {
      return null;
    }

    const ctx = state.ctx as unknown as GameContext;
    const playerSeats = metadata.playerSeats ?? {};
    const joined = Object.keys(playerSeats).length;
    const total = ctx.numPlayers ?? 3; // joined from metadata, total from state

    return { joined, total };
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Error getting player count:`, err.message);
    return null;
  }
}

export async function allPlayersJoined(
  code: string
): Promise<boolean> {
  const counts = await getNumPlayersJoined(code);
  if (!counts) {
    return false;
  }
  return counts.joined >= counts.total;
}

/** Call when transitioning from waiting_for_players to setup. Shuffles playerIDs and assigns to joined devices (host only). */
export async function assignRandomPlayerIDs(
  code: string,
  deviceId: string
): Promise<AssignPlayerIDsResult> {
  const operation = 'assignRandomPlayerIDs';

  if (!isValidGameCode(code)) {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }

  if (!deviceId || typeof deviceId !== 'string') {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();

    const metadata = (await adapter.getGameMetadata(normalizedCode)) as unknown as GameMetadata | null;

    if (!metadata) {
      return { success: false, error: SeatAssignmentError.GAME_NOT_FOUND };
    }

    if (metadata.hostDeviceId !== deviceId) {
      console.error(
        `[${operation}] Device ${deviceId} is not the host of game "${normalizedCode}"`
      );
      return { success: false, error: SeatAssignmentError.NOT_HOST };
    }

    if (!isSupportedGameMetadata(metadata as unknown as Record<string, unknown>)) {
      return { success: false, error: SeatAssignmentError.WRONG_GAME_MODE };
    }

    const state = await adapter.loadGame(normalizedCode);
    if (!state || !state.ctx) {
      return { success: false, error: SeatAssignmentError.GAME_NOT_FOUND };
    }

    const ctx = state.ctx as unknown as GameContext;
    const numPlayers = ctx.numPlayers ?? 3;

    const result = await updateMetadataWith<AssignPlayerIDsResult>(
      normalizedCode,
      (current) => {
        const playerSeats = current.playerSeats ?? {};
        const deviceIds = Object.keys(playerSeats);

        if (deviceIds.length < numPlayers) {
          console.error(
            `[${operation}] Not all players have joined game "${normalizedCode}" (${deviceIds.length}/${numPlayers})`
          );
          return { result: { success: false, error: SeatAssignmentError.GAME_FULL } };
        }

        if (hasGameStarted(playerSeats)) {
          console.error(
            `[${operation}] PlayerIDs already assigned for game "${normalizedCode}"`
          );
          return { result: { success: false, error: SeatAssignmentError.GAME_STARTED } };
        }

        // Shuffle playerIDs then assign to devices in existing join order
        const playerIDs = Array.from({ length: numPlayers }, (_, i) => String(i));
        shuffleArray(playerIDs);

        const updatedPlayerSeats: Record<string, PlayerSeat> = {};
        const assignments: Record<string, string> = {};

        deviceIds.forEach((did, index) => {
          const playerID = playerIDs[index];
          updatedPlayerSeats[did] = {
            ...playerSeats[did],
            playerID,
          };
          assignments[did] = playerID;
        });

        return { result: { success: true, assignments }, patch: { playerSeats: updatedPlayerSeats } };
      },
      SEAT_UPDATE_OUTCOMES
    );

    if (result.success) {
      console.info(`[${operation}] Assigned random playerIDs for game "${normalizedCode}":`, result.assignments);
    }
    return result;
  } catch (e) {
    const err = e as Error;
    console.error(
      `[${operation}] Unexpected error assigning playerIDs:`,
      err.message
    );
    return { success: false, error: SeatAssignmentError.UPDATE_FAILED };
  }
}

/** PlayerID for device in BYOD game; null if device not joined or playerIDs not yet assigned. */
export async function getDevicePlayerID(
  code: string,
  deviceId: string
): Promise<string | null> {
  const operation = 'getDevicePlayerID';

  if (!isValidGameCode(code) || !deviceId) {
    return null;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();
    const metadata = (await adapter.getGameMetadata(normalizedCode)) as unknown as GameMetadata | null;

    if (!metadata?.playerSeats) {
      return null;
    }

    const seat = metadata.playerSeats[deviceId];
    if (!seat) {
      return null;
    }

    return seat.playerID ?? null;
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Error getting playerID:`, err.message);
    return null;
  }
}

export async function getDeviceSeat(
  code: string,
  deviceId: string
): Promise<PlayerSeat | null> {
  const operation = 'getDeviceSeat';

  if (!isValidGameCode(code) || !deviceId) {
    return null;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();
    const metadata = (await adapter.getGameMetadata(normalizedCode)) as unknown as GameMetadata | null;

    if (!metadata?.playerSeats) {
      return null;
    }

    return metadata.playerSeats[deviceId] ?? null;
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Error getting device seat:`, err.message);
    return null;
  }
}

export async function getPlayerSeats(
  code: string
): Promise<Record<string, PlayerSeat> | null> {
  const operation = 'getPlayerSeats';

  if (!isValidGameCode(code)) {
    return null;
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const adapter = getAdapter();
    const metadata = (await adapter.getGameMetadata(normalizedCode)) as unknown as GameMetadata | null;

    if (!metadata) {
      return null;
    }

    return metadata.playerSeats ?? {};
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Error getting player seats:`, err.message);
    return null;
  }
}
