/**
 * The end-of-game push. Cash and debt count for nothing in the final score, so as the game runs
 * out the bot turns both into railroad ties: independent railroads, a Regional Office, a
 * Commodities Exchange, Challengers, and the West Coast bonus.
 *
 * Two stages:
 *  - The push, over the last PUSH_TURNS turns: a dollar is worth less each turn (`cashWorth`), and
 *    purchases on the way to ties (engines below a Challenger, track toward the coast) count
 *    their share of the ties (`tieInvestments`).
 *  - The final turn, once a player has the ties that end the game, or is ready to reach them later
 *    this round: `finalTurnAction` searches
 *    pairs of actions for the most ties, borrowing as much as it takes.
 */
import { cities } from '../../data';
import { applyAction, type Action } from '../engine/actions';
import { buildLimit, enginePurchases, indiePurchases, trackCost, upgradePurchases } from '../engine/costs';
import { roundhouseOptions, runOptions, runnableSlots, type EngineRun } from '../engine/movement';
import { buildableRoutes, canBuildRoute, networkCities, routeCities } from '../engine/network';
import { ENGINE_TYPES } from '../../board/playerBoardData';
import { CHALLENGER_END_TIES, ENGINE_PRICES, GAME_END_TIES, HUB_ENGINE_SKIP_SURCHARGE, LOAN_ACTION_MAX, WEST_COAST_END_TIES, tradeInValue } from '../engine/rulesData';
import { borrowOptions } from '../engine/finance';
import { gameEndTies, tieBreakdown } from '../engine/scoring';
import { actionsLeft, bestEngineLevel, emptyTurnState, engineLevel, engineTypes, playerProps, type BotWorld } from '../engine/world';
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

/** More ties than a player can earn in one Run Trains, to skip the search for players far from the end. */
const MOST_TIES_A_TURN = 10;

/** The game as `playerID` will find it on their turn, so the engine's own rules apply to them. */
function seenBy(world: BotWorld, playerID: string): BotWorld | null {
  const player = playerProps(world, playerID);
  if (!player) return null;
  const { cash, debt, centralDebtServicePaid, westernDeliveryMade, exchangeCommodity } = player;
  return {
    ...world,
    playerID,
    currentPlayer: playerID,
    bot: { ...world.bot, cash, debt, centralDebtServicePaid, westernDeliveryMade, exchangeCommodity },
    turnState: emptyTurnState(),
  };
}

/**
 * Whether a player could reach the ties that end the game with one Run Trains on the track they
 * have, borrowing first if they need cash for debt service. Track they might build first isn't counted.
 */
function canEndGame(world: BotWorld, playerID: string): boolean {
  if (gameEndTies(world, playerID) < GAME_END_TIES - MOST_TIES_A_TURN) return false;
  const seat = seenBy(world, playerID);
  if (!seat) return false;
  const runs = deliveries(seat);
  if (runs.length === 0) return false;
  // The largest loan leaves the most cash after debt service, so no other needs trying.
  const loan = applyAction(seat, { type: 'borrow', amount: LOAN_ACTION_MAX });
  return [seat, ...(loan.ok ? [loan.world] : [])].some((start) =>
    runs.some((run) => {
      const after = applyAction(start, run);
      return after.ok && gameEndTies(after.world, playerID) >= GAME_END_TIES;
    })
  );
}

/** Answers by world: a decision asks many times about the same one, and worlds are never changed in place. */
const endsAfter = new WeakMap<BotWorld, boolean>();

/** A player who plays after the bot this round is ready to reach the ties that end the game. */
function endsAfterThisTurn(world: BotWorld): boolean {
  const known = endsAfter.get(world);
  if (known !== undefined) return known;
  const place = world.playOrder.indexOf(world.playerID);
  const ends = place !== -1 && world.playOrder.slice(place + 1).some((id) => canEndGame(world, id));
  endsAfter.set(world, ends);
  return ends;
}

/**
 * This turn is the bot's last: someone has the ties that end the game, or a player still to play
 * this round is ready to reach them.
 */
export function isFinalTurn(world: BotWorld): boolean {
  return world.players.some(([id]) => gameEndTies(world, id) >= GAME_END_TIES) || endsAfterThisTurn(world);
}

/** Turns the bot likely has left, counting this one. */
export function turnsLeft(world: BotWorld): number {
  return isFinalTurn(world) ? 1 : 1 + roundsLeft(world);
}

/** What a dollar is worth now, from 1 (before the push) down to 0 (the final turn). */
export function cashWorth(world: BotWorld): number {
  return Math.min(1, (turnsLeft(world) - 1) / PUSH_TURNS);
}

const reachesCoast = (route: string) => routeCities(route).some((city) => WEST_COAST.includes(city));

/**
 * No player has built to a West Coast city yet, judging by the board. (The app asks who was first
 * only after the game.) Track that came with an independent railroad wasn't built, so it doesn't count.
 */
export function westCoastOpen(world: BotWorld): boolean {
  const { track, acquiredTrack = {} } = world.board;
  return !Object.entries(track).some(
    ([route, owners]) => reachesCoast(route) && owners.some((id) => !acquiredTrack[route]?.includes(id))
  );
}

/** The cheapest track to build for the West Coast bonus, in order, or null if there's no way there. */
function coastTrack(world: BotWorld): { toBuild: string[]; buildCost: number } | null {
  const network = networkCities(world);
  if (!WEST_COAST.some((city) => network.has(city))) return cheapestPath(world, network, WEST_COAST);
  // Already there on acquired track: any one segment built to a coast city earns it.
  const [route] = buildableRoutes(world, network)
    .filter(reachesCoast)
    .sort((a, b) => trackCost(world, a) - trackCost(world, b));
  return route ? { toBuild: [route], buildCost: trackCost(world, route) } : null;
}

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
    if (next === level + 2) cost += HUB_ENGINE_SKIP_SURCHARGE;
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
    const path = coastTrack(world);
    if (path && path.toBuild.length > 0 && Math.ceil(path.toBuild.length / buildLimit(world)) <= turns && path.buildCost <= funds) {
      const now = path.toBuild.slice(0, buildLimit(world));
      const cost = now.reduce((sum, route) => sum + trackCost(world, route), 0);
      add({ type: 'buildTrack', routes: now }, cost, WEST_COAST_END_TIES * tie * (cost / path.buildCost), 'toward the west coast');
    }
  }
  return list;
}

// --- The final turn --------------------------------------------------------------------

/**
 * A run (or pair, or relay) for each set of contracts the engines could deliver now. Money isn't
 * checked here: in a pair, the first delivery's payment can cover the second's debt service, and
 * which goes first can change what's due, so pairs come in both orders for the search to check.
 */
function deliveries(world: BotWorld): Action[] {
  const rich: BotWorld = { ...world, bot: { ...world.bot, cash: Infinity } };
  const slots = runnableSlots(world);
  const bySlot = slots.map((slot) => {
    const best = new Map<string, EngineRun>();
    for (const run of runOptions(world, slot)) {
      const ids = run.events.flatMap((e) => (e.kind === 'deliver' ? [e.contractId] : []));
      if (ids.length === 0) continue;
      const key = ids.sort().join('|');
      if (!best.has(key) && applyAction(rich, { type: 'runTrains', runs: [run] }).ok) best.set(key, run);
    }
    return [...best.values()];
  });
  const actions: Action[] = bySlot.flat().map((run) => ({ type: 'runTrains', runs: [run] }));
  if (bySlot.length === 2) {
    for (const a of bySlot[0]) for (const b of bySlot[1]) actions.push({ type: 'runTrains', runs: [a, b] }, { type: 'runTrains', runs: [b, a] });
  }
  for (const option of roundhouseOptions(world)) actions.push({ type: 'runTrains', ...option });
  return actions;
}

/** With `left` actions: everything that could add ties, or set up an action that does. */
function finalOptions(world: BotWorld, extra: Action[], left: number): Action[] {
  const used = new Set(world.turnState.actions);
  const options: Action[] = [];
  if (!used.has('runTrains')) options.push(...deliveries(world));
  if (!used.has('acquireRailroad')) for (const { name } of indiePurchases(world)) options.push({ type: 'acquireRailroad', name });
  if (!used.has('buyUpgrade')) {
    // A Hub lets the bot skip the engine between its best one and the Challenger. Any city will do.
    const hubReachesChallenger = left > 1 && !used.has('buyEngine') && bestEngineLevel(world) === ENGINE_TYPES.length - 3;
    let hubListed = false;
    for (const u of upgradePurchases(world)) {
      if (u.upgrade === 'hub' && hubReachesChallenger && !hubListed) {
        options.push({ type: 'buyUpgrade', upgrade: u.upgrade, city: u.city });
        hubListed = true;
      }
      if (u.upgrade === 'regional-office') options.push({ type: 'buyUpgrade', upgrade: u.upgrade, region: u.region });
      if (u.upgrade === 'commodities-exchange') options.push({ type: 'buyUpgrade', upgrade: u.upgrade, commodity: u.commodity });
    }
  }
  if (!used.has('buyEngine')) {
    const city = [...networkCities(world)].sort()[0];
    for (const e of enginePurchases(world)) {
      if (e.engine === 'challenger') options.push({ type: 'buyEngine', engine: e.engine, slot: e.slot, ...(e.tradeIn ? {} : { city }) });
      // A better engine may reach a delivery the old one can't.
      else if (e.tradeIn && left > 1 && !used.has('runTrains')) options.push({ type: 'buyEngine', engine: e.engine, slot: e.slot });
    }
  }
  if (!used.has('buildTrack')) {
    if (westCoastOpen(world)) {
      const toBuild = coastTrack(world)?.toBuild ?? [];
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
    for (const action of [...finalOptions(at, builds, left), ...loans]) {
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
