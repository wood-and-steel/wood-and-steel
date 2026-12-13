/**
 * Merging two devices' changes to one game. Every device saves the whole state and the first
 * save wins, so a save made from an older state is refused (see gameManager.saveGameState).
 * Usually that's right: only the current player changes the game. The one exception is cargo,
 * which a player can record for their own engines off turn. So when one side of a race changed
 * nothing but cargo, the two can be merged: the cargo goes on top of the other side's state.
 */
import type { SerializedState } from './stateSerialization';

type Cargo = unknown;

/** Deep equality that ignores key order and treats an undefined value like a missing key, as JSON does. */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    const other = b as unknown[];
    return a.length === other.length && a.every((value, i) => sameValue(value, other[i]));
  }
  const left = a as Record<string, unknown>;
  const right = b as Record<string, unknown>;
  const keys = new Set([...Object.keys(left), ...Object.keys(right)]);
  for (const key of keys) {
    if (!sameValue(left[key], right[key])) return false;
  }
  return true;
}

type PlayerEntry = [string, Record<string, unknown>];

function playerEntries(state: SerializedState): PlayerEntry[] | null {
  const players = state.G?.players;
  if (!Array.isArray(players)) return null;
  const valid = players.every(
    (entry) => Array.isArray(entry) && typeof entry[0] === 'string' && entry[1] !== null && typeof entry[1] === 'object'
  );
  return valid ? (players as PlayerEntry[]) : null;
}

/** The state with every player's cargo left out, for comparing everything else. */
function withoutCargo(state: SerializedState, players: PlayerEntry[]): SerializedState {
  return {
    ...state,
    G: { ...state.G, players: players.map(([id, props]) => [id, { ...props, cargo: undefined }]) },
  };
}

/**
 * The cargo `to` records, per player, where it differs from `from`, if the two states differ in
 * nothing but cargo; null if anything else differs. An empty map means the states are the same.
 */
export function cargoOnlyChanges(from: SerializedState, to: SerializedState): Map<string, Cargo> | null {
  const fromPlayers = playerEntries(from);
  const toPlayers = playerEntries(to);
  if (!fromPlayers || !toPlayers) return null;
  if (!sameValue(withoutCargo(from, fromPlayers), withoutCargo(to, toPlayers))) return null;
  const changes = new Map<string, Cargo>();
  toPlayers.forEach(([id, props], i) => {
    if (!sameValue(fromPlayers[i][1].cargo, props.cargo)) changes.set(id, structuredClone(props.cargo));
  });
  return changes;
}

/** Whether the two states are the same game state (key order and undefined values aside). */
export function sameState(a: SerializedState, b: SerializedState): boolean {
  return sameValue(a, b);
}

/** A copy of `state` with the given players' cargo set. */
export function withCargoChanges(state: SerializedState, changes: Map<string, Cargo>): SerializedState {
  const players = playerEntries(state);
  if (!players || changes.size === 0) return state;
  return {
    ...state,
    G: {
      ...state.G,
      players: players.map(([id, props]) =>
        changes.has(id) ? [id, { ...props, cargo: structuredClone(changes.get(id)) }] : [id, props]
      ),
    },
  };
}

/**
 * What this device's state becomes when a newer stored state arrives from another device.
 * `local` is this device's state and `base` the stored state it was made from (null if not
 * known). With no moves of its own waiting to be saved, or when the other device changed more
 * than cargo, the device catches up with `incoming` (`caughtUp`, as before merging existed).
 * When the other device changed only cargo, its cargo goes on top of this device's moves, which
 * are still on their way to storage, where the save queue merges them the same way.
 */
export function mergeIncomingState(
  local: SerializedState,
  base: SerializedState | null,
  incoming: SerializedState
): { state: SerializedState; caughtUp: boolean } {
  if (!base || sameState(local, base)) return { state: incoming, caughtUp: true };
  const theirChanges = cargoOnlyChanges(base, incoming);
  if (theirChanges) return { state: withCargoChanges(local, theirChanges), caughtUp: false };
  return { state: incoming, caughtUp: true };
}

/**
 * What this device's state becomes after one of its saves was merged with another device's:
 * `made` is the state it saved, `saved` what was stored. `local` may have moved on since `made`
 * (more saves on their way) or caught up with another device already. Null leaves it as is.
 */
export function mergeSavedState(
  local: SerializedState,
  made: SerializedState,
  saved: SerializedState
): SerializedState | null {
  const merged = mergeCargoChanges(local, made, saved);
  if (merged) return merged;
  // `local` caught up with the other device's state before this save landed, so it differs
  // from what was saved only in cargo: what was saved is the newer record.
  return cargoOnlyChanges(local, saved) ? saved : null;
}

/**
 * Three-way merge of `ours` and `theirs`, both made from `base`. If `theirs` changed only cargo,
 * that cargo goes on top of `ours`; otherwise, if `ours` changed only cargo, ours goes on top of
 * `theirs`. Null when both changed more than cargo: a real conflict, which the newer state wins.
 * If both changed the same player's cargo, the side that changed only cargo wins it.
 */
export function mergeCargoChanges(
  ours: SerializedState,
  base: SerializedState,
  theirs: SerializedState
): SerializedState | null {
  const theirChanges = cargoOnlyChanges(base, theirs);
  if (theirChanges) return withCargoChanges(ours, theirChanges);
  const ourChanges = cargoOnlyChanges(base, ours);
  if (ourChanges) return withCargoChanges(theirs, ourChanges);
  return null;
}
