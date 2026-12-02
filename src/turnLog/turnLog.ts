/**
 * Turn log (playtest instrumentation, docs/TURN_LOG.md): one snapshot of a player at the end of
 * each of their turns, so human playthroughs can be compared with the bots. It is a record of
 * what happened, never read back into the game: G and ctx stay the only game state.
 *
 * Pure: builds entries from G/ctx. Saving is in turnLogAdapter.ts, the report in turnLogReport.ts.
 */
import { railroadTieValue } from '../Contract';
import type { GameContext, GameState, LedgerEntry } from '../stores/gameStore';

export interface TurnLogEntry {
  round: number;
  turn: number;
  phase: string;
  playerID: string;
  name: string;
  /** A bot seat (shown as "Name 🤖"). */
  bot: boolean;
  cash: number;
  debt: number;
  engines: (string | null)[];
  cargo: (string | null)[];
  upgrades: string[];
  hubCity: string | null;
  regionalOffice: string | null;
  exchangeCommodity: string | null;
  activeCities: number;
  /** Railroad ties from fulfilled contracts (what ends the game). */
  contractTies: number;
  deliveries: number;
  marketDeliveries: number;
  /** This turn's money changes: deliveries, loans, track, purchases. */
  ledger: LedgerEntry[];
}

/** The snapshot of `playerID` as their turn ends, or null if they aren't in the game. */
export function turnLogEntry(G: GameState, ctx: GameContext, playerID: string): TurnLogEntry | null {
  const props = G.players.find(([id]) => id === playerID)?.[1];
  if (!props) return null;
  const fulfilled = G.contracts.filter((c) => c.playerID === playerID && c.fulfilled);
  return {
    round: ctx.round ?? 0,
    turn: ctx.turn,
    phase: ctx.phase,
    playerID,
    name: props.name,
    bot: props.name.trim().endsWith('🤖'),
    cash: props.cash,
    debt: props.debt,
    engines: [...props.engines],
    cargo: [...props.cargo],
    upgrades: [...props.upgrades],
    hubCity: props.hubCity ?? null,
    regionalOffice: props.regionalOffice ?? null,
    exchangeCommodity: props.exchangeCommodity ?? null,
    activeCities: props.activeCities.length,
    contractTies: fulfilled.reduce((sum, c) => sum + railroadTieValue(c), 0),
    deliveries: fulfilled.length,
    marketDeliveries: fulfilled.filter((c) => c.type === 'market').length,
    ledger: G.turnLedger?.playerID === playerID ? structuredClone(G.turnLedger.entries) : [],
  };
}
