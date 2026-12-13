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
import { mergeCargoChanges, sameState } from './stateMerge';
import { PLAYER_AVATAR_COLORS } from './playerAvatar';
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
  /**
   * Seat keys in the order the host set, which becomes the play order when the game starts.
   * Seats it leaves out (games from before it existed) follow in join order; see orderedSeatKeys.
   */
  seatOrder?: string[];
}

export interface PlayerSeat {
  joinedAt: string;
  playerName: string;
  playerID?: string;
  /** The seat's player color, one of PLAYER_AVATAR_COLORS. Missing on seats from before colors were chosen; see seatColors. */
  color?: string;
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

/** Result of chooseSeatColor: who had the color, and what they have now. */
export interface ChooseColorResult {
  success: boolean;
  error?: string;
  /** The seat that had the color, if any, and the color it has now: a free one, or the chooser's old one (a swap). */
  displaced?: { seatKey: string; color: string; swapped: boolean };
}

/** Result of assignPlayerIDs. */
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
 * starts (when the state has none yet), the joined seats in seat order.
 */
export function getListedPlayerNames(game: Pick<GameListItem, 'playerNames' | 'metadata'>): string[] {
  const names = game.playerNames.filter(Boolean);
  if (names.length > 0) return names;
  const metadata = game.metadata as Partial<GameMetadata>;
  const seats = metadata.playerSeats ?? {};
  return orderedSeatKeys(metadata)
    .map((key) => seats[key].playerName)
    .filter(Boolean);
}

type SeatMetadata = Partial<Pick<GameMetadata, 'playerSeats' | 'seatOrder'>> | null | undefined;

/**
 * Seat keys in seat order, which is the play order once the game starts: `seatOrder` first,
 * then any seat it leaves out, in join order. (`playerSeats` is a JSON object, whose key order
 * the database doesn't keep.)
 */
export function orderedSeatKeys(metadata: SeatMetadata): string[] {
  const seats = metadata?.playerSeats ?? {};
  const has = (key: string) => Object.prototype.hasOwnProperty.call(seats, key);
  const listed = (metadata?.seatOrder ?? []).filter((key, i, all) => has(key) && all.indexOf(key) === i);
  const rest = Object.keys(seats)
    .filter((key) => !listed.includes(key))
    .sort((a, b) => (seats[a].joinedAt ?? '').localeCompare(seats[b].joinedAt ?? ''));
  return [...listed, ...rest];
}

function firstFreeColor(used: Set<string>): string {
  return PLAYER_AVATAR_COLORS.find((c) => !used.has(c)) ?? PLAYER_AVATAR_COLORS[PLAYER_AVATAR_COLORS.length - 1];
}

/**
 * Each seat's color, by seat key: its own, or, for a seat without one (or that shares one with a
 * seat before it), the first color no other seat has.
 */
export function seatColors(metadata: SeatMetadata): Record<string, string> {
  const seats = metadata?.playerSeats ?? {};
  const keys = orderedSeatKeys(metadata);
  const colors: Record<string, string> = {};
  const used = new Set<string>();
  for (const key of keys) {
    const color = seats[key].color;
    if (color && !used.has(color)) {
      colors[key] = color;
      used.add(color);
    }
  }
  for (const key of keys) {
    if (colors[key]) continue;
    colors[key] = firstFreeColor(used);
    used.add(colors[key]);
  }
  return colors;
}

/** The patch that seats `seat` at the end of the table, in the first free color. */
function addSeatPatch(current: GameMetadata, seatKey: string, seat: PlayerSeat): { seat: PlayerSeat; patch: Record<string, unknown> } {
  const seated: PlayerSeat = { ...seat, color: firstFreeColor(new Set(Object.values(seatColors(current)))) };
  return {
    seat: seated,
    patch: {
      playerSeats: { ...(current.playerSeats ?? {}), [seatKey]: seated },
      seatOrder: [...orderedSeatKeys(current), seatKey],
    },
  };
}

/**
 * Every seat with its resolved color written in. A seat without a stored color (games from before
 * colors) gets one from its place in the order, so write it before the order changes.
 */
function seatsWithColors(current: GameMetadata): Record<string, PlayerSeat> {
  const colors = seatColors(current);
  const seats: Record<string, PlayerSeat> = {};
  for (const [key, seat] of Object.entries(current.playerSeats ?? {})) seats[key] = { ...seat, color: colors[key] };
  return seats;
}

/** The patch that removes a seat. The others keep their colors. */
function removeSeatPatch(current: GameMetadata, seatKey: string): Record<string, unknown> {
  const remaining = seatsWithColors(current);
  delete remaining[seatKey];
  return { playerSeats: remaining, seatOrder: orderedSeatKeys(current).filter((key) => key !== seatKey) };
}

/** Whether this device (browser) holds a seat in the game. */
export function isDeviceInGame(metadata: Record<string, unknown> | null | undefined, deviceId: string): boolean {
  const seats = (metadata as Partial<GameMetadata> | null | undefined)?.playerSeats;
  return !!deviceId && !!seats && Object.prototype.hasOwnProperty.call(seats, deviceId);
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
          color: PLAYER_AVATAR_COLORS[0],
        },
      },
      seatOrder: [hostDeviceId],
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
        round: 0,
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
        advanceLastModified(code, result.lastModified, initialState);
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
 * Per game, the stored state at the cached version, when this device knows it. A save that
 * loses a race is merged against it (see stateMerge); without it the save is just refused.
 */
const baseStates = new Map<string, SerializedState>();

/**
 * Per game, counts how often this device's state was replaced by a stored state it didn't save
 * (a load, another device's update, catching up after a conflict). Saves made from the same
 * replacement form one chain: each expects the version the one before it produced.
 */
const baseGenerations = new Map<string, number>();

/** How many times one save is merged with a newer stored state and tried again. */
const MAX_MERGES_PER_SAVE = 3;

/** How a queued save ended, for the save queued after it. */
interface SaveLink {
  saved: boolean;
  /** The stored version this device's state is based on after this save. */
  version: string | null;
  /** The stored state at `version`, as far as this device knows; null if it doesn't. */
  stored: SerializedState | null;
  /**
   * This device's own state that `stored` holds the changes of: `stored` is it plus, at most,
   * another device's cargo (or it is cargo on top of another device's state). The next save in
   * the chain merges what it changed since this with `stored`. A save that failed leaves it as it
   * was, since its changes never reached storage.
   */
  storedFrom: SerializedState | null;
  /** Refused because the stored state moved on; later saves in the same chain are stale too. */
  stale: boolean;
}

/** Per game, the last save queued, with the state it saves. Saves run one at a time, in the order they're made. */
const lastQueuedSave = new Map<
  string,
  { generation: number; link: Promise<SaveLink>; state: SerializedState }
>();

/**
 * Move the cached version forward, with the stored state at that version (null if not known);
 * true if `lastModified` was newer than what was cached.
 */
function advanceLastModified(
  normalizedCode: string,
  lastModified: string,
  state: SerializedState | null
): boolean {
  const current = lastModifiedCache.get(normalizedCode);
  if (current && Date.parse(lastModified) <= Date.parse(current)) {
    return false;
  }
  lastModifiedCache.set(normalizedCode, lastModified);
  if (state) {
    baseStates.set(normalizedCode, structuredClone(state));
  } else {
    baseStates.delete(normalizedCode);
  }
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
 * Called when a save was merged with another device's save before it landed: `made` is the
 * state this device saved, `saved` what was stored instead (made plus the other device's cargo,
 * or the other device's state plus this one's cargo), at version `lastModified`. Only called
 * while that is the newest stored state this device knows of; once a newer one is known (from
 * another device), applying this older one would undo it.
 */
export type SaveMergeListener = (
  code: string,
  made: SerializedState,
  saved: SerializedState,
  lastModified: string
) => void;

const saveMergeListeners = new Set<SaveMergeListener>();

/** Hear about saves that were merged with another device's save. Returns a function that stops listening. */
export function onSaveMerged(listener: SaveMergeListener): () => void {
  saveMergeListeners.add(listener);
  return () => {
    saveMergeListeners.delete(listener);
  };
}

/**
 * Save the game's state (its metadata is left alone). Saves for a game run in the order they're
 * made. Each lands only if the stored state is still the version this device last saw. If another
 * device saved first and one of the two changed only cargo, the two are merged
 * (stateMerge.mergeCargoChanges), the merge is saved, and onSaveMerged listeners hear of it.
 * Otherwise nothing is written, this returns false, and onSaveConflict listeners get the stored
 * state so this device can catch up.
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
  const baseState = baseStates.get(normalizedCode) ?? null;

  const link = (async (): Promise<SaveLink> => {
    const before = previous ? await previous.link : null;
    if (chained && before) {
      if (before.stale) {
        console.warn(
          `[${operation}] Game "${normalizedCode}": an earlier save from this state was refused, so this one is dropped too.`
        );
        return before;
      }
      return writeGameState(normalizedCode, state, before.version, before.stored, before.storedFrom);
    }
    return writeGameState(normalizedCode, state, base, baseState, baseState);
  })();

  const queued = { generation, link, state };
  lastQueuedSave.set(normalizedCode, queued);
  void link.then(() => {
    if (lastQueuedSave.get(normalizedCode) === queued) {
      lastQueuedSave.delete(normalizedCode);
    }
  });
  return (await link).saved;
}

/**
 * One queued save of `state`, expecting the stored state to be `expectedLastModified`, which is
 * `storedAtExpected` when known: this device's `storedFrom` plus, at most, another device's
 * cargo (see SaveLink.storedFrom). Never throws.
 */
async function writeGameState(
  normalizedCode: string,
  state: SerializedState,
  expectedLastModified: string | null,
  storedAtExpected: SerializedState | null,
  storedFrom: SerializedState | null
): Promise<SaveLink> {
  const operation = 'saveGameState';
  let candidate = state;
  let expected = expectedLastModified;
  let expectedState = storedAtExpected;

  // The stored state differs from the state this device built on (an earlier save in the chain
  // was merged with another device's, maybe before failing): bring that along, or this save
  // would undo it. Everything this device changed since storedFrom is this save's own change.
  if (storedFrom && expectedState && storedFrom !== expectedState && !sameState(storedFrom, expectedState)) {
    const merged = mergeCargoChanges(state, storedFrom, expectedState);
    if (!merged) {
      console.warn(
        `[${operation}] Game "${normalizedCode}": this save can't be merged with the one stored before it; dropped.`
      );
      return { saved: false, version: expected, stored: expectedState, storedFrom, stale: true };
    }
    candidate = merged;
  }

  try {
    for (let merges = 0; ; merges++) {
      const result = await getAdapter().saveGame(normalizedCode, candidate, expected);

      if (result.success) {
        // Not newer than what this device knows when another device's newer state already
        // reached it (realtime can beat this answer); then that state is the one to show.
        const newest = result.lastModified ? advanceLastModified(normalizedCode, result.lastModified, candidate) : false;
        if (candidate !== state && newest && result.lastModified) {
          notifySaveMerged(normalizedCode, state, candidate, result.lastModified);
        }
        return { saved: true, version: result.lastModified ?? expected, stored: candidate, storedFrom: state, stale: false };
      }

      if (result.conflict) {
        const { currentState, lastModified } = result;
        // Another device saved first. If one of the two changed only cargo, merge and try again.
        const merged =
          currentState && lastModified && expectedState && merges < MAX_MERGES_PER_SAVE
            ? mergeCargoChanges(candidate, expectedState, currentState)
            : null;
        if (merged && currentState && lastModified) {
          console.info(
            `[${operation}] Game "${normalizedCode}" was saved by another device first; merging the cargo and saving again.`
          );
          candidate = merged;
          expected = lastModified;
          expectedState = currentState;
          continue;
        }
        console.warn(
          `[${operation}] Game "${normalizedCode}" was saved by another device first; this save was not applied.`
        );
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
      return { saved: false, version: expected, stored: expectedState, storedFrom, stale };
    }
  } catch (e) {
    const err = e as Error;
    console.error(
      `[${operation}] Unexpected error saving state for game "${normalizedCode}":`,
      err.message
    );
    console.error(`[${operation}] Error details:`, e);
    return { saved: false, version: expected, stored: expectedState, storedFrom, stale: false };
  }
}

function notifySaveMerged(
  normalizedCode: string,
  made: SerializedState,
  saved: SerializedState,
  lastModified: string
): void {
  for (const listener of saveMergeListeners) {
    try {
      listener(normalizedCode, made, saved, lastModified);
    } catch (e) {
      console.error('[saveGameState] Save merge listener failed:', (e as Error).message);
    }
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
    baseStates.delete(normalizedCode);
  }
}

/** The stored state this device's state is based on (at getCachedLastModified's version), if known. */
export function getBaseState(code: string): SerializedState | null {
  return isValidGameCode(code) ? baseStates.get(normalizeGameCode(code)) ?? null : null;
}

/**
 * Call after putting a stored state from elsewhere (realtime, a conflict) into the store, with
 * that state when it's known. Ignores versions that aren't newer, such as the echo of this
 * device's own save.
 */
export function updateLastModifiedCache(code: string, lastModified: string, state: SerializedState | null = null): void {
  if (isValidGameCode(code) && lastModified) {
    const normalizedCode = normalizeGameCode(code);
    if (advanceLastModified(normalizedCode, lastModified, state)) {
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
        advanceLastModified(normalizedCode, lastModified, state as SerializedState);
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
  NOT_ALLOWED: 'NOT_ALLOWED',
  INVALID_COLOR: 'INVALID_COLOR',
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

/**
 * The game's metadata, or null when storage answered and has no such game (it was deleted, e.g.
 * the host cancelled it). Unlike getGameMetadata, throws on any failed read, so a failure isn't
 * taken for a deleted game.
 */
export async function findGameMetadata(code: string): Promise<Record<string, unknown> | null> {
  if (!isValidGameCode(code)) return null;
  return await getAdapter().findGameMetadata(normalizeGameCode(code));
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

        const { seat, patch } = addSeatPatch(current, deviceId, {
          joinedAt: new Date().toISOString(),
          playerName: numPlayers === 2 ? 'Guest' : `Guest ${currentJoined}`,
        });
        return { result: { success: true, seat }, patch };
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

/** Shared host-and-waiting checks for the host's seat changes (bots, seat order, removing players). Returns the metadata and numPlayers, or an error. */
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
        const added = addSeatPatch(current, seatKey, seat);
        return { result: { success: true, seat: added.seat, seatKey }, patch: added.patch };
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

        return { result: { success: true }, patch: removeSeatPatch(current, seatKey) };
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

/**
 * Host only, before the game starts: remove a player's or a bot's seat. The host's own seat
 * can't be removed. A removed player can join again with the game code, into an open seat.
 */
export async function removePlayerSeat(
  code: string,
  hostDeviceId: string,
  seatKey: string
): Promise<{ success: boolean; error?: string }> {
  const operation = 'removePlayerSeat';

  if (!isValidGameCode(code) || !hostDeviceId || !seatKey) {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }
  if (seatKey === hostDeviceId) {
    return { success: false, error: SeatAssignmentError.NOT_ALLOWED };
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const loaded = await loadForBotSeatChange(normalizedCode, hostDeviceId);
    if (!loaded.ok) {
      console.error(`[${operation}] Cannot remove seat from game "${normalizedCode}": ${loaded.error}`);
      return { success: false, error: loaded.error };
    }

    const result = await updateMetadataWith<{ success: boolean; error?: string }>(
      normalizedCode,
      (current) => {
        const playerSeats = current.playerSeats ?? {};
        if (hasGameStarted(playerSeats)) {
          return { result: { success: false, error: SeatAssignmentError.GAME_STARTED } };
        }
        if (!playerSeats[seatKey]) return { result: { success: false, error: SeatAssignmentError.NOT_JOINED } };
        return { result: { success: true }, patch: removeSeatPatch(current, seatKey) };
      },
      SEAT_UPDATE_OUTCOMES
    );

    if (result.success) {
      console.info(`[${operation}] Removed seat ${seatKey} from game "${normalizedCode}"`);
    }
    return result;
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Unexpected error removing seat:`, err.message);
    return { success: false, error: SeatAssignmentError.UPDATE_FAILED };
  }
}

/**
 * Host only, before the game starts: set the seat order, which becomes the play order. Seats
 * `order` leaves out (someone joined meanwhile) keep their place after it; keys of seats that
 * are gone are dropped.
 */
export async function setSeatOrder(
  code: string,
  hostDeviceId: string,
  order: string[]
): Promise<{ success: boolean; error?: string }> {
  const operation = 'setSeatOrder';

  if (!isValidGameCode(code) || !hostDeviceId || !Array.isArray(order)) {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const loaded = await loadForBotSeatChange(normalizedCode, hostDeviceId);
    if (!loaded.ok) {
      console.error(`[${operation}] Cannot reorder seats in game "${normalizedCode}": ${loaded.error}`);
      return { success: false, error: loaded.error };
    }

    return await updateMetadataWith<{ success: boolean; error?: string }>(
      normalizedCode,
      (current) => {
        const playerSeats = current.playerSeats ?? {};
        if (hasGameStarted(playerSeats)) {
          return { result: { success: false, error: SeatAssignmentError.GAME_STARTED } };
        }
        const seatOrder = orderedSeatKeys({ playerSeats, seatOrder: [...order, ...orderedSeatKeys(current)] });
        return { result: { success: true }, patch: { seatOrder, playerSeats: seatsWithColors(current) } };
      },
      SEAT_UPDATE_OUTCOMES
    );
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Unexpected error reordering seats:`, err.message);
    return { success: false, error: SeatAssignmentError.UPDATE_FAILED };
  }
}

/**
 * Before the game starts: this device's seat takes `color`. If another seat has it, that seat
 * moves to the first color no one has; if every color is taken, the two seats swap.
 */
export async function chooseSeatColor(
  code: string,
  deviceId: string,
  color: string
): Promise<ChooseColorResult> {
  const operation = 'chooseSeatColor';

  if (!isValidGameCode(code) || !deviceId) {
    return { success: false, error: SeatAssignmentError.INVALID_CODE };
  }
  if (!(PLAYER_AVATAR_COLORS as readonly string[]).includes(color)) {
    return { success: false, error: SeatAssignmentError.INVALID_COLOR };
  }

  const normalizedCode = normalizeGameCode(code);

  try {
    const result = await updateMetadataWith<ChooseColorResult>(
      normalizedCode,
      (current) => {
        const playerSeats = current.playerSeats ?? {};
        if (!playerSeats[deviceId]) return { result: { success: false, error: SeatAssignmentError.NOT_JOINED } };
        if (hasGameStarted(playerSeats)) {
          return { result: { success: false, error: SeatAssignmentError.GAME_STARTED } };
        }

        const colors = seatColors(current);
        const myOldColor = colors[deviceId];
        if (myOldColor === color) return { result: { success: true } };

        const updated = seatsWithColors(current);
        updated[deviceId].color = color;

        let displaced: ChooseColorResult['displaced'];
        const ownerKey = Object.keys(colors).find((key) => key !== deviceId && colors[key] === color);
        if (ownerKey) {
          const used = new Set(Object.values(colors));
          const free = PLAYER_AVATAR_COLORS.find((c) => !used.has(c));
          const newColor = free ?? myOldColor;
          updated[ownerKey].color = newColor;
          displaced = { seatKey: ownerKey, color: newColor, swapped: !free };
        }

        return { result: { success: true, displaced }, patch: { playerSeats: updated } };
      },
      SEAT_UPDATE_OUTCOMES
    );

    if (result.success) {
      console.info(`[${operation}] Device ${deviceId} chose ${color} in game "${normalizedCode}"`, result.displaced ?? '');
    }
    return result;
  } catch (e) {
    const err = e as Error;
    console.error(`[${operation}] Unexpected error choosing color:`, err.message);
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

/**
 * Call when transitioning from waiting_for_players to setup (host only). Gives each seat its
 * playerID in seat order (the first seat is player '0') and writes each seat's color.
 */
export async function assignPlayerIDs(
  code: string,
  deviceId: string
): Promise<AssignPlayerIDsResult> {
  const operation = 'assignPlayerIDs';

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

        const seatOrder = orderedSeatKeys(current);
        const colors = seatColors(current);
        const updatedPlayerSeats: Record<string, PlayerSeat> = {};
        const assignments: Record<string, string> = {};

        seatOrder.forEach((key, index) => {
          const playerID = String(index);
          updatedPlayerSeats[key] = { ...playerSeats[key], playerID, color: colors[key] };
          assignments[key] = playerID;
        });

        return {
          result: { success: true, assignments },
          patch: { playerSeats: updatedPlayerSeats, seatOrder },
        };
      },
      SEAT_UPDATE_OUTCOMES
    );

    if (result.success) {
      console.info(`[${operation}] Assigned playerIDs in seat order for game "${normalizedCode}":`, result.assignments);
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
