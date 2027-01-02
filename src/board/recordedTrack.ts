/**
 * Players' track as the game records it (PlayerProps.track). In games that record track the board
 * draws it straight from G, so buying, acquiring a railroad, Undo and playtest corrections all
 * show without a board edit. Games started before that have no recorded track, and there the
 * board's own hand-drawn track (BoardState.track) is all there is. Railyard cities are the same.
 */
import type { GameState } from '../stores/gameStore';
import type { BoardState } from './boardOps';

type Players = Pick<GameState, 'players'>;

/** Whether the game records track, so the board shows it rather than letting it be drawn. */
export function recordsTrack({ players }: Players): boolean {
  return (players ?? []).some(([, { track }]) => track !== undefined);
}

/**
 * routeKey -> owners to draw. Recorded track replaces anything stored on the board for that
 * player; `drawn` still counts for a player without it. Owners who share a Segment are in player
 * order (G doesn't say who built first), so every screen draws them in the same place.
 */
export function shownTrack(drawn: Record<string, string[]>, G: Players): Record<string, string[]> {
  if (!recordsTrack(G)) return drawn;
  const recorded = new Set(G.players.filter(([, { track }]) => track).map(([id]) => id));
  const shown: Record<string, string[]> = {};
  for (const [key, owners] of Object.entries(drawn)) {
    const others = owners.filter((id) => !recorded.has(id));
    if (others.length > 0) shown[key] = others;
  }
  for (const [id, { track }] of G.players) {
    for (const key of track ?? []) shown[key] = [...(shown[key] ?? []), id];
  }
  return shown;
}

/** Players whose Railyard city is in G: the board draws it from there, so their token can't be moved. */
export function recordedRailyards({ players }: Players): Set<string> {
  return new Set((players ?? []).filter(([, { railyardCity }]) => railyardCity).map(([id]) => id));
}

/**
 * The board with each recorded Railyard on its city in G. One bought before the app recorded its
 * city stays where the board has it.
 */
export function withRecordedRailyards(board: BoardState | null, { players }: Players): BoardState | null {
  if (!board) return board;
  const recorded = Object.fromEntries((players ?? []).flatMap(([id, { railyardCity }]) => (railyardCity ? [[id, railyardCity]] : [])));
  return { ...board, railyards: { ...board.railyards, ...recorded } };
}
