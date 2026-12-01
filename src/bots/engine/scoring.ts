/**
 * Railroad ties (the rulebook, End of the Game). The app shows only
 * fulfillment ties, so the engine scores the bonuses itself. Connection bonuses and the West
 * Coast bonus (only the first player to build there scores it) aren't scored, and no heuristic
 * values reaching the West Coast.
 */
import { commodities } from '../../data';
import { railroadTieValue } from '../../Contract';
import {
  ACQUISITION_TIES,
  CHALLENGER_END_TIES,
  MONOPOLY_TIES,
  REGIONAL_OFFICE_END_TIES,
  breadthBonus,
  depthBonus,
} from './rulesData';
import { connectedToAllSuppliers } from './costs';
import { engineTypes, fulfilledContracts, playerProps, type BotWorld } from './world';

export interface TieBreakdown {
  /** From fulfilled contracts; the game ends at 40. */
  fulfillment: number;
  breadth: number;
  depth: number;
  monopoly: number;
  /** From acquired independent railroads, at the end of the game. */
  acquisitions: number;
  /** End of game: depth and acquisitions (above), Regional Office, and Challenger. */
  regionalOffice: number;
  challenger: number;
  total: number;
}

/** Deliveries per commodity from fulfilled contracts. */
export function deliveriesByCommodity(world: BotWorld, playerID: string = world.playerID): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const c of fulfilledContracts(world, playerID)) counts[c.commodity] = (counts[c.commodity] ?? 0) + 1;
  return counts;
}

export function fulfillmentTies(world: BotWorld, playerID: string = world.playerID): number {
  return fulfilledContracts(world, playerID).reduce((sum, c) => sum + railroadTieValue(c), 0);
}

/** Ties that count toward ending the game: from fulfilled contracts only. */
export function gameEndTies(world: BotWorld, playerID: string = world.playerID): number {
  return fulfillmentTies(world, playerID);
}

/** The bot's ties. Monopoly ties count only for the bot's own Commodities Exchange commodity. */
export function tieBreakdown(world: BotWorld, playerID: string = world.playerID): TieBreakdown {
  const counts = Object.values(deliveriesByCommodity(world, playerID));
  const fulfillment = fulfillmentTies(world, playerID);
  const breadth = breadthBonus(counts.length);
  const depth = depthBonus(Math.max(0, ...counts));
  const exchange = playerID === world.playerID ? world.bot.exchangeCommodity : null;
  const monopoly =
    exchange && connectedToAllSuppliers(world, exchange, playerID)
      ? (MONOPOLY_TIES[commodities.get(exchange)?.cities.length ?? 0] ?? 0)
      : 0;
  const acquisitions = (playerProps(world, playerID)?.railroadsAcquired ?? 0) * ACQUISITION_TIES;
  const regionalOffice = playerProps(world, playerID)?.regionalOffice ? REGIONAL_OFFICE_END_TIES : 0;
  const challenger = engineTypes(world, playerID).includes('challenger') ? CHALLENGER_END_TIES : 0;
  return {
    fulfillment,
    breadth,
    depth,
    monopoly,
    acquisitions,
    regionalOffice,
    challenger,
    total: fulfillment + breadth + depth + monopoly + acquisitions + regionalOffice + challenger,
  };
}
