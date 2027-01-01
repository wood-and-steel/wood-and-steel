/**
 * What purchases are worth (docs/BOT_PLAN.md, Heuristic player). Each engine, upgrade, and
 * independent railroad gets a value over the bot's planning horizon, from its current income
 * rate and plans. A purchase is worth making when its value beats its cost and it pays back
 * within the bot's patience. The estimates are deliberately simple; M7's tournament tunes them.
 */
import { commodities } from '../../data';
import type { EngineSlot } from '../../board/boardOps';
import { engineDistance } from '../../board/playerBoardData';
import type { Action } from '../engine/actions';
import {
  enginePurchases,
  indiePurchases,
  ownsEngineAtLeast,
  trackCost,
  upgradePurchases,
  type EnginePurchase,
  type UpgradePurchase,
} from '../engine/costs';
import { mapDistance, networkCities, routeCities } from '../engine/network';
import {
  ACQUISITION_TIES,
  EXCHANGE_DELIVERY_TIES,
  GAME_END_TIES,
  MARKET_CONTRACT_MIN_ENGINE,
  MONOPOLY_TIES,
  REGIONAL_OFFICE_END_TIES,
  UPGRADED_STATIONS_BONUS,
} from '../engine/rulesData';
import { gameEndTies } from '../engine/scoring';
import { deliverableContracts, engineTypes, fulfilledContracts, hasUpgrade, openMarketContracts, type BotWorld } from '../engine/world';
import { marketTableauSize, moneyValue } from '../../Contract';
import { earnedTies } from '../../rules/deliveryTies';
import { engineLevel } from '../engine/world';
import type { Params } from './params';
import { affinity, type Affinity } from './strategies';
import { cityDegree, commoditiesNear, type DeliveryPlan } from './plans';

export interface Investment {
  action: Action;
  cost: number;
  /** Value over the planning horizon, in dollars. */
  value: number;
  /** Turns to earn back the cost. */
  payback: number;
  /** Worth making however long it takes to pay back: trading in the John Bull, which holds back everything else. */
  anyPayback?: boolean;
  label: string;
}

/** What the bot has earned per turn so far (payments and ties), over at least a few turns. */
export function historicalRate(world: BotWorld, p: Params): number {
  const earned = fulfilledContracts(world).reduce((sum, c) => sum + moneyValue(c) + earnedTies(c) * p.tieDollars, 0);
  return earned / Math.max(4, world.turn);
}

/** A typical game (tournament averages), before the bots have a record to go by. */
export const TYPICAL_GAME_ROUNDS = 30;
export const TYPICAL_DELIVERIES_PER_ROUND = 0.55;
/**
 * Segments of engine runs a typical delivery takes: the way to the pickup, then to the destination,
 * counting the reach a run leaves unused. A John Bull alone delivers about every 7 rounds.
 */
export const SEGMENTS_PER_DELIVERY = 7;
/** Most deliveries a round the estimate allows; the best tenth of seats deliver 0.7 or more. */
const MAX_DELIVERIES_PER_ROUND = 0.8;
/** Rounds of the typical game blended into a record, so an early record doesn't swing estimates. */
const PRIOR_ROUNDS = 8;

/**
 * Rounds the game likely has left: the leader's game-end ties (from contracts) against the leader's pace so far,
 * blended toward a typical game's pace while the record is short.
 */
export function roundsLeft(world: BotWorld): number {
  const leader = Math.max(0, ...world.players.map(([id]) => gameEndTies(world, id)));
  const pace = (leader + (GAME_END_TIES / TYPICAL_GAME_ROUNDS) * PRIOR_ROUNDS) / (Math.max(0, world.turn) + PRIOR_ROUNDS);
  return Math.min(TYPICAL_GAME_ROUNDS + 8, Math.max(1, (GAME_END_TIES - leader) / pace));
}

/**
 * Deliveries a round to expect of the bot's engines before it has a record: a typical game's pace,
 * or less while its engines are too slow for that. A typical game's average comes mostly from
 * rounds with two fast engines, so a bot with only a John Bull is nowhere near it.
 */
export function expectedPace(world: BotWorld): number {
  const reach = engineTypes(world).reduce((sum, type) => sum + (type ? reachOf(world, type) : 0), 0);
  return Math.min(TYPICAL_DELIVERIES_PER_ROUND, reach / SEGMENTS_PER_DELIVERY);
}

/**
 * The bot's income per turn and deliveries per turn. A plan near completion has a high rate, so
 * income is estimated over a whole pickup-and-delivery cycle, and capped by the bot's record so far.
 * Deliveries per turn are the bot's record blended toward the pace its engines allow
 * (expectedPace): one plan's cycle undercounts deliveries made by two engines or picked up on the way.
 */
export function incomeEstimate(world: BotWorld, p: Params, best: DeliveryPlan | null): { perTurn: number; deliveriesPerTurn: number } {
  const delivered = fulfilledContracts(world).length;
  const record = (delivered + expectedPace(world) * PRIOR_ROUNDS) / (Math.max(0, world.turn) + PRIOR_ROUNDS);
  const deliveriesPerTurn = Math.min(MAX_DELIVERIES_PER_ROUND, Math.max(0.1, record));
  if (!best) return { perTurn: 1000, deliveriesPerTurn };
  const cycle = best.turns + 2;
  const cap = 2 * historicalRate(world, p) + 3000;
  return {
    perTurn: Math.min(cap, Math.max(1000, (best.utility - best.path.buildCost * p.trackCostShare) / cycle)),
    deliveriesPerTurn,
  };
}

function reachOf(world: BotWorld, engine: Parameters<typeof engineDistance>[0]): number {
  return engineDistance(engine, hasUpgrade(world, 'service-yard')).total;
}

/** A network city near where the best plan picks up (or delivers), for a new engine. */
function placementCity(world: BotWorld, best: DeliveryPlan | null): string {
  const network = [...networkCities(world)].sort();
  const goal = best?.pickup ?? best?.destination;
  if (!goal) return network[0];
  return network.reduce((a, b) => ((mapDistance(b, goal) ?? 99) < (mapDistance(a, goal) ?? 99) ? b : a));
}

/** Share of the bot's income a second engine adds (tuned with the solo benchmark). */
export const SECOND_ENGINE_SHARE = 0.5;

function engineValue(world: BotWorld, p: Params, w: BotWorld['bot']['weights'], purchase: EnginePurchase, perTurn: number): number {
  const newReach = reachOf(world, purchase.engine);
  let value: number;
  if (purchase.tradeIn) {
    const oldReach = reachOf(world, purchase.tradeIn);
    // Most of a delivery cycle is moving; a longer reach shortens that share.
    value = perTurn * p.horizon * 0.8 * (1 - oldReach / newReach);
    // Income with a John Bull is low because it's a John Bull, so value its replacement by the
    // income the faster engine brings, not by the income it's there to fix.
    if (purchase.tradeIn === 'john-bull') value *= newReach / oldReach;
  } else {
    // A second engine moves in the same Run Trains action as the first, so it nearly doubles
    // capacity; building and buying for both engines share the turn's other action. One slower
    // than the bot's engine adds less, in proportion to its reach.
    const owned = engineTypes(world).filter((t): t is NonNullable<typeof t> => t !== null);
    const bestReach = Math.max(0, ...owned.map((t) => reachOf(world, t)));
    value = perTurn * p.horizon * SECOND_ENGINE_SHARE * (bestReach > 0 ? Math.min(1, newReach / bestReach) : 1);
  }
  // The Mogul opens market contracts; money-minded bots care more.
  if (!ownsEngineAtLeast(world, MARKET_CONTRACT_MIN_ENGINE) && engineLevel(purchase.engine) >= engineLevel(MARKET_CONTRACT_MIN_ENGINE)) {
    // The first Mogul (or better) on the table fills the market tableau.
    const opensMarket = !world.players.some(([id]) => ownsEngineAtLeast(world, MARKET_CONTRACT_MIN_ENGINE, id));
    const markets = opensMarket ? marketTableauSize(world.players.length) : openMarketContracts(world).length;
    value += perTurn * p.horizon * 0.15 * (2 - w.tiesOverMoney) * Math.min(1, markets);
  }
  if (purchase.engine === 'mountain' || purchase.engine === 'challenger') value += perTurn * p.horizon * 0.2;
  if (purchase.engine === 'challenger') value += 2 * p.tieDollars;
  return value;
}

/**
 * Share of a bot's deliveries that come from the offer an Exchange can weight, when it names the
 * commodity: about half its deliveries are private contracts, and it takes about half of those offers.
 */
const EXCHANGE_DELIVERY_SHARE = 0.25;

function upgradeValue(
  world: BotWorld,
  p: Params,
  purchase: UpgradePurchase,
  best: DeliveryPlan | null,
  income: { perTurn: number; deliveriesPerTurn: number }
): number {
  const { perTurn, deliveriesPerTurn } = income;
  const types = engineTypes(world).filter((t): t is NonNullable<typeof t> => t !== null);
  switch (purchase.upgrade) {
    case 'upgraded-stations':
      // Permanent and paid on every delivery: worth it over the rest of the game, not just the horizon.
      return UPGRADED_STATIONS_BONUS * deliveriesPerTurn * roundsLeft(world);
    case 'timetable':
      return perTurn * p.horizon * 0.12;
    case 'service-yard': {
      const helped = types.filter((t) => ownsEngineAtLeastType(t, 'consolidation'));
      if (helped.length === 0) return 0;
      const reach = Math.max(...helped.map((t) => reachOf(world, t)));
      return perTurn * p.horizon * 0.5 * (1 / (reach + 1));
    }
    case 'roundhouse':
      return types.length === 2 ? perTurn * p.horizon * 0.08 : 0;
    case 'employment-office':
      return best && best.path.toBuild.length >= 2 ? perTurn * p.horizon * 0.08 : perTurn * p.horizon * 0.03;
    case 'hub': {
      const city = purchase.city!;
      const onPlan = best?.path.cities.includes(city) ? 1 : 0;
      const discount = p.horizon * 0.5 * 1000 * Math.min(1, cityDegree(city) / 5);
      // A third offer after each private delivery, cheaper track nearby, and a claim on the city.
      return perTurn * p.horizon * 0.15 + discount + (onPlan + p.competition) * p.tieDollars * 0.5;
    }
    case 'railyard': {
      const wanted = best ? [best.commodity] : [];
      const near = commoditiesNear(purchase.city!);
      const covers = wanted.filter((c) => near.has(c)).length + near.size / 10;
      return perTurn * p.horizon * 0.06 * Math.min(2, covers);
    }
    case 'regional-office':
      // Its end-of-game ties, plus an extra private offer naming one of the region's commodities
      // (narrower than the Hub's). No race premium: any player with 5 cities in a region may buy it.
      return REGIONAL_OFFICE_END_TIES * p.tieDollars + perTurn * p.horizon * 0.1;
    case 'commodities-exchange': {
      const commodity = commodities.get(purchase.commodity!);
      // Each round of private offers names the commodity with its monopolyChance, and the bot
      // reaches every supplier, so those offers are easier to fill (like the Hub's extra offer).
      const offers = perTurn * p.horizon * 0.15 * (commodity?.monopolyChance ?? 0);
      // An extra tie for each delivery of the commodity: the contracts it holds now, and later offers.
      const held = deliverableContracts(world).filter((c) => c.commodity === purchase.commodity).length;
      const later = deliveriesPerTurn * Math.min(p.horizon, roundsLeft(world)) * EXCHANGE_DELIVERY_SHARE * (commodity?.monopolyChance ?? 0);
      const extraTies = EXCHANGE_DELIVERY_TIES * (held + later) * p.tieDollars;
      return (MONOPOLY_TIES[purchase.commodity!] ?? 0) * p.tieDollars * (1 + p.competition) + extraTies + offers;
    }
  }
}

function ownsEngineAtLeastType(engine: Parameters<typeof engineLevel>[0], than: Parameters<typeof engineLevel>[0]): boolean {
  return engineLevel(engine) >= engineLevel(than);
}

/**
 * An independent railroad is worth the track it saves building (more on the plan's path), plus
 * the build actions it saves (two routes an action), each worth half a turn of income, plus the
 * tie the acquisition earns.
 */
function indieValue(world: BotWorld, p: Params, routeKeys: string[], best: DeliveryPlan | null, perTurn: number): number {
  const planCities = new Set(best?.path.cities ?? []);
  const track = routeKeys.reduce((sum, key) => {
    const useful = routeCities(key).some((c) => planCities.has(c)) ? 1.3 : 0.8;
    return sum + trackCost(world, key) * useful;
  }, 0);
  const actionsSaved = routeKeys.length / 2;
  return (track + actionsSaved * (perTurn / 2)) * p.indieFactor + ACQUISITION_TIES * p.tieDollars;
}

/**
 * Every purchase open to the bot, valued. Includes unaffordable ones (the policy may borrow).
 * `spare` is the best plan no engine is working on, where a second engine would be placed.
 */
export function investments(world: BotWorld, p: Params, best: DeliveryPlan | null, spare: DeliveryPlan | null = null): Investment[] {
  const income = incomeEstimate(world, p, best);
  const w = world.bot.weights;
  const used = new Set(world.turnState.actions);
  const list: Investment[] = [];
  // `turns`: how many turns `value` is earned over, for its payback.
  const add = (action: Action, cost: number, value: number, label: string, turns = p.horizon, anyPayback = false) => {
    const payback = value > 0 ? cost / (value / turns) : Infinity;
    list.push({ action, cost, value, payback, label, ...(anyPayback ? { anyPayback } : {}) });
  };

  const like = (kind: Affinity) => affinity(world.bot.strategy, kind);
  if (!used.has('buyEngine')) {
    for (const purchase of enginePurchases(world)) {
      const slot: EngineSlot = purchase.slot;
      const action: Action = purchase.tradeIn
        ? { type: 'buyEngine', engine: purchase.engine, slot }
        : { type: 'buyEngine', engine: purchase.engine, slot, city: placementCity(world, spare ?? best) };
      const value = engineValue(world, p, w, purchase, income.perTurn) * like('engines');
      add(action, purchase.cost, value, `engine ${purchase.engine}`, p.horizon, purchase.tradeIn === 'john-bull');
    }
  }
  if (!used.has('buyUpgrade')) {
    for (const purchase of upgradePurchases(world)) {
      const action: Action = { type: 'buyUpgrade', upgrade: purchase.upgrade };
      if (purchase.city) action.city = purchase.city;
      if (purchase.region) action.region = purchase.region;
      if (purchase.commodity) action.commodity = purchase.commodity;
      const value = upgradeValue(world, p, purchase, best, income) * like(UPGRADE_AFFINITY[purchase.upgrade]);
      const turns = purchase.upgrade === 'upgraded-stations' ? roundsLeft(world) : p.horizon;
      add(action, purchase.cost, value, `upgrade ${purchase.upgrade}`, turns);
    }
  }
  if (!used.has('acquireRailroad')) {
    for (const purchase of indiePurchases(world)) {
      const value = indieValue(world, p, purchase.routes, best, income.perTurn) * like('railroads');
      add({ type: 'acquireRailroad', name: purchase.name }, purchase.cost, value, `railroad ${purchase.name}`);
    }
  }
  return list;
}

const UPGRADE_AFFINITY: Record<UpgradePurchase['upgrade'], Affinity> = {
  'service-yard': 'movement',
  timetable: 'movement',
  roundhouse: 'movement',
  'upgraded-stations': 'stations',
  'employment-office': 'building',
  hub: 'hub',
  railyard: 'railyard',
  'regional-office': 'regionalOffice',
  'commodities-exchange': 'exchange',
};

/** Cash beyond this sits idle; the more of it, the longer a payback the bot accepts, and the less each dollar is worth. */
export const IDLE_CASH = 20000;
/** Cash beyond this is worth nothing to hold: a bot rarely finds a use for it before the game ends. */
export const SPARE_CASH = 40000;

/** What holding `cash` is worth: face value up to IDLE_CASH, then less for each dollar, down to nothing at SPARE_CASH. */
function holdingValue(cash: number): number {
  const range = SPARE_CASH - IDLE_CASH;
  const idle = Math.min(range, Math.max(0, cash - IDLE_CASH));
  return Math.min(cash, IDLE_CASH) + idle - (idle * idle) / (2 * range);
}

/** What spending `cost` gives up. It's less than `cost` when some of it comes from idle cash. */
export function priceOf(cost: number, cash: number): number {
  return holdingValue(cash) - holdingValue(cash - cost);
}

/** Worthwhile purchases: value beats the price (priceOf) and pays back within the bot's patience (unless `anyPayback`). Best first. */
export function worthwhile(list: Investment[], p: Params, cash = 0): Investment[] {
  const patience = p.maxPayback * (1 + Math.max(0, cash - IDLE_CASH) / IDLE_CASH);
  return list
    .filter((i) => i.value > priceOf(i.cost, cash) && (i.anyPayback || i.payback <= patience))
    .sort((a, b) => b.value - priceOf(b.cost, cash) - (a.value - priceOf(a.cost, cash)));
}
