import { growIndependentRailroads } from '../independentRailroads';
import { advanceMarketExpirations } from './marketExpiration';
import { debtServiceCharge, debtServiceDue, type DebtServiceCharge } from '../rules/finance';
import { GAME_END_TIES } from '../rules/rulesData';
import { contractTies } from '../utils/ties';
import type { PhaseName } from './moveValidation';
import { roundReportFrom, snapshotForReport } from './roundReport';
import type { GameState, GameContext } from './gameStore';

/** Play order rotated so `first` leads, keeping the cycle: A,B,C with B first is B,C,A. */
export function rotatedToStart(playOrder: string[], first: string): string[] {
  const i = playOrder.indexOf(first);
  return i <= 0 ? playOrder : [...playOrder.slice(i), ...playOrder.slice(0, i)];
}

/**
 * Every player pays debt service; the app borrows for a player who doesn't have the cash, which costs
 * them ties at the end of the game (automaticLoans). Returns what each paid, for the round report.
 */
function chargeDebtService(G: GameState): Record<string, DebtServiceCharge> {
  const charges: Record<string, DebtServiceCharge> = {};
  G.players = G.players.map(([id, player]) => {
    const { paid, borrowed } = debtServiceCharge(player);
    charges[id] = { paid, borrowed };
    return [
      id,
      {
        ...player,
        cash: player.cash + borrowed - paid,
        debt: player.debt + borrowed,
        automaticLoans: player.automaticLoans + (borrowed > 0 ? 1 : 0),
      },
    ];
  });
  return charges;
}

/**
 * Phase configuration: phase structure, transitions, and hooks for turn/phase management.
 * Each phase has: next (phase to transition to), endIf (when phase ends), onEnd (phase-end hook), turn.onEnd (turn-end hook).
 */

/** Params passed to phase endIf/onEnd and turn onEnd hooks. */
interface PhaseParams {
  G: GameState;
  ctx: GameContext;
}

/** Turn config for a phase. */
interface PhaseTurnConfig {
  onEnd: ((params: PhaseParams) => void) | null;
}

/** Single phase config: next phase, endIf, onEnd, turn. */
interface PhaseConfigEntry {
  next: string;
  endIf?: (params: PhaseParams) => boolean;
  onEnd?: ((params: PhaseParams) => void) | null;
  turn: PhaseTurnConfig;
}

export const phaseConfig: Record<PhaseName, PhaseConfigEntry> = {
  // Phase 0: Waiting for Players. Every new game starts here; players join and the host starts the game.
  waiting_for_players: {
    next: 'setup',
    // End when host has started the game (G.byodGameStarted set after assignPlayerIDs).
    endIf: ({ G }) => G.byodGameStarted === true,
    onEnd: ({ G, ctx }) => {
      console.log('[waiting_for_players] All players joined. Starting game setup.');
      console.log(`[waiting_for_players] Number of players: ${ctx.numPlayers}`);
    },
    turn: { onEnd: null },
  },

  // Phase 1: Setup. Each player chooses starting cities and gets a starting contract.
  setup: {
    next: 'play',
    // End when all players have at least one private contract.
    endIf: ({ G, ctx }) => {
      const playersWithContracts = new Set(
        G.contracts
          .filter((c) => c.playerID !== null)
          .map((c) => c.playerID as string)
      );
      return playersWithContracts.size >= ctx.numPlayers;
    },
    onEnd: ({ ctx }) => {
      console.log('Setup phase complete. Starting main game.');
    },
    turn: { onEnd: null },
  },

  // Phase 2: Play. Main game with all normal actions
  play: {
    next: 'game-end',
    // Set by the round-end hook below: the game ends only when a round does.
    endIf: ({ G }) => G.gameEndReached === true,
    onEnd: null,
    turn: {
      // Increment turnsHeld for unfulfilled market contracts held by current player
      onEnd: ({ G, ctx }) => {
        G.contracts = G.contracts.map((c) =>
          c.type === 'market' && !c.fulfilled && c.playerID === ctx.currentPlayer
            ? { ...c, turnsHeld: (c.turnsHeld ?? 0) + 1 }
            : c
        );
        // End-of-round actions when last player's turn ends
        if (ctx.playOrderPos === ctx.playOrder.length - 1) {
          const before = snapshotForReport(G);
          // Games created before ctx.round was set at creation have none until setup ends.
          const endedRound = ctx.round ?? 0;
          advanceMarketExpirations(G);
          if (endedRound >= 1) {
            growIndependentRailroads(G, ctx);
            ctx.round++;
          } else {
            ctx.round = 1;
          }
          G.roundReport = roundReportFrom(before, G, endedRound);
          // The round that ends the game charges it too.
          if (debtServiceDue(endedRound)) G.roundReport.debtService = chargeDebtService(G);
          if (G.goFirstNextRound !== undefined) {
            G.roundReport.goFirst = G.goFirstNextRound;
            ctx.playOrder = rotatedToStart(ctx.playOrder, G.goFirstNextRound);
            delete G.goFirstNextRound;
          }
          if (G.players.some(([id]) => contractTies(G.contracts, id) >= GAME_END_TIES)) {
            G.gameEndReached = true;
          }
        }
      },
    },
  },

  // Phase 3: Game end. Entered after a round ends with a player at GAME_END_TIES; nothing moves on from it.
  'game-end': {
    next: 'game-end',
    endIf: () => false,
    onEnd: null,
    turn: { onEnd: null },
  },
};

/**
 * Get phase configuration for a phase name.
 *
 * @param phaseName - Phase name ('waiting_for_players', 'setup', 'play', 'game-end')
 * @returns Phase config or undefined
 */
export function getPhaseConfig(phaseName: PhaseName | string): PhaseConfigEntry | undefined {
  return phaseConfig[phaseName as PhaseName];
}

/**
 * Run the phase's onEnd hook if defined.
 *
 * @param phaseName - Current phase name
 * @param G - Game state
 * @param ctx - Game context
 */
export function executePhaseOnEnd(
  phaseName: string,
  G: GameState,
  ctx: GameContext
): void {
  const config = getPhaseConfig(phaseName);
  if (config?.onEnd) {
    config.onEnd({ G, ctx });
  }
}

/**
 * Run the phase's turn.onEnd hook if defined (e.g. end-of-round logic).
 *
 * @param phaseName - Current phase name
 * @param G - Game state
 * @param ctx - Game context
 */
export function executeTurnOnEnd(
  phaseName: string,
  G: GameState,
  ctx: GameContext
): void {
  const config = getPhaseConfig(phaseName);
  if (config?.turn?.onEnd) {
    config.turn.onEnd({ G, ctx });
  }
}
