/**
 * Opens board state for a game once its G/ctx are loaded, seeds it from G when the game
 * reaches the point where every player has a starting route, and converts acquired
 * independent railroads to track whenever G changes. (Cargo lives in G; delivering clears it there.)
 * When a play-phase turn starts, it saves the track as it stands, for the track-buying pop-up
 * (only in games where track is drawn by hand).
 */
import React from 'react';
import { useGameStore } from '../stores/gameStore';
import { reconcileOp } from './boardAcquisitions';
import { laterTurn } from './boardOps';
import { closeBoard, dispatchBoardOp, openBoard, trySeedBoard } from './boardSync';
import { useBoardStore } from './boardStore';
import { recordsTrack } from './recordedTrack';

export function useBoardStateSync(code: string | null, gameLive: boolean): void {
  const status = useBoardStore((s) => s.status);
  const board = useBoardStore((s) => s.board);
  const confirmedAt = useBoardStore((s) => s.confirmed?.updatedAt ?? null);
  const G = useGameStore((s) => s.G);
  const ctx = useGameStore((s) => s.ctx);
  const drawnByHand = !recordsTrack(G);
  /** Last (G, saved board version) we reconciled, so a failing save isn't retried in a loop. */
  const reconciledFor = React.useRef<{ G: unknown; confirmedAt: string | null } | null>(null);
  /** Last (turn, saved board version) we asked to remember, likewise. */
  const turnStartedFor = React.useRef<{ turn: string; confirmedAt: string | null } | null>(null);

  React.useEffect(() => {
    if (!code || !gameLive) return;
    void openBoard(code).catch(() => {});
    return () => closeBoard();
  }, [code, gameLive]);

  React.useEffect(() => {
    if (gameLive && status === 'unseeded') void trySeedBoard(G, ctx);
  }, [G, ctx, gameLive, status]);

  React.useEffect(() => {
    if (!gameLive || status !== 'ready' || !board) return;
    const last = reconciledFor.current;
    if (last && last.G === G && last.confirmedAt === confirmedAt) return;
    const op = reconcileOp(board, G, ctx);
    if (!op) return;
    reconciledFor.current = { G, confirmedAt };
    dispatchBoardOp(op);
  }, [G, ctx, gameLive, status, board, confirmedAt]);

  React.useEffect(() => {
    if (!gameLive || status !== 'ready' || !board || !drawnByHand || ctx.phase !== 'play') return;
    const ref = { turn: ctx.turn, pos: ctx.playOrderPos, playerID: ctx.currentPlayer };
    // Only for a later turn than the one remembered: a screen whose ctx lags behind would
    // otherwise save a no-op on every board update until it caught up.
    if (board.turnStart && !laterTurn(ref, board.turnStart)) return;
    const key = `${ref.turn}:${ref.pos}:${ref.playerID}`;
    const last = turnStartedFor.current;
    if (last && last.turn === key && last.confirmedAt === confirmedAt) return;
    turnStartedFor.current = { turn: key, confirmedAt };
    dispatchBoardOp({ type: 'startTurn', ...ref });
  }, [ctx.phase, ctx.turn, ctx.playOrderPos, ctx.currentPlayer, drawnByHand, gameLive, status, board, confirmedAt]);
}
