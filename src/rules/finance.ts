/**
 * Money: contract payouts, debt service, borrowing and repaying (the rulebook, Fulfilling a
 * contract, Debt service, Borrow money, Repay debt). Amounts are in dollars. Shared by the player app and the bots.
 */
import { moneyValue, type Contract } from '../Contract';
import type { CutOffCity, SoldSegment } from './bankruptcy';
import type { EngineTypeId } from './playerBoard';
import {
  BONUS_VALUE_ENGINES,
  BONUS_VALUE_MULTIPLIER,
  BORROW_STEP,
  DEBT_FLOOR,
  DEBT_SERVICE_EVERY_ROUND_FROM,
  DEBT_SERVICE_ONCE_ROUND,
  DEBT_SERVICE_PERCENT,
  LOAN_ACTION_MAX,
  UPGRADED_STATIONS_BONUS,
} from './rulesData';

/** Debt service on $X of debt: 10%, rounded down to $1,000, except that $5,000 of debt (10% is $500) costs $1,000. */
export function serviceOn(debt: number): number {
  if (debt <= 0) return 0;
  return Math.max(1, Math.floor((debt * DEBT_SERVICE_PERCENT) / 100 / 1000)) * 1000;
}

/** Whether every player pays debt service at the end of `round`: once in round 5, then every round from round 9. */
export function debtServiceDue(round: number): boolean {
  return round === DEBT_SERVICE_ONCE_ROUND || round >= DEBT_SERVICE_EVERY_ROUND_FROM;
}

/** The first round, from `round` on, that ends with debt service. */
export function nextDebtServiceRound(round: number): number {
  return round <= DEBT_SERVICE_ONCE_ROUND ? DEBT_SERVICE_ONCE_ROUND : Math.max(round, DEBT_SERVICE_EVERY_ROUND_FROM);
}

/** How many of the `rounds` rounds from `round` on end with debt service. */
export function debtServicesWithin(round: number, rounds: number): number {
  let count = 0;
  for (let r = round; r < round + rounds; r++) if (debtServiceDue(r)) count += 1;
  return count;
}

/** A player's debt service at a round end. The fields after `borrowed` are for a bankrupt player. */
export interface DebtServiceCharge {
  paid: number;
  /** What went on their debt because selling track didn't cover it; in old games, the loan the app took. */
  borrowed: number;
  /** What their cash didn't cover. Present only if they went bankrupt. */
  shortfall?: number;
  /** The Segments they sold for it. Absent until they have, and play waits; empty if they had none to sell. */
  sold?: SoldSegment[];
  /** The cities the sale cut off, and where an engine in each goes. */
  cutOff?: CutOffCity[];
  /** The sale lost them the West Coast bonus, which then goes to nobody. */
  westCoastLost?: boolean;
}

/** What a player's cash doesn't cover of their debt service; above 0, they're bankrupt. */
export function serviceShortfall(player: { cash: number; debt: number }): number {
  return Math.max(0, serviceOn(player.debt) - player.cash);
}

/** Gross payment for a contract: its value (x1 1/3 for a Mountain or Challenger) plus Upgraded Stations. */
export function deliveryPayment(
  contract: Pick<Contract, 'destinationKey' | 'commodity'>,
  engine: EngineTypeId | null,
  upgradedStations: boolean
): number {
  let value = moneyValue(contract);
  if (engine && BONUS_VALUE_ENGINES.includes(engine)) {
    value = Math.floor((value * BONUS_VALUE_MULTIPLIER) / 1000) * 1000;
  }
  return value + (upgradedStations ? UPGRADED_STATIONS_BONUS : 0);
}

/** Amounts a player may borrow in one action: $5,000 steps up to $25,000. */
export function borrowOptions(): number[] {
  const options: number[] = [];
  for (let amount = BORROW_STEP; amount <= LOAN_ACTION_MAX; amount += BORROW_STEP) options.push(amount);
  return options;
}

/** Amounts a player may repay in one action: $5,000 steps up to $25,000, never leaving less than the debt floor, and only with the cash. */
export function repayOptions(state: { debt: number; cash: number }): number[] {
  const most = Math.min(LOAN_ACTION_MAX, state.debt - DEBT_FLOOR, state.cash);
  const options: number[] = [];
  for (let amount = BORROW_STEP; amount <= most; amount += BORROW_STEP) options.push(amount);
  return options;
}

/** A delivery's money, line by line, for the delivery receipt and the fulfil move. */
export interface DeliveryBreakdown {
  /** The contract's own value. */
  value: number;
  /** Extra from a Mountain or Challenger (1 1/3x, rounded down to $1,000); 0 otherwise. */
  engineBonus: number;
  /** Upgraded Stations' $3,000; 0 without it. */
  stationsBonus: number;
  /** value + bonuses: what goes to the player's cash. */
  total: number;
}

/**
 * Money for delivering `contract` with `engine` (null when the delivering engine doesn't matter
 * or isn't known: no engine bonus). Every line is separate so the receipt can show only the ones
 * that apply.
 */
export function deliveryBreakdown(
  player: { upgrades: readonly string[] },
  contract: Pick<Contract, 'destinationKey' | 'commodity'>,
  engine: EngineTypeId | null
): DeliveryBreakdown {
  const value = moneyValue(contract);
  const engineBonus = deliveryPayment(contract, engine, false) - value;
  const stationsBonus = player.upgrades.includes('upgraded-stations') ? UPGRADED_STATIONS_BONUS : 0;
  return { value, engineBonus, stationsBonus, total: value + engineBonus + stationsBonus };
}

/** Whether a player's two engines would pay differently, so the receipt must ask which one delivered. */
export function deliveringEngineMatters(engines: readonly (EngineTypeId | null)[]): boolean {
  const owned = engines.filter((e): e is EngineTypeId => e !== null);
  return new Set(owned.map((e) => BONUS_VALUE_ENGINES.includes(e))).size > 1;
}

/** The engine whose bonus applies when the player didn't say which delivered: one only if they all pay alike. */
export function defaultDeliveringEngine(engines: readonly (EngineTypeId | null)[]): EngineTypeId | null {
  const owned = engines.filter((e): e is EngineTypeId => e !== null);
  return owned.length > 0 && !deliveringEngineMatters(engines) ? owned[0] : null;
}

/** Money-log labels for the moves that happen at most once a turn; the bot runner looks for them on resume. */
export const LEDGER_LABELS = {
  borrowed: 'Borrowed',
  repaid: 'Repaid debt',
  paidForTrack: 'Paid for track',
} as const;

/**
 * What a delivery would pay with the lowest- and highest-paying of the player's engines. They
 * differ only when one engine is a Mountain or Challenger and the other isn't; with no engines,
 * both are the no-bonus payout.
 */
export function deliveryRange(
  player: { upgrades: readonly string[]; engines: readonly (EngineTypeId | null)[] },
  contract: Pick<Contract, 'destinationKey' | 'commodity'>
): { low: DeliveryBreakdown; high: DeliveryBreakdown } {
  const owned = player.engines.filter((e): e is EngineTypeId => e !== null);
  const all = (owned.length > 0 ? owned : [null]).map((e) => deliveryBreakdown(player, contract, e));
  const byTotal = [...all].sort((a, b) => a.total - b.total);
  return { low: byTotal[0], high: byTotal[byTotal.length - 1] };
}
