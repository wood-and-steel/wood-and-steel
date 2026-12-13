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

/** One engine's cargo that differs between two states: player, slot (index in its cargo pair), and the value. */
export interface CargoChange {
  playerID: string;
  slot: number;
  value: Cargo;
}

/** A cargo pair's slots; anything else (an older or broken state) counts as one slot, -1. */
function cargoSlots(cargo: Cargo): Map<number, Cargo> {
  return Array.isArray(cargo) ? new Map(cargo.map((value, slot) => [slot, value])) : new Map([[-1, cargo]]);
}

/**
 * The engines whose cargo `to` records differently from `from`, slot by slot, if the two states
 * differ in nothing but cargo; null if anything else differs. Empty means the states are the same.
 * Slot by slot, so a change to one engine never undoes a change to the player's other engine.
 */
export function cargoOnlyChanges(from: SerializedState, to: SerializedState): CargoChange[] | null {
  const fromPlayers = playerEntries(from);
  const toPlayers = playerEntries(to);
  if (!fromPlayers || !toPlayers) return null;
  if (!sameValue(withoutCargo(from, fromPlayers), withoutCargo(to, toPlayers))) return null;
  const changes: CargoChange[] = [];
  toPlayers.forEach(([playerID, props], i) => {
    const before = cargoSlots(fromPlayers[i][1].cargo);
    const after = cargoSlots(props.cargo);
    for (const slot of new Set([...before.keys(), ...after.keys()])) {
      if (!sameValue(before.get(slot), after.get(slot))) {
        changes.push({ playerID, slot, value: structuredClone(after.get(slot) ?? null) });
      }
    }
  });
  return changes;
}

/** Whether the two states are the same game state (key order and undefined values aside). */
export function sameState(a: SerializedState, b: SerializedState): boolean {
  return sameValue(a, b);
}

/** `cargo` with the changes for one player made, slot by slot. */
export function withCargoSlots<T>(cargo: T, playerID: string, changes: CargoChange[]): T {
  const mine = changes.filter((c) => c.playerID === playerID);
  if (mine.length === 0) return cargo;
  const whole = mine.find((c) => c.slot === -1);
  if (whole || !Array.isArray(cargo)) return structuredClone((whole ?? mine[mine.length - 1]).value) as T;
  const next = [...cargo];
  for (const c of mine) next[c.slot] = structuredClone(c.value);
  return next as T;
}

/** A copy of `state` with the given engines' cargo set. */
export function withCargoChanges(state: SerializedState, changes: CargoChange[]): SerializedState {
  const players = playerEntries(state);
  if (!players || changes.length === 0) return state;
  return {
    ...state,
    G: {
      ...state.G,
      players: players.map(([id, props]) => [id, { ...props, cargo: withCargoSlots(props.cargo, id, changes) }]),
    },
  };
}

/**
 * What this device's state becomes when a newer stored state arrives from another device.
 * `local` is this device's state and `base` the stored state it was made from (null if not
 * known). `caughtUp` says whether the result is `incoming` with, at most, this device's cargo
 * still on its way to storage on top (so `incoming` becomes the state saves are based on):
 * - No moves of its own waiting to be saved: `incoming`.
 * - The other device changed only cargo: its cargo on top of this device's waiting moves, which
 *   the save queue merges the same way when they land (not caught up).
 * - This device's waiting changes are only cargo (recorded off turn): `incoming` with that cargo
 *   on top, so it isn't lost before its save lands.
 * - Otherwise (both changed more than cargo): `incoming`, as before merging existed.
 */
export function mergeIncomingState(
  local: SerializedState,
  base: SerializedState | null,
  incoming: SerializedState
): { state: SerializedState; caughtUp: boolean } {
  if (!base || sameState(local, base)) return { state: incoming, caughtUp: true };
  const theirChanges = cargoOnlyChanges(base, incoming);
  if (theirChanges) return { state: withCargoChanges(local, theirChanges), caughtUp: false };
  const ourChanges = cargoOnlyChanges(base, local);
  if (ourChanges) return { state: withCargoChanges(incoming, ourChanges), caughtUp: true };
  return { state: incoming, caughtUp: true };
}

/**
 * What this device's state becomes after one of its saves was merged with another device's:
 * `made` is the state it saved, `saved` what was stored. `local` may have moved on since `made`
 * (more saves on their way). Null leaves it as is: then `local` already caught up with the other
 * device, and any change of its own still on its way merges when its save lands.
 */
export function mergeSavedState(
  local: SerializedState,
  made: SerializedState,
  saved: SerializedState
): SerializedState | null {
  return mergeCargoChanges(local, made, saved);
}

/**
 * Three-way merge of `ours` and `theirs`, both made from `base`. If `theirs` changed only cargo,
 * that cargo goes on top of `ours`; otherwise, if `ours` changed only cargo, ours goes on top of
 * `theirs`. Null when both changed more than cargo: a real conflict, which the newer state wins.
 * If both changed the same engine's cargo, the side that changed only cargo wins it.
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
