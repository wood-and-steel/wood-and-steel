/**
 * Provides event functions for managing turns and phase transitions.
 */

import { useGameStore } from './gameStore';
import { executeTurnOnEnd } from './phaseConfig';
import { checkPhaseTransition } from './phaseManager';
import { getCurrentGameCode, saveGameState } from '../utils/gameManager';
import { turnLogEntry } from '../turnLog/turnLog';
import type { GameContext, GameState } from './gameStore';

/**
 * Playtest builds log a snapshot of the player whose turn is ending (docs/TURN_LOG.md), from
 * whichever device ends it. A record only: nothing reads it back into the game.
 */
function logTurnEnd(G: GameState, ctx: GameContext): void {
  const code = getCurrentGameCode();
  // Round 0 is setup: the last player to choose starting cities ends their turn after the phase
  // has already moved to play, before round 1 starts.
  if (!code || ctx.phase !== 'play' || (ctx.round ?? 0) < 1) return;
  const entry = turnLogEntry(G, ctx, ctx.currentPlayer);
  if (!entry) return;
  void import('../turnLog/turnLogAdapter').then(({ recordTurn }) => recordTurn(code, entry));
}

/**
 * End the current player's turn.
 * Advances to the next player, handles round detection, and executes turn hooks.
 */
export function endTurn(): void {
  const state = useGameStore.getState();
  const { G, ctx } = state;

  // Before the turn's money log is cleared below.
  if (__INCLUDE_BOARD__) logTurnEnd(G, ctx);

  executeTurnOnEnd(ctx.phase, G, ctx);

  const nextPlayOrderPos = (ctx.playOrderPos + 1) % ctx.playOrder.length;
  const nextPlayer = ctx.playOrder[nextPlayOrderPos];

  const nextTurn = nextPlayOrderPos === 0 ? ctx.turn + 1 : ctx.turn;

  // Update state immutably; set turn-start snapshot for the next player so they can undo their turn
  // Note: If turn.onEnd hook mutated G, we need to update G as well
  useGameStore.setState((currentState) => {
    // The money log, action count and Undo's starting point cover one turn; the next player starts new ones.
    const { turnLedger: _turnLedger, turnActions: _turnActions, turnStart: _turnStart, ...restG } = currentState.G;
    const newG = {
      ...restG,
      independentRailroads: { ...currentState.G.independentRailroads },
    };
    const newCtx = {
      ...ctx,
      currentPlayer: nextPlayer,
      playOrderPos: nextPlayOrderPos,
      turn: nextTurn,
    };
    return {
      G: newG,
      ctx: newCtx,
      turnStartSnapshot: structuredClone({ G: newG, ctx: newCtx }),
      hasMovedThisTurn: false,
    };
  });

  // A round end can end the game (play → game-end). Saved below, with the turn change.
  const advanced = useGameStore.getState();
  checkPhaseTransition(advanced.G, advanced.ctx, { persist: false });

  // Save state after turn change
  const gameCode = getCurrentGameCode();
  if (gameCode) {
    const updatedState = useGameStore.getState();
    saveGameState(gameCode, updatedState.G, updatedState.ctx).catch((error: unknown) => {
      console.error(
        '[endTurn] Failed to save game state:',
        error instanceof Error ? error.message : String(error)
      );
    });
  }
}
