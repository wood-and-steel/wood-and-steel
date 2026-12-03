/**
 * The current player's track purchases this turn, for the track-buying pop-up. Keeps the routes
 * in the order this screen saw them drawn (a reload falls back to board order).
 */
import React from 'react';
import type { GameContext } from '../stores/gameStore';
import type { BoardState } from './boardOps';
import type { BoardPlayer } from './boardPlayers';
import { addedRouteKeys, keepOrder, trackPurchases, type TrackPurchase } from './trackPurchases';

const NONE: TrackPurchase[] = [];

export function useTrackPurchases(board: BoardState | null, ctx: GameContext, buyer: BoardPlayer | null): TrackPurchase[] {
  const order = React.useRef<string[]>([]);
  return React.useMemo(() => {
    if (!board || !buyer) {
      order.current = [];
      return NONE;
    }
    const turn = { turn: ctx.turn, pos: ctx.playOrderPos, playerID: buyer.id };
    order.current = keepOrder(order.current, addedRouteKeys(board, turn));
    return order.current.length > 0 ? trackPurchases(board, turn, buyer.hubCity, order.current) : NONE;
  }, [board, buyer, ctx.turn, ctx.playOrderPos]);
}
