import type { Contract } from '../Contract';
import { earnedTies } from '../rules/deliveryTies';

/**
 * Railroad ties a player has earned from fulfilled contracts, Commodities Exchange bonuses
 * included: the count the app shows, and the one that ends the game at 40. Acquired independent railroads and the other bonuses are counted at
 * the table at the end of the game.
 */
export function contractTies(contracts: readonly Contract[], playerID: string): number {
  return contracts
    .filter((c) => c.playerID === playerID && c.fulfilled)
    .reduce((sum, c) => sum + earnedTies(c), 0);
}
