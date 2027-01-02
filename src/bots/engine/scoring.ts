/**
 * Railroad ties (the rulebook, End of the Game). The app shows only
 * fulfillment ties, so the engine scores the bonuses itself. Connection bonuses aren't scored.
 * Nor is the West Coast bonus, since the world doesn't record who got there first; the
 * end-of-game push (heuristic/endgame.ts) values it, and the tournament adds it.
 */
import type { Contract } from '../../Contract';
import { deliveryTies, earnedTies } from '../../rules/deliveryTies';
import {
  ACQUISITION_TIES,
  BANKRUPTCY_TIES,
  CHALLENGER_END_TIES,
  MONOPOLY_TIES,
  REGIONAL_OFFICE_END_TIES,
} from './rulesData';
import { connectedToAllSuppliers } from './costs';
import { engineTypes, fulfilledContracts, playerProps, upgrades, type BotWorld } from './world';

export interface TieBreakdown {
  /** From fulfilled contracts; the game ends at 40. */
  fulfillment: number;
  monopoly: number;
  /** From acquired independent railroads, at the end of the game. */
  acquisitions: number;
  /** End of game: acquisitions (above), Regional Office, and Challenger. */
  regionalOffice: number;
  challenger: number;
  /** Lost for bankruptcies (0 or less). */
  bankruptcies: number;
  total: number;
}

export function fulfillmentTies(world: BotWorld, playerID: string = world.playerID): number {
  return fulfilledContracts(world, playerID).reduce((sum, c) => sum + earnedTies(c), 0);
}

/** Ties the bot would earn by fulfilling a contract now, its Commodities Exchange's extra tie included. */
export function tiesFor(world: BotWorld, contract: Pick<Contract, 'commodity' | 'destinationKey'>): number {
  const { base, bonus } = deliveryTies(contract, { upgrades: upgrades(world), exchangeCommodity: world.bot.exchangeCommodity });
  return base + bonus;
}

function bankruptcyTies(world: BotWorld, playerID: string): number {
  return (playerProps(world, playerID)?.bankruptcies ?? 0) * BANKRUPTCY_TIES;
}

/** Ties that count toward ending the game: from fulfilled contracts, less those lost to bankruptcies. */
export function gameEndTies(world: BotWorld, playerID: string = world.playerID): number {
  return fulfillmentTies(world, playerID) + bankruptcyTies(world, playerID);
}

/** The bot's ties. Monopoly ties count only for the bot's own Commodities Exchange commodity. */
export function tieBreakdown(world: BotWorld, playerID: string = world.playerID): TieBreakdown {
  const fulfillment = fulfillmentTies(world, playerID);
  const exchange = playerID === world.playerID ? world.bot.exchangeCommodity : null;
  const monopoly =
    exchange && connectedToAllSuppliers(world, exchange, playerID)
      ? (MONOPOLY_TIES[exchange] ?? 0)
      : 0;
  const acquisitions = (playerProps(world, playerID)?.railroadsAcquired ?? 0) * ACQUISITION_TIES;
  const regionalOffice = playerProps(world, playerID)?.regionalOffice ? REGIONAL_OFFICE_END_TIES : 0;
  const challenger =
    engineTypes(world, playerID).filter((e) => e === 'challenger').length * CHALLENGER_END_TIES;
  const bankruptcies = bankruptcyTies(world, playerID);
  return {
    fulfillment,
    monopoly,
    acquisitions,
    regionalOffice,
    challenger,
    bankruptcies,
    total: fulfillment + monopoly + acquisitions + regionalOffice + challenger + bankruptcies,
  };
}
