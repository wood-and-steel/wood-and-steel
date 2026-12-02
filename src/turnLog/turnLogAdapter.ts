/**
 * Saving and reading the turn log (SQL in src/turnLog/turn_log.sql): one row per player turn,
 * appended by whichever device ends the turn (a player's own, or the host's for a bot).
 * Recording never blocks or fails a turn; a missing table is reported once.
 */
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../config/storage';
import type { TurnLogEntry } from './turnLog';

export const TURN_LOG_TABLE = 'turn_log';
export const TURN_LOG_MISSING_TABLE_MESSAGE =
  'The turn_log table does not exist. Apply src/turnLog/turn_log.sql in the Supabase dashboard.';

export interface TurnLogAdapter {
  append(code: string, entry: TurnLogEntry): Promise<void>;
  list(code: string): Promise<TurnLogEntry[]>;
}

export class SupabaseTurnLogAdapter implements TurnLogAdapter {
  private supabase: SupabaseClient;

  constructor(url: string, anonKey: string) {
    this.supabase = createClient(url, anonKey, {
      auth: { persistSession: false, autoRefreshToken: false, storageKey: 'wood-and-steel-turn-log' },
    });
  }

  private toError(error: { code?: string; message: string }): Error {
    if (error.code === '42P01' || error.code === 'PGRST205') return new Error(TURN_LOG_MISSING_TABLE_MESSAGE);
    return new Error(`${TURN_LOG_TABLE}: ${error.message}`);
  }

  async append(code: string, entry: TurnLogEntry): Promise<void> {
    const { error } = await this.supabase
      .from(TURN_LOG_TABLE)
      .insert({ code, round: entry.round, turn: entry.turn, player_id: entry.playerID, entry });
    if (error) throw this.toError(error);
  }

  async list(code: string): Promise<TurnLogEntry[]> {
    const { data, error } = await this.supabase
      .from(TURN_LOG_TABLE)
      .select('entry')
      .eq('code', code)
      // Turns, not arrivals: devices save fire-and-forget, so a later turn can land first.
      .order('round', { ascending: true })
      .order('turn', { ascending: true })
      .order('id', { ascending: true });
    if (error) throw this.toError(error);
    return (data ?? []).map((row) => row.entry as TurnLogEntry);
  }
}

let adapterInstance: TurnLogAdapter | null = null;

export function getTurnLogAdapter(): TurnLogAdapter | null {
  if (adapterInstance) return adapterInstance;
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) return null;
  adapterInstance = new SupabaseTurnLogAdapter(SUPABASE_URL, SUPABASE_ANON_KEY);
  return adapterInstance;
}

/** Replace the adapter (tests). */
export function setTurnLogAdapter(adapter: TurnLogAdapter | null): void {
  adapterInstance = adapter;
}

let warned = false;

/** Append an entry for game `code`, fire-and-forget; errors are logged (once), never thrown. */
export function recordTurn(code: string, entry: TurnLogEntry): void {
  const adapter = getTurnLogAdapter();
  if (!adapter) return;
  adapter.append(code, entry).catch((error: unknown) => {
    if (warned) return;
    warned = true;
    console.warn('[turnLog]', error instanceof Error ? error.message : String(error));
  });
}
