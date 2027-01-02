import { useGameStore } from './gameStore';
import { getPhaseConfig, executePhaseOnEnd } from './phaseConfig';
import { getCurrentGameCode, saveGameState } from '../utils/gameManager';
import type { GameState, GameContext } from './gameStore';

/**
 * Check if the current phase should end and transition to the next phase.
 * Evaluates the phase's endIf condition, runs onEnd hook, updates state, and persists.
 * @returns true if a phase transition occurred, false otherwise.
 */
/**
 * `persist: false` skips the save, for a caller that saves right after (e.g. by ending the turn),
 * so two async saves can't land out of order.
 */
export function checkPhaseTransition(
  G: GameState,
  ctx: GameContext,
  { persist = true }: { persist?: boolean } = {}
): boolean {
  const currentPhaseConfig = getPhaseConfig(ctx.phase);

  if (!currentPhaseConfig) {
    console.warn(`[checkPhaseTransition] Unknown phase: ${ctx.phase}`);
    return false;
  }

  const endIfResult = currentPhaseConfig.endIf
    ? currentPhaseConfig.endIf({ G, ctx })
    : false;

  if (!endIfResult) {
    return false;
  }

  const { next } = currentPhaseConfig;
  const nextPhase = typeof next === 'function' ? next({ G, ctx }) : next;

  if (!nextPhase) {
    console.warn(
      `[checkPhaseTransition] Phase ${ctx.phase} has no next phase defined`
    );
    return false;
  }

  // Run current phase's onEnd hook before switching phase
  executePhaseOnEnd(ctx.phase, G, ctx);

  // Update store: next phase; set turn-start snapshot when entering play so the
  // first player can undo, and so nobody can undo a bankrupt player's sale before their turn
  useGameStore.setState((currentState) => {
    const newG = { ...currentState.G };
    const newCtx = { ...currentState.ctx, phase: nextPhase };
    const turnStartSnapshot =
      nextPhase === 'play' ? structuredClone({ G: newG, ctx: newCtx }) : null;
    return {
      G: newG,
      ctx: newCtx,
      turnStartSnapshot,
      hasMovedThisTurn: false,
    };
  });

  // Persist state after transition (when we have a game code)
  const gameCode = persist ? getCurrentGameCode() : null;
  if (gameCode) {
    const updatedState = useGameStore.getState();
    saveGameState(gameCode, updatedState.G, updatedState.ctx).catch((error) => {
      console.error(
        '[checkPhaseTransition] Failed to save game state:',
        (error as Error).message
      );
    });
  }

  console.log(
    `[checkPhaseTransition] Phase transition: ${ctx.phase} → ${nextPhase}`
  );
  return true;
}
