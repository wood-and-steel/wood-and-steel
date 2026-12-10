/**
 * SupabaseAdapter against a fake Supabase client: which queries it sends and how it reads
 * the answers. The fake records each query's chained calls and resolves to a canned response.
 */

import { describe, test, expect, vi, beforeEach } from 'vitest';
import { SupabaseAdapter } from './supabaseAdapter';
import { CloudUnavailableError } from './cloudErrors';
import type { SerializedState } from '../stateSerialization';

type Call = [string, ...unknown[]];
type Response = { data?: unknown; error?: unknown };

/** A query builder that records chained calls and resolves (when awaited) to `response`. */
function fakeQuery(response: Response | (() => never)): { query: unknown; calls: Call[] } {
  const calls: Call[] = [];
  const query: unknown = new Proxy(
    {},
    {
      get(_target, prop: string) {
        if (prop === 'then') {
          return (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) =>
            Promise.resolve()
              .then(() => (typeof response === 'function' ? response() : { data: null, error: null, ...response }))
              .then(resolve, reject);
        }
        return (...args: unknown[]) => {
          calls.push([prop, ...args]);
          return query;
        };
      },
    }
  );
  return { query, calls };
}

interface FakeChannel {
  topic: string;
  handler?: (payload: unknown) => void;
  on: (...args: unknown[]) => FakeChannel;
  subscribe: () => FakeChannel;
}

function makeAdapter(responses: Array<Response | (() => never)>) {
  const queries = responses.map(fakeQuery);
  let next = 0;
  const channels: FakeChannel[] = [];
  const client = {
    from: vi.fn(() => {
      const q = queries[next++];
      if (!q) throw new Error('unexpected query');
      return q.query;
    }),
    channel: vi.fn((topic: string) => {
      const channel: FakeChannel = {
        topic,
        on(_event, _filter, handler) {
          channel.handler = handler as (payload: unknown) => void;
          return channel;
        },
        subscribe: () => channel,
      };
      channels.push(channel);
      return channel;
    }),
    removeChannel: vi.fn(async () => 'ok'),
  };
  const adapter = new SupabaseAdapter('https://example.supabase.co', 'anon-key');
  (adapter as unknown as { supabase: unknown }).supabase = client;
  return { adapter, client, channels, calls: (i: number) => queries[i].calls };
}

const STATE: SerializedState = {
  G: { contracts: [], players: [], independentRailroads: {} },
  ctx: { phase: 'play', currentPlayer: '0', numPlayers: 2, playOrder: ['0', '1'], playOrderPos: 0, turn: 4 },
};

const fetchFailed = (): never => {
  throw new TypeError('Failed to fetch');
};

beforeEach(() => {
  vi.spyOn(console, 'info').mockImplementation(() => {});
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('saveGame', () => {
  test('updates only the state, only if the stored version is the expected one, and returns the new version', async () => {
    const { adapter, calls } = makeAdapter([{ data: [{ last_modified: '2026-12-02T10:00:00.002+00:00' }] }]);

    const result = await adapter.saveGame('abcde', STATE, '2026-12-02T10:00:00.001+00:00');

    expect(result).toEqual({ success: true, lastModified: '2026-12-02T10:00:00.002+00:00' });
    const [update, ...filters] = calls(0);
    expect(update[0]).toBe('update');
    expect(Object.keys(update[1] as object).sort()).toEqual(['last_modified', 'state']);
    expect(filters).toContainEqual(['eq', 'code', 'ABCDE']);
    expect(filters).toContainEqual(['eq', 'last_modified', '2026-12-02T10:00:00.001+00:00']);
    expect(calls(0).some(([method]) => method === 'upsert')).toBe(false);
  });

  test('reports a conflict, with the stored state, when another save landed first', async () => {
    const stored = { ...STATE, ctx: { ...STATE.ctx, turn: 9 } };
    const { adapter } = makeAdapter([
      { data: [] },
      { data: { state: stored, last_modified: '2026-12-02T10:00:05.000+00:00' } },
    ]);

    const result = await adapter.saveGame('ABCDE', STATE, '2026-12-02T10:00:00.001+00:00');

    expect(result.success).toBe(false);
    expect(result.conflict).toBe(true);
    expect(result.lastModified).toBe('2026-12-02T10:00:05.000+00:00');
    expect((result.currentState!.ctx as { turn: number }).turn).toBe(9);
  });

  test('reports notFound instead of creating a missing game', async () => {
    const { adapter } = makeAdapter([{ data: [] }, { data: null }]);
    expect(await adapter.saveGame('ABCDE', STATE, null)).toEqual({ success: false, notFound: true });
  });
});

describe('createGame', () => {
  test('inserts (never upserts) and reports a taken code', async () => {
    const { adapter, calls } = makeAdapter([{ error: { code: '23505', message: 'duplicate key' } }]);

    expect(await adapter.createGame('ABCDE', STATE, { gameMode: 'byod' })).toEqual({
      success: false,
      codeTaken: true,
    });
    expect(calls(0)[0][0]).toBe('insert');
  });
});

describe('updateGameMetadata', () => {
  test('writes only if the metadata is unchanged since it was read, and retries with the new metadata', async () => {
    const first = { gameMode: 'byod', playerSeats: { host: { playerName: 'Host' } } };
    const second = { gameMode: 'byod', playerSeats: { host: { playerName: 'Host' }, x: { playerName: 'Guest 1' } } };
    const { adapter, calls } = makeAdapter([
      { data: { metadata: first } },
      { data: [] }, // someone else wrote first
      { data: { metadata: second } },
      { data: [{ code: 'ABCDE' }] },
    ]);
    const seen: unknown[] = [];

    const ok = await adapter.updateGameMetadata('ABCDE', (current) => {
      seen.push(current);
      const seats = current.playerSeats as Record<string, unknown>;
      return { playerSeats: { ...seats, y: { playerName: `Guest ${Object.keys(seats).length}` } } };
    });

    expect(ok).toBe(true);
    expect(seen).toEqual([first, second]);
    expect(calls(1)).toContainEqual(['eq', 'metadata', JSON.stringify(first)]);
    const finalWrite = calls(3).find(([method]) => method === 'update')![1] as { metadata: { playerSeats: object } };
    expect(Object.keys(finalWrite.metadata.playerSeats)).toEqual(['host', 'x', 'y']);
    expect(calls(3)).toContainEqual(['eq', 'metadata', JSON.stringify(second)]);
  });

  test('does not write when the updater returns null', async () => {
    const { adapter, client } = makeAdapter([{ data: { metadata: {} } }]);
    expect(await adapter.updateGameMetadata('ABCDE', () => null)).toBe(false);
    expect(client.from).toHaveBeenCalledTimes(1);
  });
});

describe('deleteGame', () => {
  test('returns false when no game had the code', async () => {
    const { adapter } = makeAdapter([{ data: [] }]);
    expect(await adapter.deleteGame('ABCDE')).toBe(false);
  });

  test('returns true when the game was deleted', async () => {
    const { adapter } = makeAdapter([{ data: [{ code: 'ABCDE' }] }]);
    expect(await adapter.deleteGame('ABCDE')).toBe(true);
  });
});

describe('findGameMetadata', () => {
  test('returns the metadata, or null only when Supabase answered with no game', async () => {
    const { adapter } = makeAdapter([{ data: { metadata: { hostDeviceId: 'h' } } }, { data: null }]);
    await expect(adapter.findGameMetadata('ABCDE')).resolves.toEqual({ hostDeviceId: 'h' });
    await expect(adapter.findGameMetadata('ABCDE')).resolves.toBeNull();
  });

  test('throws on an error response, where getGameMetadata returns null', async () => {
    const timeout = { error: { message: 'canceling statement due to statement timeout', code: '57014' } };
    const { adapter } = makeAdapter([timeout, timeout]);
    await expect(adapter.findGameMetadata('ABCDE')).rejects.toThrow('statement timeout');
    await expect(adapter.getGameMetadata('ABCDE')).resolves.toBeNull();
  });

  test('throws when the read is rejected', async () => {
    const rejected = (): never => {
      throw new Error('boom');
    };
    const { adapter } = makeAdapter([rejected, fetchFailed]);
    await expect(adapter.findGameMetadata('ABCDE')).rejects.toThrow('boom');
    await expect(adapter.findGameMetadata('ABCDE')).rejects.toBeInstanceOf(CloudUnavailableError);
  });
});

describe('unreachable cloud', () => {
  test('loadGame, getGameMetadata and saveGame throw CloudUnavailableError instead of reporting not found', async () => {
    const { adapter } = makeAdapter([fetchFailed, fetchFailed, fetchFailed]);
    await expect(adapter.loadGame('ABCDE')).rejects.toBeInstanceOf(CloudUnavailableError);
    await expect(adapter.getGameMetadata('ABCDE')).rejects.toBeInstanceOf(CloudUnavailableError);
    await expect(adapter.saveGame('ABCDE', STATE)).rejects.toBeInstanceOf(CloudUnavailableError);
  });

  test('an error response with status 0 also counts as unreachable', async () => {
    const { adapter } = makeAdapter([{ error: { message: 'TypeError: Failed to fetch', status: 0 } }]);
    await expect(adapter.getLastModified('ABCDE')).rejects.toBeInstanceOf(CloudUnavailableError);
  });
});

describe('subscribeToGame', () => {
  test('each subscription has its own channel, and unsubscribing one leaves the other', () => {
    const { adapter, client, channels } = makeAdapter([]);

    const stopFirst = adapter.subscribeToGame('ABCDE', () => {});
    adapter.subscribeToGame('ABCDE', () => {});

    expect(channels).toHaveLength(2);
    expect(channels[0].topic).not.toBe(channels[1].topic);

    stopFirst();
    stopFirst(); // a second call does nothing
    expect(client.removeChannel).toHaveBeenCalledTimes(1);
    expect(client.removeChannel).toHaveBeenCalledWith(channels[0]);
  });

  test('passes state updates through, and metadata-only updates with a null state', () => {
    const { adapter, channels } = makeAdapter([]);
    const callback = vi.fn();
    adapter.subscribeToGame('ABCDE', callback);
    const metadata = { gameMode: 'byod' };

    channels[0].handler!({ new: { code: 'ABCDE', state: STATE, metadata, last_modified: 'v2' } });
    channels[0].handler!({ new: { code: 'ABCDE', metadata, last_modified: 'v2' } });

    expect(callback).toHaveBeenCalledTimes(2);
    expect((callback.mock.calls[0][0] as SerializedState).ctx).toMatchObject({ turn: 4 });
    expect(callback.mock.calls[1]).toEqual([null, metadata, 'v2']);
  });
});
