/**
 * Railroad ties for a delivery: the contract's own, plus one when the player who fulfills it has the
 * Commodities Exchange for its commodity (the rulebook, Commodities Exchange). The bonus depends on
 * what the player owned when they delivered, so `toggleContractFulfilled` records it on the contract.
 */
import { railroadTieValue, type Contract } from '../Contract';
import type { PlayerProps } from '../stores/gameStore';
import { EXCHANGE_DELIVERY_TIES } from './rulesData';

type ExchangeHolder = { upgrades: readonly string[] } & Pick<PlayerProps, 'exchangeCommodity'>;

/** Extra ties `player` would earn by fulfilling a contract for `commodity` now. */
export function exchangeTies(player: ExchangeHolder, commodity: string): number {
  return player.upgrades.includes('commodities-exchange') && player.exchangeCommodity === commodity ? EXCHANGE_DELIVERY_TIES : 0;
}

export interface DeliveryTies {
  /** The contract's own ties. */
  base: number;
  /** Extra from a Commodities Exchange; 0 without one. */
  bonus: number;
}

/**
 * A contract's ties: what it earned, once fulfilled; until then, what it would earn `player`
 * (its own ties only, without one).
 */
export function deliveryTies(
  contract: Pick<Contract, 'destinationKey' | 'commodity'> & Partial<Pick<Contract, 'fulfilled' | 'exchangeTies'>>,
  player?: ExchangeHolder
): DeliveryTies {
  const bonus = contract.fulfilled ? (contract.exchangeTies ?? 0) : player ? exchangeTies(player, contract.commodity) : 0;
  return { base: railroadTieValue(contract), bonus };
}

/** Ties a fulfilled contract earned, its Commodities Exchange bonus included. */
export function earnedTies(contract: Contract): number {
  const { base, bonus } = deliveryTies(contract);
  return base + bonus;
}
