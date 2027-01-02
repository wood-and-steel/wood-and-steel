/**
 * The West Coast bonus (the rulebook, End of the Game): it goes to the first player whose track
 * reaches a West Coast city, built or acquired with an independent railroad. Pure: no stores or React.
 */
import { cities, routes } from '../data';

interface WestCoastGame {
  players: readonly (readonly [string, { track?: readonly string[] }])[];
  /** See GameState.westCoastFirst. */
  westCoastFirst?: string | null;
}

/** Whether a Segment has a West Coast city at either end. */
export function reachesWestCoast(routeKey: string): boolean {
  return routes.get(routeKey)?.cities.some((city) => cities.get(city)?.westCoast) ?? false;
}

/**
 * Who holds the bonus by recorded track, or null for nobody: the recorded player while their track
 * still reaches the coast, else whoever's does. Several can only be there with none recorded in a
 * game from before the app recorded it, or once a playtest fix-up takes the holder's track away.
 * Who was first isn't known then, so it's the one who got there in the fewest Segments.
 */
function holder({ players, westCoastFirst }: WestCoastGame): string | null {
  const there = players
    .map(([id, { track = [] }]) => ({ id, at: track.findIndex(reachesWestCoast) }))
    .filter(({ at }) => at !== -1)
    .sort((a, b) => a.at - b.at);
  return (there.find(({ id }) => id === westCoastFirst) ?? there[0])?.id ?? null;
}

/** `after`, a move's result, with the West Coast bonus claimed if the move is the first to reach it. */
export function withWestCoastFirst<T extends WestCoastGame>(before: WestCoastGame, after: T): T {
  // Lost for good when a bankrupt player sold it (withWestCoastSold).
  if (before.westCoastFirst === null) return { ...after, westCoastFirst: null };
  const { westCoastFirst: _previous, ...rest } = after;
  // Anyone there before the move was first, even if nothing recorded it.
  const first = holder({ players: after.players, westCoastFirst: holder(before) });
  return { ...rest, ...(first !== null && { westCoastFirst: first }) } as T;
}

/**
 * `after`, a bankrupt player's sale, with the bonus gone for good if they held it and sold their
 * last connection to the coast. Nobody else gets it, now or later. Otherwise the holder is recorded:
 * without that, holder() could pick someone else once track has gone from the seller's list.
 */
export function withWestCoastSold<T extends WestCoastGame>(before: WestCoastGame, after: T, sellerID: string): T {
  const first = westCoastFirst(before);
  if (first === null) return after;
  const track = after.players.find(([id]) => id === sellerID)?.[1].track ?? [];
  return { ...after, westCoastFirst: first !== sellerID || track.some(reachesWestCoast) ? first : null };
}

/**
 * Who reached the West Coast first, for the final scores. A recorded answer stands, including the
 * ones players gave when the app used to ask at the end of the game (null: nobody).
 */
export function westCoastFirst(G: WestCoastGame): string | null {
  return G.westCoastFirst !== undefined ? G.westCoastFirst : holder(G);
}
