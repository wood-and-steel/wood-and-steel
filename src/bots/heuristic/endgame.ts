/**
 * The end-of-game push. Cash and debt count for nothing in the final score, so as the game runs
 * out the bot turns both into railroad ties (keeping back this round's debt service, since
 * going bankrupt costs ties): independent railroads, a Regional Office, a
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
import { reachesWestCoast } from '../../rules/westCoast';
import { applyAction, type Action } from '../engine/actions';
import { buildLimit, enginePurchases, indiePurchases, trackCost, upgradePurchases } from '../engine/costs';
import { roundhouseOptions, runOptions, runnableSlots, type EngineRun } from '../engine/movement';
import { canBuildRoute, networkCities } from '../engine/network';
import { ENGINE_TYPES } from '../../board/playerBoardData';
import { BANKRUPTCY_TIES, CHALLENGER_END_TIES, ENGINE_PRICES, GAME_END_TIES, HUB_ENGINE_SKIP_SURCHARGE, WEST_COAST_END_TIES, tradeInValue } from '../engine/rulesData';
import { borrowOptions, debtServiceDue, serviceOn } from '../engine/finance';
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
  const { cash, debt, exchangeCommodity } = player;
  return {
    ...world,
    playerID,
    currentPlayer: playerID,
    bot: { ...world.bot, cash, debt, exchangeCommodity },
    turnState: emptyTurnState(),
  };
}

/**
 * Whether a player could reach the ties that end the game with one Run Trains on the track they
 * have. Track they might build first isn't counted.
 */
function canEndGame(world: BotWorld, playerID: string): boolean {
  if (gameEndTies(world, playerID) < GAME_END_TIES - MOST_TIES_A_TURN) return false;
  const seat = seenBy(world, playerID);
  if (!seat) return false;
  return deliveries(seat).some((run) => {
    const after = applyAction(seat, run);
    return after.ok && gameEndTies(after.world, playerID) >= GAME_END_TIES;
  });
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
 * A player has the ties that end the game and will still have them at the round's end: not if they
 * have taken their turn and can't pay the debt service it charges.
 */
function endsGame(world: BotWorld, playerID: string): boolean {
  const ties = gameEndTies(world, playerID);
  const player = playerProps(world, playerID);
  const place = world.playOrder.indexOf(playerID);
  const played = place !== -1 && place < world.playOrder.indexOf(world.playerID);
  const bankrupt = played && player !== undefined && debtServiceDue(world.round) && serviceOn(player.debt) > player.cash;
  return ties + (bankrupt ? BANKRUPTCY_TIES : 0) >= GAME_END_TIES;
}

/**
 * This turn is the bot's last: someone has the ties that end the game, or a player still to play
 * this round is ready to reach them.
 */
export function isFinalTurn(world: BotWorld): boolean {
  return world.players.some(([id]) => endsGame(world, id)) || endsAfterThisTurn(world);
}

/** Turns the bot likely has left, counting this one. */
export function turnsLeft(world: BotWorld): number {
  return isFinalTurn(world) ? 1 : 1 + roundsLeft(world);
}

/** What a dollar is worth now, from 1 (before the push) down to 0 (the final turn). */
export function cashWorth(world: BotWorld): number {
  return Math.min(1, (turnsLeft(world) - 1) / PUSH_TURNS);
}

/** The West Coast bonus can still be won: no player's track, built or acquired, has reached it yet, and nobody has lost it. */
export function westCoastOpen(world: BotWorld): boolean {
  if (world.westCoastLost) return false;
  return !Object.entries(world.board.track).some(([route, owners]) => owners.length > 0 && reachesWestCoast(route));
}

/** Ties for reaching the West Coast first, if the action that led from `world` to `after` did. */
function coastTies(world: BotWorld, after: BotWorld): number {
  return westCoastOpen(world) && !westCoastOpen(after) ? WEST_COAST_END_TIES : 0;
}

/** The cheapest track to build for the West Coast bonus, in order, or null if there's no way there. */
function coastTrack(world: BotWorld): { toBuild: string[]; buildCost: number } | null {
  return cheapestPath(world, networkCities(world), WEST_COAST);
}

/** Ties a purchase or a build adds to the final score by itself, the West Coast bonus included. */
export function endTiesOf(world: BotWorld, action: Action): number {
  const after = applyAction({ ...world, bot: { ...world.bot, cash: Infinity } }, action);
  if (!after.ok) return 0;
  return tieBreakdown(after.world).total - tieBreakdown(world).total + coastTies(world, after.world);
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
 * A run (or pair, or relay) for each set of contracts the engines could deliver now. Pairs come in
 * both orders, since only one of them may work.
 */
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
 * most ties, or null if none adds any. Ending the turn without the cash for this round's debt service
 * counts as the ties that loses. Loans are tried smallest first, so the bot borrows only
 * what the ties cost. `builds` are other builds worth trying, such as track a loaded engine needs.
 */
export function finalTurnAction(world: BotWorld, builds: Action[] = []): Action | null {
  const search = (at: BotWorld, left: number): { ties: number; action: Action | null } => {
    // Stopping here: nothing more to gain, but ties to lose if debt service can't be paid.
    const short = debtServiceDue(at.round) && serviceOn(at.bot.debt) > at.bot.cash;
    let best: { ties: number; action: Action | null } = { ties: short ? BANKRUPTCY_TIES : 0, action: null };
    if (left <= 0) return best;
    const before = tieBreakdown(at).total;
    const loans: Action[] = (left > 1 || short) && !at.turnState.actions.includes('borrow') ? borrowOptions().map((amount) => ({ type: 'borrow', amount })) : [];
    for (const action of [...finalOptions(at, builds, left), ...loans]) {
      const result = applyAction(at, action);
      if (!result.ok) continue;
      // The private contract a delivery earns can't be delivered this turn in the search's eyes.
      const next = { ...result.world, turnState: { ...result.world.turnState, awaitingOffers: false } };
      const ties = tieBreakdown(next).total - before + coastTies(at, next) + search(next, left - 1).ties;
      if (ties > best.ties) best = { ties, action };
    }
    return best;
  };
  return search(world, actionsLeft(world)).action;
}
