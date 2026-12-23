/**
 * The end-of-game push. Cash and debt count for nothing in the final score, so as the game runs
 * out the bot turns both into railroad ties: independent railroads, a Regional Office, a
 * Commodities Exchange, Challengers, and the West Coast bonus.
 *
 * Two stages:
 *  - The push, over the last PUSH_TURNS turns: a dollar is worth less each turn (`cashWorth`), and
 *    purchases on the way to ties (engines below a Challenger, track toward the coast) count
 *    their share of the ties (`tieInvestments`).
 *  - The final turn, once a player has the ties that end the game: `finalTurnAction` searches
 *    pairs of actions for the most ties, borrowing as much as it takes.
 */
import { cities } from '../../data';
import { applyAction, type Action } from '../engine/actions';
import { buildLimit, enginePurchases, indiePurchases, trackCost, upgradePurchases } from '../engine/costs';
import { roundhouseOptions, runOptions, runnableSlots, type EngineRun } from '../engine/movement';
import { canBuildRoute, networkCities, routeCities } from '../engine/network';
import { ENGINE_TYPES } from '../../board/playerBoardData';
import { CHALLENGER_END_TIES, ENGINE_PRICES, GAME_END_TIES, WEST_COAST_END_TIES, tradeInValue } from '../engine/rulesData';
import { borrowOptions } from '../engine/finance';
import { gameEndTies, tieBreakdown } from '../engine/scoring';
import { actionsLeft, bestEngineLevel, engineLevel, engineTypes, playerProps, type BotWorld } from '../engine/world';
import { roundsLeft, type Investment } from './invest';
import type { Params } from './params';
import { cheapestPath } from './plans';

/** Turns before the end over which cash loses its worth. */
export const PUSH_TURNS = 10;
/** Least a tie is worth to any bot during the push: what a small independent railroad's costs. */
export const PUSH_TIE_DOLLARS = 5000;
/** How far past its usual limit a bot borrows for ties during the push (no limit on the final turn). */
export const PUSH_DEBT = 25000;

const WEST_COAST = [...cities].filter(([, city]) => city.westCoast).map(([name]) => name);

/** Someone has the ties that end the game, so this round, and this turn, is the last. */
export function isFinalTurn(world: BotWorld): boolean {
  return world.players.some(([id]) => gameEndTies(world, id) >= GAME_END_TIES);
}

/** Turns the bot likely has left, counting this one. */
export function turnsLeft(world: BotWorld): number {
  return isFinalTurn(world) ? 1 : 1 + roundsLeft(world);
}

/** What a dollar is worth now, from 1 (before the push) down to 0 (the final turn). */
export function cashWorth(world: BotWorld): number {
  return Math.min(1, (turnsLeft(world) - 1) / PUSH_TURNS);
}

/** No player's track reaches a West Coast city yet. (The app asks who was first only after the game.) */
export function westCoastOpen(world: BotWorld): boolean {
  return !Object.entries(world.board.track).some(
    ([route, owners]) => owners.length > 0 && routeCities(route).some((city) => WEST_COAST.includes(city))
  );
}

const reachesCoast = (route: string) => routeCities(route).some((city) => WEST_COAST.includes(city));

/** Ties a purchase or a build adds to the final score by itself. */
export function endTiesOf(world: BotWorld, action: Action): number {
  const after = applyAction({ ...world, bot: { ...world.bot, cash: Infinity } }, action);
  if (!after.ok) return 0;
  const coast = action.type === 'buildTrack' && westCoastOpen(world) && action.routes.some(reachesCoast);
  return tieBreakdown(after.world).total - tieBreakdown(world).total + (coast ? WEST_COAST_END_TIES : 0);
}

/**
 * Engine purchases still needed after `engine` before the bot can buy a Challenger (0 for a
 * Challenger itself, 1 for a Mountain, or for a Mikado with a Hub), and what they cost.
 */
function stepsToChallenger(world: BotWorld, engine: Parameters<typeof engineLevel>[0]): { steps: number; cost: number } {
  const top = ENGINE_TYPES.length - 1;
  const stride = playerProps(world)?.hubCity ? 2 : 1;
  let level = engineLevel(engine);
  let steps = 0;
  let cost = 0;
  while (level < top) {
    const next = Math.min(top, level + stride);
    cost += ENGINE_PRICES[ENGINE_TYPES[next].id] - tradeInValue(ENGINE_TYPES[level].id);
    level = next;
    steps += 1;
  }
  return { steps, cost };
}

/**
 * Purchases that only pay as part of a longer push, with the share of the ties they lead to:
 * better engines on the way to a first Challenger, and track toward an unclaimed West Coast.
 * Each must be finishable in the turns left. `funds` is what the bot could spend by then.
 */
export function tieInvestments(world: BotWorld, p: Params, funds: number): Investment[] {
  const turns = Math.floor(turnsLeft(world));
  const tie = Math.max(p.tieDollars, PUSH_TIE_DOLLARS);
  const used = new Set(world.turnState.actions);
  const list: Investment[] = [];
  const add = (action: Action, cost: number, value: number, label: string) => list.push({ action, cost, value, payback: 0, label });

  if (!used.has('buyEngine') && !engineTypes(world).includes('challenger')) {
    for (const purchase of enginePurchases(world)) {
      if (!purchase.tradeIn || engineLevel(purchase.engine) <= bestEngineLevel(world)) continue;
      const rest = stepsToChallenger(world, purchase.engine);
      if (rest.steps === 0 || rest.steps >= turns || purchase.cost + rest.cost > funds) continue;
      const value = CHALLENGER_END_TIES * tie * (purchase.cost / (purchase.cost + rest.cost));
      add({ type: 'buyEngine', engine: purchase.engine, slot: purchase.slot }, purchase.cost, value, `toward a challenger: ${purchase.engine}`);
    }
  }

  if (!used.has('buildTrack') && westCoastOpen(world)) {
    const path = cheapestPath(world, networkCities(world), WEST_COAST);
    if (path && path.toBuild.length > 0 && Math.ceil(path.toBuild.length / buildLimit(world)) <= turns && path.buildCost <= funds) {
      const now = path.toBuild.slice(0, buildLimit(world));
      const cost = now.reduce((sum, route) => sum + trackCost(world, route), 0);
      add({ type: 'buildTrack', routes: now }, cost, WEST_COAST_END_TIES * tie * (cost / path.buildCost), 'toward the west coast');
    }
  }
  return list;
}

// --- The final turn --------------------------------------------------------------------

/** A run (or pair, or relay) for each set of contracts the engines could deliver now. */
function deliveries(world: BotWorld): Action[] {
  const slots = runnableSlots(world);
  const bySlot = slots.map((slot) => {
    const best = new Map<string, EngineRun>();
    for (const run of runOptions(world, slot)) {
      const ids = run.events.flatMap((e) => (e.kind === 'deliver' ? [e.contractId] : []));
      if (ids.length === 0) continue;
      const key = ids.sort().join('|');
      if (!best.has(key) && applyAction(world, { type: 'runTrains', runs: [run] }).ok) best.set(key, run);
    }
    return [...best.values()];
  });
  const actions: Action[] = bySlot.flat().map((run) => ({ type: 'runTrains', runs: [run] }));
  if (bySlot.length === 2) for (const a of bySlot[0]) for (const b of bySlot[1]) actions.push({ type: 'runTrains', runs: [a, b] });
  for (const option of roundhouseOptions(world)) actions.push({ type: 'runTrains', ...option });
  return actions;
}

/** Everything that could add ties, or make room for something that does, as one action. */
function finalOptions(world: BotWorld, extra: Action[]): Action[] {
  const used = new Set(world.turnState.actions);
  const options: Action[] = [];
  if (!used.has('runTrains')) options.push(...deliveries(world));
  if (!used.has('acquireRailroad')) for (const { name } of indiePurchases(world)) options.push({ type: 'acquireRailroad', name });
  if (!used.has('buyUpgrade')) {
    for (const u of upgradePurchases(world)) {
      if (u.upgrade === 'regional-office') options.push({ type: 'buyUpgrade', upgrade: u.upgrade, region: u.region });
      if (u.upgrade === 'commodities-exchange') options.push({ type: 'buyUpgrade', upgrade: u.upgrade, commodity: u.commodity });
    }
  }
  if (!used.has('buyEngine')) {
    const city = [...networkCities(world)].sort()[0];
    for (const e of enginePurchases(world)) {
      if (e.engine === 'challenger') options.push({ type: 'buyEngine', engine: e.engine, slot: e.slot, ...(e.tradeIn ? {} : { city }) });
    }
  }
  if (!used.has('buildTrack')) {
    if (westCoastOpen(world)) {
      const toBuild = cheapestPath(world, networkCities(world), WEST_COAST)?.toBuild ?? [];
      if (toBuild.length > 0 && toBuild.length <= buildLimit(world) && canBuildRoute(world, toBuild[0], networkCities(world))) {
        options.push({ type: 'buildTrack', routes: toBuild });
      }
    }
    options.push(...extra);
  }
  return options;
}

/**
 * The action to take on the bot's final turn: the first of the actions left that together add the
 * most ties, or null if none adds any. Loans are tried smallest first, so the bot borrows only
 * what the ties cost. `builds` are other builds worth trying, such as track a loaded engine needs.
 */
export function finalTurnAction(world: BotWorld, builds: Action[] = []): Action | null {
  const search = (at: BotWorld, left: number): { ties: number; action: Action | null } => {
    let best: { ties: number; action: Action | null } = { ties: 0, action: null };
    if (left <= 0) return best;
    const before = tieBreakdown(at).total;
    const loans: Action[] = left > 1 && !at.turnState.actions.includes('borrow') ? borrowOptions().map((amount) => ({ type: 'borrow', amount })) : [];
    for (const action of [...finalOptions(at, builds), ...loans]) {
      const result = applyAction(at, action);
      if (!result.ok) continue;
      const coast = action.type === 'buildTrack' && westCoastOpen(at) && action.routes.some(reachesCoast) ? WEST_COAST_END_TIES : 0;
      // The private contract a delivery earns can't be delivered this turn in the search's eyes.
      const next = { ...result.world, turnState: { ...result.world.turnState, awaitingOffers: false } };
      const ties = tieBreakdown(next).total - before + coast + search(next, left - 1).ties;
      if (ties > best.ties) best = { ties, action };
    }
    return best;
  };
  return search(world, actionsLeft(world)).action;
}
