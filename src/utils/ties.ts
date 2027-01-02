import type { Contract } from '../Contract';
import { earnedTies } from '../rules/deliveryTies';
import { BANKRUPTCY_TIES } from '../rules/rulesData';
import type { PlayerProps } from '../stores/gameStore';

/** The parts of `G` a player's ties so far depend on. */
interface TiesGame {
  contracts: readonly Contract[];
  players: readonly (readonly [string, Pick<PlayerProps, 'bankruptcies'>])[];
}

/**
 * A player's railroad ties so far: those from fulfilled contracts, Commodities Exchange bonuses
 * included, less 5 for each bankruptcy, so they can be below zero. This is the count the app shows,
 * and the one that ends the game at 40. Acquired independent railroads and the other bonuses are
 * added at the end of the game (finalScore).
 */
export function tiesSoFar({ contracts, players }: TiesGame, playerID: string): number {
  const earned = contracts
    .filter((c) => c.playerID === playerID && c.fulfilled)
    .reduce((sum, c) => sum + earnedTies(c), 0);
  return earned + (players.find(([id]) => id === playerID)?.[1].bankruptcies ?? 0) * BANKRUPTCY_TIES;
}

/** A count of ties to show: bankruptcies can take it below zero, e.g. "−5", with a real minus sign. */
export function formatTies(ties: number): string {
  return ties < 0 ? `−${-ties}` : String(ties);
}
