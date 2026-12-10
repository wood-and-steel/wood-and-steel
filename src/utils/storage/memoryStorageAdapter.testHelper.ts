/**
 * In-memory StorageAdapter for tests only. Not imported by app code.
 * Mirrors the Supabase adapter's observable behavior so gameManager tests exercise the same paths:
 * - codes are normalized (upper-cased, trimmed) and invalid codes are rejected;
 * - createGame never overwrites, and saveGame writes only the state of an existing game;
 * - lastModified is the state's version: it moves forward (by at least 1 ms) only when the
 *   state changes, like the trigger in games.sql, and saveGame honours expectedLastModified;
 * - metadata updates merge into the top level of the stored metadata;
 * - state is serialized on save and deserialized on load.
 */

import { StorageAdapter } from './storageAdapter';
import type {
  CreateGameResult,
  GameListItem,
  MetadataUpdater,
  SaveGameResult,
} from './storageAdapter';
import { serializeState, deserializeState, isValidSerializedState } from '../stateSerialization';
import type { SerializedState } from '../stateSerialization';

interface StoredGame {
  state: SerializedState;
  metadata: Record<string, unknown>;
  lastModified: string;
}

function normalizeCode(code: string): string {
  return code ? code.toUpperCase().trim() : '';
}

function isValidCode(code: string): boolean {
  return /^[A-Z]{4,5}$/.test(normalizeCode(code));
}

export class MemoryStorageAdapter extends StorageAdapter {
  private games = new Map<string, StoredGame>();
  private lastTimestamp = 0;

  clear(): void {
    this.games.clear();
  }

  /** A server-style version: now, but always later than the previous one. */
  private nextVersion(): string {
    this.lastTimestamp = Math.max(Date.now(), this.lastTimestamp + 1);
    return new Date(this.lastTimestamp).toISOString();
  }

  private serialize(state: SerializedState): SerializedState | null {
    if (!state?.G || !state?.ctx) return null;
    return structuredClone(serializeState(state.G, state.ctx));
  }

  /** Test seeding: create the game, or replace its state and metadata if it exists. */
  async putGame(code: string, state: SerializedState, metadata: Record<string, unknown> = {}): Promise<void> {
    const key = normalizeCode(code);
    if (this.games.has(key)) {
      await this.saveGame(key, state);
      this.games.get(key)!.metadata = structuredClone(metadata);
    } else {
      await this.createGame(key, state, metadata);
    }
  }

  async createGame(
    code: string,
    state: SerializedState,
    metadata: Record<string, unknown>
  ): Promise<CreateGameResult> {
    if (!isValidCode(code)) return { success: false };
    const key = normalizeCode(code);
    if (this.games.has(key)) return { success: false, codeTaken: true };
    const serialized = this.serialize(state);
    if (!serialized) return { success: false };
    const lastModified = this.nextVersion();
    this.games.set(key, { state: serialized, metadata: structuredClone(metadata), lastModified });
    return { success: true, lastModified };
  }

  async saveGame(
    code: string,
    state: SerializedState,
    expectedLastModified: string | null = null
  ): Promise<SaveGameResult> {
    if (!isValidCode(code)) return { success: false };
    const game = this.games.get(normalizeCode(code));
    if (!game) return { success: false, notFound: true };
    const serialized = this.serialize(state);
    if (!serialized) return { success: false };

    if (expectedLastModified && Date.parse(expectedLastModified) !== Date.parse(game.lastModified)) {
      return {
        success: false,
        conflict: true,
        lastModified: game.lastModified,
        currentState: isValidSerializedState(game.state) ? deserializeState(structuredClone(game.state)) : null,
      };
    }

    if (JSON.stringify(serialized) !== JSON.stringify(game.state)) {
      game.state = serialized;
      game.lastModified = this.nextVersion();
    }
    return { success: true, lastModified: game.lastModified };
  }

  /** Raw stored state, for tests that corrupt it on purpose. */
  setRawState(code: string, state: unknown): void {
    const game = this.games.get(normalizeCode(code));
    if (game) game.state = state as SerializedState;
  }

  async loadGame(code: string): Promise<SerializedState | null> {
    // Yield a macrotask, like a network read, so fire-and-forget saves started by
    // store actions finish before a test reads the game back.
    await new Promise((resolve) => setTimeout(resolve, 0));
    const game = this.games.get(normalizeCode(code));
    if (!game) return null;
    if (!isValidSerializedState(game.state)) return null;
    return deserializeState(structuredClone(game.state));
  }

  async getLastModified(code: string): Promise<string | null> {
    return this.games.get(normalizeCode(code))?.lastModified ?? null;
  }

  async deleteGame(code: string): Promise<boolean> {
    return this.games.delete(normalizeCode(code));
  }

  async listGames(): Promise<GameListItem[]> {
    return [...this.games.entries()]
      .map(([code, { state, metadata, lastModified }]) => {
        const ctx = state.ctx as Record<string, unknown>;
        return {
          code,
          phase: (ctx.phase as string) || 'unknown',
          turn: (ctx.turn as number) ?? 0,
          round: ctx.round as number | undefined,
          numPlayers: (ctx.numPlayers as number) ?? 0,
          lastModified,
          playerNames: [],
          metadata,
        };
      })
      .sort((a, b) => new Date(b.lastModified).getTime() - new Date(a.lastModified).getTime());
  }

  async getGameMetadata(code: string): Promise<Record<string, unknown> | null> {
    const game = this.games.get(normalizeCode(code));
    return game ? structuredClone(game.metadata) : null;
  }

  async updateGameMetadata(
    code: string,
    update: Record<string, unknown> | MetadataUpdater
  ): Promise<boolean> {
    const game = this.games.get(normalizeCode(code));
    if (!game) return false;
    const patch = typeof update === 'function' ? update(structuredClone(game.metadata)) : update;
    if (!patch) return false;
    game.metadata = { ...game.metadata, ...structuredClone(patch) };
    return true;
  }
}
