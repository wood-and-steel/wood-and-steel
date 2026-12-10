/**
 * Supabase Storage Adapter
 *
 * Implements the StorageAdapter interface using Supabase PostgreSQL database.
 * This adapter provides cloud storage with real-time synchronization for multiplayer games.
 *
 * Features:
 * - Anon key only (no auth); game code-based access
 * - PostgreSQL database storage
 * - Real-time subscriptions via Supabase Realtime
 * - Game code-based access (5-letter codes)
 *
 * Database Schema:
 * - Table: games
 *   - code VARCHAR(5) PRIMARY KEY
 *   - state JSONB NOT NULL (contains {G: {...}, ctx: {...}})
 *   - metadata JSONB (gameMode, hostDeviceId, playerSeats, ...)
 *   - created_at TIMESTAMPTZ DEFAULT NOW()
 *   - last_modified TIMESTAMPTZ DEFAULT NOW(): the state's version, set by the trigger in
 *     games.sql (server clock, moves only when the state changes)
 *
 * Concurrency:
 * - saveGame writes only the state, and with expectedLastModified only if the stored state is
 *   still that version (a conditional update), so a stale device can't overwrite newer moves.
 * - updateGameMetadata writes only if the metadata is unchanged since it was read, and retries
 *   otherwise, so two devices joining at once both keep their seats.
 * - createGame inserts, so it never replaces an existing game.
 *
 * Errors: when Supabase can't be reached (paused project, no network), every method throws
 * CloudUnavailableError instead of reporting "not found".
 */

import {
  StorageAdapter,
  type CreateGameResult,
  type GameListItem,
  type MetadataUpdater,
  type SaveGameResult,
  type SubscribeCallback,
} from './storageAdapter';
import { serializeState, deserializeState, isValidSerializedState } from '../stateSerialization';
import type { SerializedState } from '../stateSerialization';
import { createClient, type SupabaseClient, type RealtimeChannel } from '@supabase/supabase-js';
import { CloudUnavailableError, toCloudUnavailableError } from './cloudErrors';

/** Row shape from games table (state is serialized). */
interface GamesRow {
  code: string;
  state?: unknown;
  metadata?: Record<string, unknown> | null;
  last_modified?: string;
  created_at?: string;
}

/** Payload.new from postgres_changes for games table. */
interface GamesRowPayload {
  new: GamesRow;
}

/** Postgres unique_violation: an insert used a code that's already taken. */
const UNIQUE_VIOLATION = '23505';

/** How many times updateGameMetadata re-reads and retries when another device wrote first. */
const METADATA_UPDATE_ATTEMPTS = 5;

/** Throw CloudUnavailableError if `error` means Supabase can't be reached. */
function throwIfUnreachable(error: unknown): void {
  const unavailable = toCloudUnavailableError(error);
  if (unavailable) {
    throw unavailable;
  }
}

export class SupabaseAdapter extends StorageAdapter {
  private supabase: SupabaseClient;
  /** Normalized code -> its open channels (one per subscribeToGame call). */
  private activeSubscriptions: Map<string, Set<RealtimeChannel>> = new Map();
  /** Makes each channel's topic unique: realtime-js hands back an existing channel for a reused topic. */
  private channelCount = 0;

  constructor(supabaseUrl: string, supabaseAnonKey: string) {
    super();

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error('SupabaseAdapter: supabaseUrl and supabaseAnonKey are required');
    }

    this.supabase = createClient(supabaseUrl, supabaseAnonKey);
  }

  _normalizeCode(code: string): string {
    return code ? code.toUpperCase().trim() : '';
  }

  _isValidCode(code: string): boolean {
    if (!code) return false;
    const normalized = this._normalizeCode(code);
    return /^[A-Z]{4,5}$/.test(normalized);
  }

  /** Serialize `state` for storage; null (and logs why) if it isn't a valid {G, ctx}. */
  private _serialize(operation: string, code: string, state: SerializedState): unknown {
    if (!state || typeof state !== 'object') {
      console.error(
        `[SupabaseAdapter.${operation}] Invalid state parameter for game "${code}": expected object, got ${typeof state}`
      );
      return null;
    }

    const { G, ctx } = state;

    if (!G || typeof G !== 'object') {
      console.error(
        `[SupabaseAdapter.${operation}] Invalid G parameter for game "${code}": expected object, got ${typeof G}`
      );
      return null;
    }

    if (!ctx || typeof ctx !== 'object') {
      console.error(
        `[SupabaseAdapter.${operation}] Invalid ctx parameter for game "${code}": expected object, got ${typeof ctx}`
      );
      return null;
    }

    try {
      return serializeState(G, ctx);
    } catch (serializeError) {
      const err = serializeError as Error;
      console.error(`[SupabaseAdapter.${operation}] Serialization failed for game "${code}":`, err.message);
      return null;
    }
  }

  async createGame(
    code: string,
    state: SerializedState,
    metadata: Record<string, unknown>
  ): Promise<CreateGameResult> {
    const operation = 'createGame';

    if (!this._isValidCode(code)) {
      console.error(`[SupabaseAdapter.${operation}] Invalid game code format:`, code);
      return { success: false };
    }

    const normalizedCode = this._normalizeCode(code);

    try {
      const serialized = this._serialize(operation, normalizedCode, state);
      if (serialized === null) {
        return { success: false };
      }

      // Insert, never upsert: an existing game with this code must not be replaced.
      // created_at and last_modified come from the server.
      const { data, error } = await this.supabase
        .from('games')
        .insert({ code: normalizedCode, state: serialized, metadata })
        .select('last_modified')
        .single();

      if (error) {
        if (error.code === UNIQUE_VIOLATION) {
          console.info(`[SupabaseAdapter.${operation}] Game code "${normalizedCode}" is already taken`);
          return { success: false, codeTaken: true };
        }
        throwIfUnreachable(error);
        console.error(`[SupabaseAdapter.${operation}] Failed to create game "${normalizedCode}":`, error.message);
        return { success: false };
      }

      return { success: true, lastModified: (data as GamesRow).last_modified };
    } catch (e) {
      throwIfUnreachable(e);
      const err = e as Error;
      console.error(`[SupabaseAdapter.${operation}] Unexpected error creating game "${normalizedCode}":`, err.message);
      console.error(`[SupabaseAdapter.${operation}] Error details:`, e);
      return { success: false };
    }
  }

  /**
   * Save the state of an existing game (metadata is left alone). With expectedLastModified,
   * this is a conditional update: if the stored state has moved on, nothing is written and the
   * result carries `conflict` and the stored state.
   */
  async saveGame(
    code: string,
    state: SerializedState,
    expectedLastModified: string | null = null
  ): Promise<SaveGameResult> {
    const operation = 'saveGame';

    if (!this._isValidCode(code)) {
      console.error(`[SupabaseAdapter.${operation}] Invalid game code format:`, code);
      return { success: false };
    }

    const normalizedCode = this._normalizeCode(code);

    try {
      const serialized = this._serialize(operation, normalizedCode, state);
      if (serialized === null) {
        return { success: false };
      }

      // The trigger in games.sql replaces last_modified with the server's clock. The client time
      // sent here only matters on a database where that trigger hasn't been installed yet.
      let update = this.supabase
        .from('games')
        .update({ state: serialized, last_modified: new Date().toISOString() })
        .eq('code', normalizedCode);
      if (expectedLastModified) {
        update = update.eq('last_modified', expectedLastModified);
      }

      const { data, error } = await update.select('last_modified');

      if (error) {
        throwIfUnreachable(error);
        console.error(`[SupabaseAdapter.${operation}] Failed to save game "${normalizedCode}":`, error.message);
        return { success: false };
      }

      const rows = (data ?? []) as GamesRow[];
      if (rows.length > 0) {
        return { success: true, lastModified: rows[0].last_modified };
      }

      // No row matched: either the game is gone, or its state moved on since expectedLastModified.
      const { data: current, error: currentError } = await this.supabase
        .from('games')
        .select('state, last_modified')
        .eq('code', normalizedCode)
        .maybeSingle();

      if (currentError) {
        throwIfUnreachable(currentError);
        console.error(
          `[SupabaseAdapter.${operation}] Save of game "${normalizedCode}" did not apply, and reading it failed:`,
          currentError.message
        );
        return { success: false };
      }

      if (!current) {
        console.warn(`[SupabaseAdapter.${operation}] Game not found:`, normalizedCode);
        return { success: false, notFound: true };
      }

      const row = current as GamesRow;
      console.warn(
        `[SupabaseAdapter.${operation}] Conflict for game "${normalizedCode}": expected version ${expectedLastModified}, stored ${row.last_modified}. Not saved.`
      );
      return {
        success: false,
        conflict: true,
        lastModified: row.last_modified,
        currentState: isValidSerializedState(row.state) ? deserializeState(row.state) : null,
      };
    } catch (e) {
      throwIfUnreachable(e);
      const err = e as Error;
      console.error(
        `[SupabaseAdapter.${operation}] Unexpected error saving state for game "${normalizedCode}":`,
        err.message
      );
      console.error(`[SupabaseAdapter.${operation}] Error details:`, e);
      return { success: false };
    }
  }

  /** The stored state's version (used for optimistic concurrency). */
  async getLastModified(code: string): Promise<string | null> {
    const operation = 'getLastModified';

    if (!this._isValidCode(code)) {
      return null;
    }

    const normalizedCode = this._normalizeCode(code);

    try {
      const { data, error } = await this.supabase
        .from('games')
        .select('last_modified')
        .eq('code', normalizedCode)
        .maybeSingle();

      if (error) {
        throwIfUnreachable(error);
        return null;
      }

      return (data as GamesRow | null)?.last_modified ?? null;
    } catch (e) {
      throwIfUnreachable(e);
      const err = e as Error;
      console.error(
        `[SupabaseAdapter.${operation}] Error getting last_modified for game "${normalizedCode}":`,
        err.message
      );
      return null;
    }
  }

  async loadGame(code: string): Promise<SerializedState | null> {
    const operation = 'loadGame';

    if (!this._isValidCode(code)) {
      console.error(`[SupabaseAdapter.${operation}] Invalid game code format:`, code);
      return null;
    }

    const normalizedCode = this._normalizeCode(code);

    try {
      const { data, error } = await this.supabase
        .from('games')
        .select('state')
        .eq('code', normalizedCode)
        .maybeSingle();

      if (error) {
        throwIfUnreachable(error);
        console.error(
          `[SupabaseAdapter.${operation}] Error loading game "${normalizedCode}":`,
          error.message
        );
        return null;
      }

      const row = data as GamesRow | null;
      if (!row || !row.state) {
        if (!row) {
          console.info(`[SupabaseAdapter.${operation}] No saved state found for game:`, normalizedCode);
        } else {
          console.warn(`[SupabaseAdapter.${operation}] Game "${normalizedCode}" has no state data`);
        }
        return null;
      }

      const stateData = row.state;

      if (!isValidSerializedState(stateData)) {
        console.warn(`[SupabaseAdapter.${operation}] Invalid state format for game "${normalizedCode}"`);
        return null;
      }

      try {
        return deserializeState(stateData);
      } catch (deserializeError) {
        const err = deserializeError as Error;
        console.error(
          `[SupabaseAdapter.${operation}] Deserialization failed for game "${normalizedCode}":`,
          err.message
        );
        return null;
      }
    } catch (e) {
      throwIfUnreachable(e);
      const err = e as Error;
      console.error(
        `[SupabaseAdapter.${operation}] Unexpected error loading state for game "${normalizedCode}":`,
        err.message
      );
      console.error(`[SupabaseAdapter.${operation}] Error details:`, e);
      return null;
    }
  }

  async deleteGame(code: string): Promise<boolean> {
    const operation = 'deleteGame';

    if (!this._isValidCode(code)) {
      console.error(`[SupabaseAdapter.${operation}] Invalid game code format:`, code);
      return false;
    }

    const normalizedCode = this._normalizeCode(code);

    try {
      this._unsubscribeFromGame(normalizedCode);

      // A delete that matches nothing isn't an error, so ask for the deleted rows to tell.
      const { data, error } = await this.supabase
        .from('games')
        .delete()
        .eq('code', normalizedCode)
        .select('code');

      if (error) {
        throwIfUnreachable(error);
        console.error(
          `[SupabaseAdapter.${operation}] Error deleting game "${normalizedCode}":`,
          error.message
        );
        return false;
      }

      if (!data || data.length === 0) {
        console.warn(`[SupabaseAdapter.${operation}] Game not found:`, normalizedCode);
        return false;
      }

      console.info(`[SupabaseAdapter.${operation}] Successfully deleted game "${normalizedCode}"`);
      return true;
    } catch (e) {
      throwIfUnreachable(e);
      const err = e as Error;
      console.error(
        `[SupabaseAdapter.${operation}] Unexpected error deleting game "${normalizedCode}":`,
        err.message
      );
      console.error(`[SupabaseAdapter.${operation}] Error details:`, e);
      return false;
    }
  }

  async listGames(): Promise<GameListItem[]> {
    const operation = 'listGames';

    try {
      const { data, error } = await this.supabase
        .from('games')
        .select('code, state, metadata, last_modified')
        .order('last_modified', { ascending: false });

      if (error) {
        console.error(`[SupabaseAdapter.${operation}] Error listing games:`, error.message);
        throwIfUnreachable(error);
        throw new Error(`Failed to list cloud games: ${error.message}`);
      }

      if (!data || !Array.isArray(data)) {
        return [];
      }

      const games: GameListItem[] = [];

      for (const row of data as GamesRow[]) {
        if (!this._isValidCode(row.code)) {
          continue; // Skip invalid game codes
        }

        try {
          const state = row.state;
          const metadata = row.metadata ?? {};

          if (state && isValidSerializedState(state)) {
            const stateObj = state as { G?: { players?: [string, { name?: string }][] }; ctx?: { phase?: string; turn?: number; round?: number; numPlayers?: number } };
            // Extract player names from game state for list item
            const playerNames =
              stateObj.G?.players?.map(([, player]) => player?.name ?? '') ?? [];

            games.push({
              code: row.code,
              phase: stateObj.ctx?.phase ?? 'unknown',
              turn: stateObj.ctx?.turn ?? 0,
              round: stateObj.ctx?.round,
              numPlayers: stateObj.ctx?.numPlayers ?? 0,
              // Server time. Rows from older app versions may also carry a client-clock
              // metadata.lastModified, which is ignored.
              lastModified: row.last_modified ?? new Date(0).toISOString(),
              playerNames,
              metadata,
            });
          }
        } catch (e) {
          const err = e as Error;
          console.warn(`[SupabaseAdapter.${operation}] Error processing game "${row.code}":`, err.message);
        }
      }

      // Query already orders by last_modified DESC
      return games;
    } catch (e) {
      if (e instanceof CloudUnavailableError) {
        throw e;
      }
      throwIfUnreachable(e);
      const err = e as Error;
      console.error(`[SupabaseAdapter.${operation}] Unexpected error listing games:`, err.message);
      console.error(`[SupabaseAdapter.${operation}] Error details:`, e);
      throw e instanceof Error ? e : new Error(String(e));
    }
  }

  /**
   * Supabase Realtime postgres_changes for games table; callback(state, metadata, lastModified).
   * `state` is null for an update that changed only the metadata (Postgres may leave an unchanged,
   * large state column out of the change). Returns a function that ends this subscription only.
   */
  subscribeToGame(code: string, callback: SubscribeCallback): () => void {
    const operation = 'subscribeToGame';

    if (!this._isValidCode(code)) {
      console.error(`[SupabaseAdapter.${operation}] Invalid game code format:`, code);
      return () => {}; // No-op unsubscribe
    }

    const normalizedCode = this._normalizeCode(code);

    // A topic of its own: a reused topic would get back a channel that's still closing.
    this.channelCount += 1;
    const channel = this.supabase
      .channel(`game:${normalizedCode}:${this.channelCount}`)
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'games',
          filter: `code=eq.${normalizedCode}`,
        },
        (payload: GamesRowPayload) => {
          try {
            const newData = payload.new;
            if (!newData) return;
            const metadata = (newData.metadata ?? {}) as Record<string, unknown>;
            const lastModified = newData.last_modified ?? null;

            if (newData.state === undefined || newData.state === null) {
              callback(null, metadata, lastModified);
            } else if (isValidSerializedState(newData.state)) {
              callback(deserializeState(newData.state), metadata, lastModified);
            } else {
              console.warn(
                `[SupabaseAdapter.${operation}] Received invalid state update for game "${normalizedCode}"`
              );
            }
          } catch (error) {
            const err = error as Error;
            console.error(
              `[SupabaseAdapter.${operation}] Error processing real-time update for game "${normalizedCode}":`,
              err.message
            );
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.info(
            `[SupabaseAdapter.${operation}] Subscribed to real-time updates for game "${normalizedCode}"`
          );
        } else if (status === 'CHANNEL_ERROR') {
          console.error(`[SupabaseAdapter.${operation}] Error subscribing to game "${normalizedCode}"`);
        }
      }) as RealtimeChannel;

    let channels = this.activeSubscriptions.get(normalizedCode);
    if (!channels) {
      channels = new Set();
      this.activeSubscriptions.set(normalizedCode, channels);
    }
    channels.add(channel);

    return () => this._removeChannel(normalizedCode, channel);
  }

  /** End one subscription. Does nothing if it already ended. */
  private _removeChannel(normalizedCode: string, channel: RealtimeChannel): void {
    const channels = this.activeSubscriptions.get(normalizedCode);
    if (!channels?.delete(channel)) {
      return;
    }
    if (channels.size === 0) {
      this.activeSubscriptions.delete(normalizedCode);
    }
    void this.supabase.removeChannel(channel);
    console.info(`[SupabaseAdapter] Unsubscribed from real-time updates for game "${normalizedCode}"`);
  }

  /** End every subscription to a game. */
  _unsubscribeFromGame(code: string): void {
    const normalizedCode = this._normalizeCode(code);
    for (const channel of [...(this.activeSubscriptions.get(normalizedCode) ?? [])]) {
      this._removeChannel(normalizedCode, channel);
    }
  }

  /** Unsubscribe from all active channels; call when adapter is no longer needed (e.g. component unmount). */
  cleanup(): void {
    for (const channels of this.activeSubscriptions.values()) {
      for (const channel of channels) {
        void this.supabase.removeChannel(channel);
      }
    }
    this.activeSubscriptions.clear();
    console.info('[SupabaseAdapter] Cleaned up all subscriptions');
  }

  /**
   * Game metadata only (no full state load), or null when there is no such game, or the read
   * failed. Throws CloudUnavailableError when Supabase can't be reached.
   */
  async getGameMetadata(code: string): Promise<Record<string, unknown> | null> {
    try {
      return await this.findGameMetadata(code);
    } catch (e) {
      throwIfUnreachable(e);
      console.error(
        `[SupabaseAdapter.getGameMetadata] Error getting metadata for game "${code}":`,
        (e as Error).message
      );
      return null;
    }
  }

  /**
   * Game metadata only, or null only when Supabase answered and has no such game. Throws on any
   * failed read (CloudUnavailableError when Supabase can't be reached), so a failure isn't taken
   * for a deleted game.
   */
  async findGameMetadata(code: string): Promise<Record<string, unknown> | null> {
    if (!this._isValidCode(code)) {
      throw new Error(`Invalid game code format: ${code}`);
    }

    const normalizedCode = this._normalizeCode(code);

    let response;
    try {
      response = await this.supabase
        .from('games')
        .select('metadata')
        .eq('code', normalizedCode)
        .maybeSingle();
    } catch (e) {
      throwIfUnreachable(e);
      throw e;
    }
    const { data, error } = response;

    if (error) {
      throwIfUnreachable(error);
      throw new Error(`Failed to read metadata for game "${normalizedCode}": ${error.message}`);
    }

    if (!data) {
      console.info('[SupabaseAdapter.findGameMetadata] No game found with code:', normalizedCode);
      return null;
    }

    return ((data as GamesRow).metadata ?? {}) as Record<string, unknown>;
  }

  /**
   * Update metadata only. Reads the metadata, decides the change, and writes it only if the
   * metadata is still what was read (compared as JSON by Postgres); if another device wrote
   * first, reads again and retries. The state and last_modified are unchanged.
   */
  async updateGameMetadata(
    code: string,
    update: Record<string, unknown> | MetadataUpdater
  ): Promise<boolean> {
    const operation = 'updateGameMetadata';

    if (!this._isValidCode(code)) {
      console.error(`[SupabaseAdapter.${operation}] Invalid game code format:`, code);
      return false;
    }

    const normalizedCode = this._normalizeCode(code);

    try {
      for (let attempt = 1; attempt <= METADATA_UPDATE_ATTEMPTS; attempt++) {
        const { data: existingGame, error: fetchError } = await this.supabase
          .from('games')
          .select('metadata')
          .eq('code', normalizedCode)
          .maybeSingle();

        if (fetchError) {
          throwIfUnreachable(fetchError);
          console.error(
            `[SupabaseAdapter.${operation}] Error fetching existing metadata for game "${normalizedCode}":`,
            fetchError.message
          );
          return false;
        }

        if (!existingGame) {
          console.error(`[SupabaseAdapter.${operation}] Game not found:`, normalizedCode);
          return false;
        }

        const storedMetadata = (existingGame as GamesRow).metadata ?? null;
        const existingMetadata = storedMetadata ?? {};
        const patch =
          typeof update === 'function' ? update(structuredClone(existingMetadata)) : update;
        if (!patch) {
          return false;
        }

        let write = this.supabase
          .from('games')
          .update({ metadata: { ...existingMetadata, ...patch } })
          .eq('code', normalizedCode);
        write =
          storedMetadata === null
            ? write.is('metadata', null)
            : write.eq('metadata', JSON.stringify(storedMetadata));

        const { data: updated, error: updateError } = await write.select('code');

        if (updateError) {
          throwIfUnreachable(updateError);
          console.error(
            `[SupabaseAdapter.${operation}] Error updating metadata for game "${normalizedCode}":`,
            updateError.message
          );
          return false;
        }

        if (updated && updated.length > 0) {
          console.info(
            `[SupabaseAdapter.${operation}] Successfully updated metadata for game "${normalizedCode}"`
          );
          return true;
        }

        console.info(
          `[SupabaseAdapter.${operation}] Metadata for game "${normalizedCode}" changed while updating (attempt ${attempt}); retrying`
        );
      }

      console.error(
        `[SupabaseAdapter.${operation}] Gave up updating metadata for game "${normalizedCode}" after ${METADATA_UPDATE_ATTEMPTS} attempts`
      );
      return false;
    } catch (e) {
      throwIfUnreachable(e);
      const err = e as Error;
      console.error(
        `[SupabaseAdapter.${operation}] Unexpected error updating metadata for game "${normalizedCode}":`,
        err.message
      );
      return false;
    }
  }
}
