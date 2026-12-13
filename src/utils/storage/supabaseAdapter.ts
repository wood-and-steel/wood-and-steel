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

/**
 * Wait this long before subscribing again after the 1st, 2nd, ... drop in a row, or before reading
 * the game again after the 1st, 2nd, ... failed catch-up in a row (the last repeats).
 */
const RETRY_DELAYS_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * Wait this long after the page comes back before checking the connection. realtime-js decides a
 * socket is dead when a heartbeat is still unanswered as it sends the next one, however recent the
 * first: the wait gives any heartbeat sent as the page woke time to be answered.
 */
const CONNECTION_CHECK_DELAY_MS = 5_000;

/** Channel statuses that mean the subscription has stopped delivering updates. */
const DROPPED_STATUSES = new Set(['CHANNEL_ERROR', 'TIMED_OUT', 'CLOSED']);

/** One subscribeToGame call: it keeps its subscription open until stopped. */
interface GameSubscription {
  stop(): void;
}

/** Throw CloudUnavailableError if `error` means Supabase can't be reached. */
function throwIfUnreachable(error: unknown): void {
  const unavailable = toCloudUnavailableError(error);
  if (unavailable) {
    throw unavailable;
  }
}

export class SupabaseAdapter extends StorageAdapter {
  private supabase: SupabaseClient;
  /** Normalized code -> its open subscriptions (one per subscribeToGame call). */
  private activeSubscriptions: Map<string, Set<GameSubscription>> = new Map();
  /** Makes each channel's topic unique: realtime-js hands back an existing channel for a reused topic. */
  private channelCount = 0;
  /** The pending connection check: one for the client, however many subscriptions asked for it. */
  private connectionCheckTimer: ReturnType<typeof setTimeout> | null = null;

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
   *
   * Realtime doesn't replay changes a device missed, and phones close the connection when they
   * sleep. So the subscription also keeps itself going:
   * - When its channel drops, it subscribes again (backing off), then reads the stored row and
   *   delivers it, to catch up with the changes made while it was down.
   * - When the page comes back into view, or the device comes back online, it reads the stored
   *   row and delivers it, and checks the connection (subscribing again now if it's down).
   * - A catch-up read that fails is tried again, backing off.
   * A catch-up delivers the stored state even when it's one the caller already has: callers skip
   * a lastModified they've already applied, as they do for any realtime update.
   */
  subscribeToGame(code: string, callback: SubscribeCallback): () => void {
    const operation = 'subscribeToGame';

    if (!this._isValidCode(code)) {
      console.error(`[SupabaseAdapter.${operation}] Invalid game code format:`, code);
      return () => {}; // No-op unsubscribe
    }

    const normalizedCode = this._normalizeCode(code);
    const log = `[SupabaseAdapter.${operation}]`;

    const deliver = (row: GamesRow | null | undefined): void => {
      try {
        if (!row) return;
        const metadata = (row.metadata ?? {}) as Record<string, unknown>;
        const lastModified = row.last_modified ?? null;

        if (row.state === undefined || row.state === null) {
          callback(null, metadata, lastModified);
        } else if (isValidSerializedState(row.state)) {
          callback(deserializeState(row.state), metadata, lastModified);
        } else {
          console.warn(`${log} Received invalid state update for game "${normalizedCode}"`);
        }
      } catch (error) {
        const err = error as Error;
        console.error(`${log} Error processing real-time update for game "${normalizedCode}":`, err.message);
      }
    };

    let stopped = false;
    /** The channel in use; null while waiting to subscribe again. */
    let channel: RealtimeChannel | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    /** Drops since the channel was last subscribed. */
    let drops = 0;
    /**
     * Catch up once the channel is subscribed: updates may have been missed while it wasn't, and a
     * read made before it joined can't see changes made between that read and the join.
     */
    let missedUpdates = false;
    let catchUpTimer: ReturnType<typeof setTimeout> | null = null;
    /** Failed catch-ups in a row. */
    let catchUpFailures = 0;

    const catchUpFailed = (message: string): void => {
      console.warn(`${log} Catching up with game "${normalizedCode}" failed:`, message);
      if (catchUpTimer) return;
      const delay = RETRY_DELAYS_MS[Math.min(catchUpFailures, RETRY_DELAYS_MS.length - 1)];
      catchUpFailures += 1;
      catchUpTimer = setTimeout(() => {
        catchUpTimer = null;
        if (!stopped) void catchUp();
      }, delay);
    };

    /** Read the stored row and deliver it; on failure, try again later (backing off). */
    const catchUp = async (): Promise<void> => {
      if (catchUpTimer) {
        clearTimeout(catchUpTimer); // this read stands in for the retry
        catchUpTimer = null;
      }
      try {
        const { data, error } = await this.supabase
          .from('games')
          .select('state, metadata, last_modified')
          .eq('code', normalizedCode)
          .maybeSingle();
        if (stopped) return;
        if (error) {
          catchUpFailed(error.message);
          return;
        }
        catchUpFailures = 0;
        deliver(data as GamesRow | null);
      } catch (e) {
        if (!stopped) catchUpFailed((e as Error).message);
      }
    };

    const closeChannel = (): void => {
      if (channel) {
        const old = channel;
        channel = null; // first, so the old channel's CLOSED status is ignored
        void this.supabase.removeChannel(old);
      }
    };

    const open = (): void => {
      // A topic of its own: a reused topic would get back a channel that's still closing.
      this.channelCount += 1;
      const mine = this.supabase
        .channel(`game:${normalizedCode}:${this.channelCount}`)
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'games',
            filter: `code=eq.${normalizedCode}`,
          },
          (payload: GamesRowPayload) => deliver(payload.new)
        ) as RealtimeChannel;
      channel = mine;
      mine.subscribe((status: string) => {
        if (stopped || mine !== channel) return; // a channel this subscription has let go of
        if (status === 'SUBSCRIBED') {
          drops = 0;
          console.info(`${log} Subscribed to real-time updates for game "${normalizedCode}"`);
          if (missedUpdates) {
            missedUpdates = false;
            void catchUp();
          }
        } else if (DROPPED_STATUSES.has(status)) {
          console.warn(`${log} Real-time updates for game "${normalizedCode}" stopped (${status}); subscribing again`);
          reopenLater();
        }
      });
    };

    const reopenLater = (): void => {
      missedUpdates = true;
      closeChannel();
      if (retryTimer) return;
      const delay = RETRY_DELAYS_MS[Math.min(drops, RETRY_DELAYS_MS.length - 1)];
      drops += 1;
      retryTimer = setTimeout(() => {
        retryTimer = null;
        if (!stopped) open();
      }, delay);
    };

    const onResume = (): void => {
      if (stopped || document.visibilityState === 'hidden') return;
      const state = channel?.state;
      if (state !== 'joined') {
        missedUpdates = true; // this read can't cover changes made before the channel joins
      }
      void catchUp();
      if (state === 'joined' || state === 'joining') {
        // The connection may have died while the page was asleep without the socket noticing yet.
        this._checkConnectionSoon();
        return;
      }
      // Down, or waiting to try again: try now.
      if (retryTimer) {
        clearTimeout(retryTimer);
        retryTimer = null;
      }
      closeChannel();
      drops = 0;
      open();
    };
    const onVisibilityChange = (): void => onResume();

    const hasDocument = typeof document !== 'undefined' && typeof window !== 'undefined';
    if (hasDocument) {
      document.addEventListener('visibilitychange', onVisibilityChange);
      window.addEventListener('online', onResume);
      window.addEventListener('pageshow', onResume);
    }

    const subscription: GameSubscription = {
      stop: () => {
        if (stopped) return;
        stopped = true;
        if (retryTimer) {
          clearTimeout(retryTimer);
          retryTimer = null;
        }
        if (catchUpTimer) {
          clearTimeout(catchUpTimer);
          catchUpTimer = null;
        }
        if (hasDocument) {
          document.removeEventListener('visibilitychange', onVisibilityChange);
          window.removeEventListener('online', onResume);
          window.removeEventListener('pageshow', onResume);
        }
        closeChannel();
        const subscriptions = this.activeSubscriptions.get(normalizedCode);
        subscriptions?.delete(subscription);
        if (subscriptions?.size === 0) {
          this.activeSubscriptions.delete(normalizedCode);
        }
        console.info(`[SupabaseAdapter] Unsubscribed from real-time updates for game "${normalizedCode}"`);
      },
    };

    let subscriptions = this.activeSubscriptions.get(normalizedCode);
    if (!subscriptions) {
      subscriptions = new Set();
      this.activeSubscriptions.set(normalizedCode, subscriptions);
    }
    subscriptions.add(subscription);

    open();

    return subscription.stop;
  }

  /**
   * Find out soon whether the realtime socket is still alive: a socket can die while the page
   * sleeps without noticing. A heartbeat does: if the one sent before sleeping is still unanswered,
   * realtime-js reconnects, and each channel reports the drop. One check for the client, after a
   * wait (CONNECTION_CHECK_DELAY_MS), however many subscriptions and events asked for it.
   */
  private _checkConnectionSoon(): void {
    if (this.connectionCheckTimer) return;
    this.connectionCheckTimer = setTimeout(() => {
      this.connectionCheckTimer = null;
      if (this.activeSubscriptions.size > 0 && this.supabase.realtime.isConnected()) {
        void this.supabase.realtime.sendHeartbeat();
      }
    }, CONNECTION_CHECK_DELAY_MS);
  }

  /** End every subscription to a game. */
  _unsubscribeFromGame(code: string): void {
    const normalizedCode = this._normalizeCode(code);
    for (const subscription of [...(this.activeSubscriptions.get(normalizedCode) ?? [])]) {
      subscription.stop();
    }
  }

  /** Unsubscribe from all active channels; call when adapter is no longer needed (e.g. component unmount). */
  cleanup(): void {
    for (const subscriptions of [...this.activeSubscriptions.values()]) {
      for (const subscription of [...subscriptions]) {
        subscription.stop();
      }
    }
    if (this.connectionCheckTimer) {
      clearTimeout(this.connectionCheckTimer);
      this.connectionCheckTimer = null;
    }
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
