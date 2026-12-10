/**
 * Storage Adapter Interface
 *
 * Abstract base class defining the interface for game storage adapters.
 * The app stores games in Supabase (SupabaseAdapter); tests use an in-memory adapter.
 * This abstraction allows the game manager to work with different storage backends
 * without changing its core logic.
 *
 * Stored state is the serialized shape (SerializedState from stateSerialization).
 *
 * `lastModified` is the version of a game's state, set by the server: it changes only when the
 * state changes, and always moves forward. Metadata changes leave it alone.
 */

import type { SerializedState } from '../stateSerialization';

/** Game list item returned by listGames(). */
export interface GameListItem {
  code: string;
  phase: string;
  turn: number;
  /** ctx.round: the round in play (see displayRound); missing before the game has one. */
  round?: number;
  numPlayers: number;
  lastModified: string;
  playerNames: string[];
  metadata: Record<string, unknown>;
}

/** Result of saveGame. */
export interface SaveGameResult {
  success: boolean;
  /** Saved: the state's new version. Conflict: the stored state's current version. */
  lastModified?: string;
  /** The stored state changed since `expectedLastModified`; nothing was written. */
  conflict?: boolean;
  /** Conflict only: the stored state, so the caller can catch up with it. */
  currentState?: SerializedState | null;
  /** No game has this code; nothing was written. */
  notFound?: boolean;
}

/** Result of createGame. */
export interface CreateGameResult {
  success: boolean;
  /** Created: the new game's state version. */
  lastModified?: string;
  /** A game with this code already exists; nothing was written. */
  codeTaken?: boolean;
}

/**
 * Decides a metadata change from the game's current metadata: returns the keys to set
 * (merged into the top level of the metadata), or null to write nothing.
 * May run more than once if another device changes the metadata at the same time.
 */
export type MetadataUpdater = (current: Record<string, unknown>) => Record<string, unknown> | null;

/**
 * Callback for subscribeToGame: (state, metadata, lastModified) => void.
 * `state` is null when an update changed only the metadata.
 */
export type SubscribeCallback = (
  state: SerializedState | null,
  metadata: Record<string, unknown>,
  lastModified: string | null
) => void;

/**
 * Base StorageAdapter class.
 * All storage adapters must implement: createGame, saveGame, loadGame, deleteGame, listGames,
 * getGameMetadata, updateGameMetadata. subscribeToGame and getLastModified are optional.
 */
export class StorageAdapter {
  /** Create a game. Never overwrites: fails with `codeTaken` if the code is in use. */
  async createGame(
    _code: string,
    _state: SerializedState,
    _metadata: Record<string, unknown>
  ): Promise<CreateGameResult> {
    throw new Error('createGame must be implemented by storage adapter');
  }

  /**
   * Save an existing game's state (not its metadata). With `expectedLastModified`, the save
   * lands only if the stored state is still that version; otherwise it reports a conflict.
   */
  async saveGame(
    _code: string,
    _state: SerializedState,
    _expectedLastModified?: string | null
  ): Promise<SaveGameResult> {
    throw new Error('saveGame must be implemented by storage adapter');
  }

  async loadGame(_code: string): Promise<SerializedState | null> {
    throw new Error('loadGame must be implemented by storage adapter');
  }

  /** Delete a game. False if no game has this code. */
  async deleteGame(_code: string): Promise<boolean> {
    throw new Error('deleteGame must be implemented by storage adapter');
  }

  async listGames(): Promise<GameListItem[]> {
    throw new Error('listGames must be implemented by storage adapter');
  }

  /**
   * Subscribe to real-time updates for a game. Each call gets its own subscription;
   * the returned function ends only that one.
   * Default: no-op. Cloud adapters override.
   */
  subscribeToGame(
    _code: string,
    _callback: SubscribeCallback
  ): () => void {
    return () => {};
  }

  async gameExists(code: string): Promise<boolean> {
    const game = await this.loadGame(code);
    return game !== null;
  }

  /**
   * The stored state's version. Optional; cloud adapters override.
   * Default: timestamps not supported.
   */
  async getLastModified(_code: string): Promise<string | null> {
    return null;
  }

  async getGameMetadata(_code: string): Promise<Record<string, unknown> | null> {
    throw new Error('getGameMetadata must be implemented by storage adapter');
  }

  /**
   * Like getGameMetadata, but null only when storage answered and has no such game: any failed
   * read throws. Default: getGameMetadata, for adapters whose reads can't fail.
   */
  async findGameMetadata(code: string): Promise<Record<string, unknown> | null> {
    return this.getGameMetadata(code);
  }

  /**
   * Change a game's metadata: `update` is either the keys to set or a MetadataUpdater.
   * The keys are merged into the top level of the metadata the update was decided from,
   * and the write lands only if nobody changed the metadata in between (otherwise it retries).
   * False if the game wasn't found, the updater returned null, or the write failed.
   */
  async updateGameMetadata(
    _code: string,
    _update: Record<string, unknown> | MetadataUpdater
  ): Promise<boolean> {
    throw new Error('updateGameMetadata must be implemented by storage adapter');
  }
}
