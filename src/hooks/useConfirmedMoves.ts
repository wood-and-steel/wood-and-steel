import React from 'react';
import { useGameStore } from '../stores/gameStore';
import type { Moves } from '../stores/moves';
import { hasActionFor, type TurnActionKind } from '../rules/turnActions';

const CONFIRM_MESSAGE =
  "It looks like you've already taken 2 actions this turn. Are you sure you want to take this action?";

/**
 * Whether to go ahead with an action: asks the player first when the app has already seen two this
 * turn. The count can be wrong, so the player decides; nothing is refused.
 */
export function confirmAction(kind: TurnActionKind): boolean {
  return hasActionFor(useGameStore.getState().G.turnActions, kind) || window.confirm(CONFIRM_MESSAGE);
}

/**
 * The moves with a confirmation before a third action in a turn. A declined move returns false,
 * like a refused one, so its sheet stays open. Not here: replacePrivateContract, which is confirmed
 * before its offers are drawn (the player must then take one). Bots call the moves directly.
 */
export function useConfirmedMoves(moves: Moves): Moves {
  return React.useMemo(() => {
    const confirmed =
      <Args extends unknown[]>(kind: TurnActionKind, move: (...args: Args) => boolean) =>
      (...args: Args): boolean =>
        confirmAction(kind) && move(...args);
    return {
      ...moves,
      toggleContractFulfilled: confirmed('runTrains', moves.toggleContractFulfilled),
      buyTrack: confirmed('buildTrack', moves.buyTrack),
      payForTrack: confirmed('buildTrack', moves.payForTrack),
      buyEngine: confirmed('buyEngine', moves.buyEngine),
      buyUpgrade: confirmed('buyUpgrade', moves.buyUpgrade),
      acquireIndependentRailroad: confirmed('acquireRailroad', moves.acquireIndependentRailroad),
      borrow: confirmed('borrow', moves.borrow),
      repay: confirmed('repay', moves.repay),
      goFirstNextRound: confirmed('goFirstNextRound', moves.goFirstNextRound),
    };
  }, [moves]);
}
