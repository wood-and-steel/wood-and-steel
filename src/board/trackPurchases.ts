/**
 * The track the current player has drawn this turn, priced, for the track-buying pop-up.
 * Read-only: compares the board's track with the track when the turn started (BoardState.turnStart).
 */
import { routes } from '../data/routes';
import { trackPrice, type TrackPrice } from '../rules/track';
import type { BoardState, TurnRef } from './boardOps';

export interface TrackPurchase extends TrackPrice {
  routeKey: string;
  /** "Chicago–Cincinnati" */
  label: string;
}

/** Route keys where the player has track now but didn't when the turn started, in board order. */
export function addedRouteKeys(board: BoardState, turn: TurnRef): string[] {
  const start = board.turnStart;
  if (!start || start.turn !== turn.turn || start.pos !== turn.pos || start.playerID !== turn.playerID) return [];
  return Object.entries(board.track)
    .filter(([key, owners]) => owners.includes(turn.playerID) && !(start.track[key] ?? []).includes(turn.playerID))
    .map(([key]) => key);
}

/**
 * Price the player's added routes. Parallel track is priced by how many other players had
 * track on the route when the turn started; the Hub discount uses the player's Hub city now.
 */
export function trackPurchases(
  board: BoardState,
  turn: TurnRef,
  hubCity: string | null,
  order: readonly string[] = addedRouteKeys(board, turn)
): TrackPurchase[] {
  const start = board.turnStart?.track ?? {};
  return order
    .filter((key) => routes.has(key))
    .map((routeKey) => {
      const othersTracks = (start[routeKey] ?? []).filter((id) => id !== turn.playerID).length;
      return { routeKey, label: routes.get(routeKey)!.cities.join('–'), ...trackPrice(routeKey, { othersTracks, hubCity }) };
    });
}

/** "(parallel)", "(hub)", "(parallel + hub)", or "" when neither applies. */
export function purchaseNote({ parallel, hub }: Pick<TrackPrice, 'parallel' | 'hub'>): string {
  const parts = [parallel && 'parallel', hub && 'hub'].filter(Boolean);
  return parts.length > 0 ? `(${parts.join(' + ')})` : '';
}

/** Keep `previous` order for keys still present and append new keys, so the list reads in the order track was drawn. */
export function keepOrder(previous: readonly string[], current: readonly string[]): string[] {
  const now = new Set(current);
  const kept = previous.filter((key) => now.has(key));
  const seen = new Set(kept);
  return [...kept, ...current.filter((key) => !seen.has(key))];
}
