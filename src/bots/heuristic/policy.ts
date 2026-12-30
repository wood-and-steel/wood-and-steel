/**
 * The heuristic player (docs/BOT_PLAN.md, Heuristic player). Each call decides one action:
 *
 *  1. Required choices: starting cities, a private contract from the offers, placing an engine.
 *  2. Plans for both engines (a different contract each), and free pickups for them.
 *  3. A delivery that can happen right now, with the other engine moving along its plan in the same action.
 *  4. With both actions left: track a loaded engine is about to need, else a purchase worth more than
 *     an action spent on the plans, or the track they lack.
 *  5. Run Trains (once a turn): both engines along their plans in one action.
 *  6. Track a loaded engine is about to need, a purchase, or the track the plans lack, or a loan for
 *     that track if the bot can't afford it.
 *  7. Otherwise: the opening loan, redraw a hopeless private contract, repay debt, build track that
 *     later contracts are likely to need, move idle engines into place, go first next round, or
 *     end the turn.
 *
 * Near the end of the game, cash loses its worth and ties are bought with it, on credit if need
 * be, and the final turn is searched for the most ties (endgame.ts).
 *
 * An empty engine with no plan it can pay for moves into place whenever the other engine runs.
 *
 * Choices among near-equal options are random within the bot's variability band, using its
 * seeded Rng, so a bot's play is reproducible for a given state.
 */
import { applyAction, availableStartingPairs, type Action } from '../engine/actions';
import { buildLimit, unplacedEngineSlots } from '../engine/costs';
import { debtServiceForDelivery, repayOptions } from '../engine/finance';
import { engineReach, roundhouseOptions, runOptions, runnableSlots, suppliedAt, type EngineRun } from '../engine/movement';
import type { EngineSlot } from '../../board/boardOps';
import { bfs, canBuildRoute, networkCities, routeCities, trackAdjacency } from '../engine/network';
import { BORROW_STEP, DEBT_SERVICE_PER_STEP, LOAN_ACTION_MAX } from '../engine/rulesData';
import { trackCost } from '../engine/costs';
import {
  actionsLeft,
  cargo,
  deliverableContracts,
  engineCities,
  engineTypes,
  emptyTurnState,
  openPrivateContracts,
  type BotWorld,
} from '../engine/world';
import type { Policy, PolicyDecision } from '../policy';
import type { Rng } from '../rng';
import type { BotPlan } from '../state/botStates';
import { trackAhead } from './ahead';
import { PUSH_DEBT, PUSH_TIE_DOLLARS, cashWorth, endTiesOf, finalTurnAction, isFinalTurn, tieInvestments, turnsLeft } from './endgame';
import { incomeEstimate, investments, priceOf, roundsLeft, worthwhile, type Investment } from './invest';
import { chooseWithinBand, inTheWest, params, paramsFor, type Params } from './params';
import { cheapestPath, planForOffer, plansBySlot, rankPlans, type DeliveryPlan } from './plans';

/** A plan the bot keeps between turns gets this bonus, so it doesn't flip-flop. */
export const STICKINESS = 1.25;
/** How far past its usual limit a bot borrows to deliver cargo it is already carrying. */
export const EMERGENCY_DEBT = 15000;

/**
 * What the bot still owes on its opening loan past its limit. It comes on top of any room past the
 * limit, so that loan doesn't use the room up. Later loans don't count, or each would make room for
 * the next.
 */
function openingExcess(world: BotWorld, p: Params): number {
  return Math.max(0, Math.min(world.bot.debt, world.bot.openingDebt) - p.maxDebt);
}

/** How far past its limit a bot may borrow for ties during the push. */
function pushDebt(world: BotWorld, p: Params): number {
  return PUSH_DEBT + openingExcess(world, p);
}

/** How far past its limit a bot may borrow in an emergency now: on top of the push's room, once it has begun. */
export function emergencyDebt(world: BotWorld, p: Params = params(world)): number {
  return EMERGENCY_DEBT + openingExcess(world, p) + (cashWorth(world) < 1 ? PUSH_DEBT : 0);
}

const valid = (world: BotWorld, action: Action) => applyAction(world, action).ok;
const endTurn: PolicyDecision = { action: { type: 'endTurn' } };

function toRecord(plan: DeliveryPlan): BotPlan {
  return { contractId: plan.contractId, commodity: plan.commodity, destination: plan.destination, slot: plan.slot, pickup: plan.pickup };
}

// --- Required choices -----------------------------------------------------------------

/** Starting cities are picked at random among the pairs still open, not by their value. */
function chooseStart(world: BotWorld, rng: Rng): PolicyDecision | null {
  const pairs = availableStartingPairs(world);
  if (pairs.length === 0) return null;
  const pair = pairs[Math.floor(rng.next() * pairs.length)];
  return { action: { type: 'chooseStartingCities', pair }, plan: null };
}

function chooseOffer(world: BotWorld, p: Params, rng: Rng): PolicyDecision | null {
  const offers = world.turnState.offers ?? [];
  if (offers.length === 0) return null;
  const scored = offers.map((offer) => ({ offer, score: planForOffer(world, p, offer)?.rate ?? -Infinity }));
  const finite = scored.filter((s) => Number.isFinite(s.score));
  const choice = chooseWithinBand(finite.length > 0 ? finite : scored.map((s) => ({ ...s, score: 0 })), p.band, () => rng.next())!;
  return { action: { type: 'choosePrivateContract', offer: choice.offer } };
}

/**
 * The starting engine goes in a city on the bot's network that supplies its contract's commodity,
 * so it loads there for free, even if the plan would rather build to another supplier. If several
 * cities supply it, the one with the cheapest (then shortest) way to the destination.
 */
function choosePlacement(world: BotWorld, p: Params): PolicyDecision | null {
  const slot = unplacedEngineSlots(world)[0];
  if (slot === undefined) return null;
  const network = [...networkCities(world)].sort();
  const plans = rankPlans(world, p).filter((plan) => plan.slot === slot);
  for (const plan of plans) {
    const suppliers = network.filter((city) => suppliedAt(world, city).has(plan.commodity));
    const city = cheapestPath(world, suppliers, [plan.destination])?.cities[0];
    if (city) return { action: { type: 'placeEngine', slot, city } };
  }
  const start = plans[0]?.start;
  return { action: { type: 'placeEngine', slot, city: start && network.includes(start) ? start : network[0] } };
}

// --- Engine assignment -----------------------------------------------------------------

/**
 * Whether a plan's contract is a held one (private, or a claimed market one) that the loads
 * aboard already need. An open market contract is never taken this way: the engine claims it
 * with its own pickup.
 */
function covered(world: BotWorld, plan: DeliveryPlan): boolean {
  return (
    deliverableContracts(world).some((c) => c.id === plan.contractId) &&
    cargo(world).filter((load) => load === plan.commodity).length >= destinationsFor(world, plan.commodity)
  );
}

/**
 * Plans for both engines at once: each engine works on a different contract, and the pair (or a
 * single plan, if the other engine has nothing worth doing) with the best combined score wins,
 * within the bot's variability band. A plan kept from earlier turns gets the stickiness bonus.
 * Only plans the bot can pay for, or that deliver cargo already aboard, are assigned.
 *
 * Loads can't be dropped, so an empty engine never plans a contract whose commodity the other
 * engine already carries (unless there are more such contracts than loads), and a loaded engine
 * with a plan for its cargo always keeps one.
 * Returns the assigned plans, best first.
 */
export function assignEngines(world: BotWorld, p: Params, rng: Rng, bySlot = plansBySlot(world, p)): DeliveryPlan[] {
  const kept = world.bot.plan?.contractId ?? null;
  const loads = cargo(world);
  const score = (plan: DeliveryPlan) =>
    plan.contractId !== null && plan.contractId === kept ? plan.rate * (plan.rate > 0 ? STICKINESS : 1 / STICKINESS) : plan.rate;
  const usable = (slot: EngineSlot) =>
    bySlot[slot]
      .filter((plan) => (loads[slot] === null ? plan.affordable && !covered(world, plan) : loads[slot] === plan.commodity))
      .map((plan) => ({ plan, score: score(plan) }));
  const a = usable(0);
  const b = usable(1);
  // A loaded engine that can deliver its cargo is in every assignment.
  const mustA = loads[0] !== null && a.length > 0;
  const mustB = loads[1] !== null && b.length > 0;
  const pairs: { plans: DeliveryPlan[]; score: number }[] = [];
  // A second plan adds to the pair only when it's worth something; a lone plan counts as it is.
  const add = (x: { plan: DeliveryPlan; score: number } | null, y: { plan: DeliveryPlan; score: number } | null) => {
    const parts = [x, y].filter((part): part is { plan: DeliveryPlan; score: number } => part !== null);
    if (parts.length === 0) return;
    const total = parts.length === 1 ? parts[0].score : parts.reduce((sum, part) => sum + Math.max(0, part.score), 0);
    pairs.push({ plans: parts.sort((m, n) => n.score - m.score).map((part) => part.plan), score: total });
  };
  for (const x of a) add(x, null);
  for (const y of b) add(null, y);
  for (const x of a) for (const y of b) if (x.plan.contractId !== y.plan.contractId) add(x, y);
  // (Both loaded with one contract between them: one of them has to wait.)
  const keeps = pairs.filter(({ plans }) => (!mustA || plans.some((x) => x.slot === 0)) && (!mustB || plans.some((x) => x.slot === 1)));
  return chooseWithinBand(keeps.length > 0 ? keeps : pairs, p.band, () => rng.next())?.plans ?? [];
}

/**
 * A way out for a bot that's stuck: nothing aboard and no plan it can pay for within its usual
 * debt limit, so it earns nothing and stays stuck. The best plan it could pay for with the
 * emergency room on top, as long as the delivery still pays for its own debt service. Pass every
 * engine's plans: a slower one may be the one paid enough.
 */
function rescuePlan(world: BotWorld, p: Params, plans: DeliveryPlan[]): DeliveryPlan | null {
  const { cash, debt } = world.bot;
  const room = Math.max(0, p.maxDebt + emergencyDebt(world, p) - debt);
  return (
    [...plans].sort((a, b) => b.rate - a.rate).find((plan) => {
      const loan = Math.ceil(Math.max(0, plan.path.buildCost - cash) / BORROW_STEP) * BORROW_STEP;
      const { service } = debtServiceForDelivery({ ...world.bot, debt: debt + loan }, plan.destination);
      return plan.rate > 0 && loan <= Math.min(room, LOAN_ACTION_MAX) && service <= plan.payment;
    }) ?? null
  );
}

/** Free pickup: an engine with a plan, empty and sitting in a city that supplies the plan's commodity. */
function freePickup(world: BotWorld, plans: DeliveryPlan[]): PolicyDecision | null {
  const places = engineCities(world);
  const loads = cargo(world);
  for (const plan of plans) {
    const city = places[plan.slot];
    if (!city || loads[plan.slot] !== null || !suppliedAt(world, city).has(plan.commodity)) continue;
    const claim = plan.claim ? plan.contractId ?? undefined : undefined;
    const action: Action = { type: 'pickUp', slot: plan.slot, commodity: plan.commodity, ...(claim ? { claim } : {}) };
    if (valid(world, action)) return { action, plan: toRecord(plan) };
  }
  return null;
}

// --- Runs ------------------------------------------------------------------------------

/** Own-track distance to `target` from every city the engine might stop at. */
function trackDistances(world: BotWorld, target: string): Map<string, number> {
  return bfs(target, trackAdjacency(world)).dist;
}

/** The city where a plan's path first leaves the bot's own track, or null if no track is missing. */
function trackEnd(plan: DeliveryPlan): string | null {
  const missing = plan.path.routes.findIndex((route) => plan.path.toBuild.includes(route));
  return missing === -1 ? null : plan.path.cities[missing];
}

/**
 * The run that moves a plan along: deliver it, pick it up on the way, or get closer. While the
 * target is off the bot's network, closer means toward the end of the track that leads there, so
 * the engine is in place when the missing track is built. Null if none helps.
 */
export function planRun(world: BotWorld, plan: DeliveryPlan): EngineRun | null {
  const slot = plan.slot;
  if (!runnableSlots(world).includes(slot)) return null;
  const single = (run: EngineRun) => valid(world, { type: 'runTrains', runs: [run] });
  const runs = runOptions(world, slot);
  const delivers = runs.find((r) => r.events.some((e) => e.kind === 'deliver' && e.contractId === plan.contractId));
  if (delivers && single(delivers)) return delivers;

  const carrying = cargo(world)[slot] === plan.commodity;
  const target = carrying ? plan.destination : plan.pickup ?? plan.destination;
  const distance = trackDistances(world, plan.destination);
  const end = (r: EngineRun) => r.path[r.path.length - 1];
  if (!carrying) {
    // Pick up on the way, preferring runs that end nearer the destination.
    const pickups = runs
      .filter((r) => r.events.some((e) => e.kind === 'pickup' && e.commodity === plan.commodity && (!plan.claim || e.claim === plan.contractId)))
      .sort((m, n) => (distance.get(end(m)) ?? 99) - (distance.get(end(n)) ?? 99));
    const pickup = pickups.find(single);
    if (pickup) return pickup;
  }
  return moveToward(world, slot, target, trackEnd(plan));
}

/**
 * The run without cargo that gets an engine closest to `target` along own track, or to `stop` if
 * the target is off its network. Null if it can't get closer.
 */
function moveToward(world: BotWorld, slot: EngineSlot, target: string, stop: string | null = null): EngineRun | null {
  const at = engineCities(world)[slot]!;
  const toTarget = trackDistances(world, target);
  const toGoal = toTarget.has(at) || stop === null ? toTarget : trackDistances(world, stop);
  const distance = (run: EngineRun) => toGoal.get(run.path[run.path.length - 1]) ?? Infinity;
  const here = toGoal.get(at) ?? Infinity;
  const closer = runOptions(world, slot)
    .filter((run) => run.events.length === 0 && distance(run) < here)
    .sort((m, n) => distance(m) - distance(n));
  return closer.find((run) => valid(world, { type: 'runTrains', runs: [run] })) ?? null;
}

/** The best plan an idle engine (empty, with no assigned plan) is saving for: one that costs more than the bot can pay now. */
function savingFor(world: BotWorld, slot: EngineSlot, taken: Set<string | null>, bySlot: Record<EngineSlot, DeliveryPlan[]>): DeliveryPlan | undefined {
  return bySlot[slot].find((plan) => !taken.has(plan.contractId) && !plan.affordable && !covered(world, plan));
}

/** Whether an engine has nothing aboard and no assigned plan. */
function isIdle(world: BotWorld, slot: EngineSlot, assigned: DeliveryPlan[]): boolean {
  return cargo(world)[slot] === null && !assigned.some((plan) => plan.slot === slot);
}

/**
 * Runs that put idle engines (empty, with no assigned plan) where they'll be useful. An engine
 * whose plans all cost more than the bot can pay heads for the pickup of the best one. It doesn't
 * load, since a load can't be dropped if the money never comes. An engine with no contract to
 * work on heads for the city on its network that supplies the most commodities, where the next
 * contract is likeliest to start with a free pickup.
 */
export function idleRuns(world: BotWorld, assigned: DeliveryPlan[], bySlot: Record<EngineSlot, DeliveryPlan[]>): EngineRun[] {
  const taken = new Set(assigned.map((plan) => plan.contractId));
  const runs: EngineRun[] = [];
  for (const slot of runnableSlots(world)) {
    if (!isIdle(world, slot, assigned)) continue;
    const saving = savingFor(world, slot, taken, bySlot);
    let run: EngineRun | null;
    if (saving) {
      taken.add(saving.contractId);
      run = moveToward(world, slot, saving.pickup ?? saving.destination, trackEnd(saving));
    } else {
      const from = trackDistances(world, engineCities(world)[slot]!);
      const [city] = [...from.keys()].sort(
        (m, n) => suppliedAt(world, n).size - suppliedAt(world, m).size || from.get(m)! - from.get(n)! || m.localeCompare(n)
      );
      run = moveToward(world, slot, city);
    }
    if (run) runs.push(run);
  }
  return runs;
}

/** One Run Trains action from several runs: all of them if they work together, else the first that works alone. */
function combine(world: BotWorld, runs: EngineRun[]): Action | null {
  if (runs.length === 0) return null;
  const together: Action = { type: 'runTrains', runs };
  if (runs.length > 1 && valid(world, together)) return together;
  for (const run of runs) {
    const alone: Action = { type: 'runTrains', runs: [run] };
    if (valid(world, alone)) return alone;
  }
  return null;
}

/**
 * Contracts a load of `commodity` already aboard can go to: the bot's private contracts and its
 * claimed market contract. Not open market contracts, which are claimed only on pickup.
 */
function destinationsFor(world: BotWorld, commodity: string): number {
  return deliverableContracts(world).filter((c) => c.commodity === commodity).length;
}

/**
 * Whether a run by an empty engine would deliver a contract that cargo on the other engine is
 * meant for, leaving that load with nowhere to go (loads can't be dropped). Claiming and
 * delivering an open market contract takes nothing from the load.
 */
export function strandsCargo(world: BotWorld, run: EngineRun): boolean {
  const loads = cargo(world);
  if (loads[run.slot] !== null) return false;
  const owned = deliverableContracts(world);
  return run.events.some((e) => {
    if (e.kind !== 'deliver') return false;
    const commodity = owned.find((c) => c.id === e.contractId)?.commodity;
    if (!commodity) return false;
    const carried = loads.filter((load) => load === commodity).length;
    return carried > 0 && destinationsFor(world, commodity) <= carried;
  });
}

/** Cash a run's deliveries bring in (negative if debt service exceeds the payment). */
function payment(world: BotWorld, action: Action): number {
  const result = applyAction(world, action);
  return result.ok ? result.world.bot.cash - world.bot.cash : -Infinity;
}

/** Delivering pairs tried, per engine, when both engines can deliver. */
const PAIR_CANDIDATES = 4;

/**
 * Deliveries possible now. When both engines can deliver, the best-paying pair that works
 * together (two different contracts); otherwise each engine that can deliver takes its
 * best-paying delivery, and an engine that can't moves along its plan (or its `idle` run) in the
 * same action. With a
 * Roundhouse and no direct delivery, a relay that delivers.
 */
function deliverNow(world: BotWorld, assigned: DeliveryPlan[], idle: EngineRun[]): PolicyDecision | null {
  const slots = runnableSlots(world);
  const options = new Map<EngineSlot, { run: EngineRun; paid: number }[]>();
  for (const slot of slots) {
    const list: { run: EngineRun; paid: number }[] = [];
    for (const run of runOptions(world, slot)) {
      if (!run.events.some((e) => e.kind === 'deliver') || strandsCargo(world, run)) continue;
      const paid = payment(world, { type: 'runTrains', runs: [run] });
      if (paid > -Infinity) list.push({ run, paid });
    }
    if (list.length > 0) options.set(slot, list.sort((m, n) => n.paid - m.paid));
  }
  if (options.size === 2) {
    const [first, second] = [...options.values()].map((list) => list.slice(0, PAIR_CANDIDATES));
    const pairs = first
      .flatMap((x) => second.map((y) => ({ runs: [x.run, y.run], paid: x.paid + y.paid })))
      .sort((m, n) => n.paid - m.paid);
    for (const pair of pairs) {
      const action: Action = { type: 'runTrains', runs: pair.runs };
      if (valid(world, action)) return { action, plan: null };
    }
  }
  const best = new Map<EngineSlot, EngineRun>([...options].map(([slot, list]) => [slot, list[0].run]));
  if (best.size > 0) {
    const runs = slots.map((slot) => {
      if (best.has(slot)) return best.get(slot)!;
      const plan = assigned.find((x) => x.slot === slot);
      return plan ? planRun(world, plan) : idle.find((run) => run.slot === slot) ?? null;
    }).filter((run): run is EngineRun => run !== null);
    // Delivering runs first, so a fallback to a single run keeps a delivery.
    runs.sort((m, n) => Number(best.get(n.slot) === n) - Number(best.get(m.slot) === m));
    const action = combine(world, runs);
    if (action) return { action, plan: null };
  }
  let relay: { action: Action; paid: number } | null = null;
  for (const option of roundhouseOptions(world)) {
    const action: Action = { type: 'runTrains', ...option };
    const paid = payment(world, action);
    if (paid > -Infinity && (!relay || paid > relay.paid)) relay = { action, paid };
  }
  return relay ? { action: relay.action, plan: null } : null;
}

/**
 * A delivery blocked only by cash (debt service more than the payment plus cash): borrow the
 * smallest amount that lets one go through, past the usual limit if need be, since the cargo
 * is aboard and can't be dropped. Borrowing takes an action, so this needs both.
 */
function borrowToDeliver(world: BotWorld, p: Params, assigned: DeliveryPlan[], idle: EngineRun[]): PolicyDecision | null {
  if (world.turnState.actions.includes('borrow') || actionsLeft(world) < 2) return null;
  const blocked = runnableSlots(world).some((slot) =>
    runOptions(world, slot).some((run) => run.events.some((e) => e.kind === 'deliver'))
  );
  if (!blocked) return null;
  for (let amount = BORROW_STEP; amount <= LOAN_ACTION_MAX; amount += BORROW_STEP) {
    if (world.bot.debt + amount > p.maxDebt + emergencyDebt(world, p)) break;
    const borrow: Action = { type: 'borrow', amount };
    const after = applyAction(world, borrow);
    if (after.ok && deliverNow(after.world, assigned, idle)) return { action: borrow };
  }
  return null;
}

/** Run Trains for the assigned plans: every engine with a plan moves along it, and any `idle` runs join in, in one action. */
function runPlans(world: BotWorld, assigned: DeliveryPlan[], idle: EngineRun[]): PolicyDecision | null {
  const runs = assigned.map((plan) => planRun(world, plan)).filter((run): run is EngineRun => run !== null);
  // An idle engine's move isn't worth an action of its own here.
  const action = runs.length > 0 ? combine(world, [...runs, ...idle]) : null;
  return action ? { action, plan: assigned[0] ? toRecord(assigned[0]) : undefined } : null;
}

// --- Building, buying, borrowing ----------------------------------------------------

/** Most the bot sets aside for a plan's next track, unless its very next route alone costs more. */
const TRACK_RESERVE = 8000;

/**
 * Cash the bot wants to keep after a purchase: the best plan's next track in full (without it the
 * plan waits for a loan, which takes an action), or a small cushion if that's more. Only the
 * cushion shrinks with the bot's tolerance for debt.
 */
function reserve(world: BotWorld, best: DeliveryPlan | null): number {
  let track = 0;
  for (const route of best?.path.toBuild.slice(0, buildLimit(world)) ?? []) {
    const cost = trackCost(world, route);
    if (track > 0 && track + cost > TRACK_RESERVE) break;
    track += cost;
  }
  return Math.max(track, 3000 * (1 - world.bot.weights.debtTolerance));
}

/** Borrow enough for `cost`, if the bot's tolerance (plus any `extra` room) and this turn's actions allow it. */
function borrowFor(world: BotWorld, p: Params, cost: number, extra = 0, needActions = 2): PolicyDecision | null {
  if (world.turnState.actions.includes('borrow') || actionsLeft(world) < needActions) return null;
  const short = cost - world.bot.cash;
  if (short <= 0) return null;
  const amount = Math.ceil(short / BORROW_STEP) * BORROW_STEP;
  if (world.bot.debt + amount > p.maxDebt + extra || amount > LOAN_ACTION_MAX) return null;
  const action: Action = { type: 'borrow', amount };
  return valid(world, action) ? { action } : null;
}

/**
 * Debt service a loan of `amount` costs: $1,000 per $5,000, once on the first Central delivery
 * and then on every delivery after the first Western one (over the bot's horizon).
 */
function loanCost(world: BotWorld, p: Params, best: DeliveryPlan | null, amount: number): number {
  if (amount <= 0) return 0;
  const steps = Math.ceil(amount / BORROW_STEP);
  const deliveries = world.bot.westernDeliveryMade
    ? incomeEstimate(world, p, best).deliveriesPerTurn * Math.min(p.horizon, roundsLeft(world))
    : 1;
  return steps * DEBT_SERVICE_PER_STEP * deliveries;
}

/**
 * The bot's first loan, if it's still to come and debt is still cheap (not if a Western delivery is
 * next): a full one, or as much as its limit allows. A loan takes an action whatever its size, and
 * this one pays for the engines and track of the next several turns.
 */
function openingLoan(world: BotWorld, p: Params): Action | null {
  if (world.bot.debt > 0 || !p.cheapDebt || cashWorth(world) < 1) return null;
  const action: Action = { type: 'borrow', amount: Math.min(LOAN_ACTION_MAX, p.maxDebt) };
  return valid(world, action) ? action : null;
}

/** Purchases after the one a loan is for that the loan may cover too. */
const LOAN_AHEAD = 2;

/**
 * A loan takes an action whatever its size. So a bot's first is its opening loan (openingLoan), and
 * while debt is cheap (until a Western delivery is next, after which every delivery pays debt
 * service) a later one also covers the next purchases the bot would borrow for, within its usual
 * debt limit. `spend` is what the loan is for: a purchase, or the cost of a plan's track. Before the
 * end-of-game push only, which has its own loans.
 */
function loanAhead(world: BotWorld, p: Params, best: DeliveryPlan | null, borrow: Action, spend: Action | number): Action {
  if (borrow.type !== 'borrow' || !p.cheapDebt || cashWorth(world) < 1) return borrow;
  const opening = openingLoan(world, p);
  if (opening?.type === 'borrow' && opening.amount >= borrow.amount) return opening;
  const afterPurchase = (at: BotWorld, action: Action): BotWorld | null => {
    const result = applyAction({ ...at, turnState: emptyTurnState() }, action);
    return result.ok ? { ...result.world, turnState: emptyTurnState() } : null;
  };
  const lend = (at: BotWorld, amount: number): BotWorld => ({ ...at, bot: { ...at.bot, cash: at.bot.cash + amount, debt: at.bot.debt + amount } });
  let amount = borrow.amount;
  let at: BotWorld | null = lend(world, amount);
  at = typeof spend === 'number' ? { ...at, bot: { ...at.bot, cash: at.bot.cash - spend } } : afterPurchase(at, spend);
  const actionWorth = best ? best.rate / 2 : 0;
  // Track the loan already covers needn't be kept again.
  const keep = typeof spend === 'number' ? 0 : reserve(world, best);
  for (let i = 0; at && i < LOAN_AHEAD; i++) {
    const { cash, debt } = at.bot;
    const loanFor = (cost: number) => Math.ceil(Math.max(0, cost + keep - cash) / BORROW_STEP) * BORROW_STEP;
    const now: BotWorld = at;
    const [next] = purchases(at, p, best, null)
      .options.map((option) => ({ ...option, loan: loanFor(option.cost) }))
      .filter((o) => amount + o.loan <= LOAN_ACTION_MAX && debt + o.loan <= p.maxDebt)
      .map((o) => ({ ...o, score: o.value - priceOf(o.cost, cash) - loanCost(now, p, best, o.loan) }))
      .filter((o) => o.score > actionWorth)
      .sort((a, b) => b.score - a.score);
    if (!next) break;
    amount += next.loan;
    at = afterPurchase(lend(at, next.loan), next.action);
  }
  const bigger: Action = { type: 'borrow', amount };
  return valid(world, bigger) ? bigger : borrow;
}

/**
 * Purchases worth making (`forTies`: those made for ties) and what a dollar is worth. Before the
 * end-of-game push, that's `worthwhile`'s purchases at face value. During it, a purchase that adds
 * ties needn't pay back, and only has to be worth its price in dollars that are losing their
 * worth; the others only have the turns left to pay off.
 */
function purchases(
  world: BotWorld,
  p: Params,
  best: DeliveryPlan | null,
  spare: DeliveryPlan | null
): { options: Investment[]; forTies: Investment[]; worth: number } {
  const worth = cashWorth(world);
  if (worth >= 1) return { options: worthwhile(investments(world, p, best, spare), p, world.bot.cash), forTies: [], worth };
  const late = { ...p, tieDollars: Math.max(p.tieDollars, PUSH_TIE_DOLLARS), horizon: Math.min(p.horizon, Math.ceil(turnsLeft(world))) };
  const list = investments(world, late, best, spare);
  const scoring = list
    .map((i) => ({ i, ties: endTiesOf(world, i.action) }))
    .filter(({ ties }) => ties > 0)
    // Its ties are worth their full price whatever the bot's tastes.
    .map(({ i, ties }) => ({ ...i, value: Math.max(i.value, ties * late.tieDollars) }));
  const tied = new Set(scoring.map((i) => i.action));
  const others = worthwhile(list.filter((i) => !tied.has(i.action)), late, world.bot.cash);
  const funds = world.bot.cash + Math.max(0, p.maxDebt + pushDebt(world, p) - world.bot.debt);
  const forTies = [...scoring, ...tieInvestments(world, late, funds)].filter((i) => i.value > priceOf(i.cost, world.bot.cash) * worth);
  return { options: [...forTies, ...others], forTies, worth };
}

/**
 * Cash a purchase leaves for the next track of the best plan or of a loaded engine's, whichever
 * costs more, unless the game will end before that delivery.
 */
function trackKeep(world: BotWorld, best: DeliveryPlan | null, assigned: DeliveryPlan[]): number {
  const keep = (plan: DeliveryPlan | null) => (plan && plan.turns > turnsLeft(world) ? 0 : reserve(world, plan));
  return Math.max(keep(best), ...assigned.filter((plan) => carries(world, plan)).map(keep));
}

/**
 * Whether the loads aboard could still be delivered after borrowing `loan` and spending `cost`:
 * each delivery's payment and the cash left must cover its debt service.
 */
function canStillDeliver(world: BotWorld, assigned: DeliveryPlan[], loan: number, cost: number): boolean {
  const cash = world.bot.cash + loan - cost;
  const bot = { ...world.bot, debt: world.bot.debt + loan };
  return assigned
    .filter((plan) => carries(world, plan))
    .every((plan) => debtServiceForDelivery(bot, plan.destination).service <= plan.payment + cash);
}

/** Cash the assigned deliveries need for debt service on top of what they pay. A Western one makes it due on all of them. */
function serviceKeep(world: BotWorld, assigned: DeliveryPlan[]): number {
  const bot = { ...world.bot, westernDeliveryMade: world.bot.westernDeliveryMade || assigned.some((plan) => inTheWest(plan.destination)) };
  return assigned.reduce((sum, plan) => sum + Math.max(0, debtServiceForDelivery(bot, plan.destination).service - plan.payment), 0);
}

/**
 * With a spare action during the push: borrow for the best purchase that adds ties and that the bot
 * can't pay for while keeping its next track's cost (as `invest` requires), to buy it next turn
 * without giving up a run. If one loan can't cover both, it covers as much as it can.
 */
function borrowForTies(world: BotWorld, p: Params, best: DeliveryPlan | null, assigned: DeliveryPlan[]): PolicyDecision | null {
  // A loan taken on the final turn couldn't be spent.
  if (isFinalTurn(world)) return null;
  const { forTies, worth } = purchases(world, p, best, null);
  const { cash, debt } = world.bot;
  const keep = trackKeep(world, best, assigned);
  const most = cash + Math.min(LOAN_ACTION_MAX, p.maxDebt + pushDebt(world, p) - debt);
  const wanted = forTies
    .filter((i) => i.cost + keep > cash && i.cost <= most)
    .map((i) => ({ ...i, score: i.value - (i.cost + loanCost(world, p, best, Math.min(i.cost + keep, most) - cash)) * worth }))
    .filter((i) => i.score > 0)
    .sort((a, b) => b.score - a.score);
  for (const { cost } of wanted) {
    const loan = borrowFor(world, p, Math.min(cost + keep, most), pushDebt(world, p), 1);
    if (loan?.action.type === 'borrow' && canStillDeliver(world, assigned, loan.action.amount, cost)) return loan;
  }
  return null;
}

/**
 * A worthwhile purchase, or a loan for one. A purchase takes one action, so it must be worth more
 * than an action spent on the plans. Borrowing for it takes the other action too, so a purchase
 * that needs a loan must be worth more than the whole turn's runs, after the loan's debt service.
 * `enginesOnly` leaves out upgrades and railroads.
 */
function invest(
  world: BotWorld,
  p: Params,
  best: DeliveryPlan | null,
  spare: DeliveryPlan | null,
  assigned: DeliveryPlan[],
  rng: Rng,
  turnWorth: number,
  enginesOnly = false
): PolicyDecision | null {
  const { options: all, forTies, worth } = purchases(world, p, best, spare);
  const options = enginesOnly ? all.filter((i) => i.action.type === 'buyEngine') : all;
  if (options.length === 0) return null;
  const actionWorth = best ? best.rate / 2 : 0;
  const keep = trackKeep(world, best, assigned);
  const scored = options
    .map((i) => {
      const loan = Math.max(0, i.cost + keep - world.bot.cash);
      return { ...i, loan, addsTies: forTies.includes(i), score: i.value - (priceOf(i.cost, world.bot.cash) + loanCost(world, p, best, loan)) * worth };
    })
    .filter((i) => i.score > (i.loan > 0 ? turnWorth : actionWorth));
  const choice = chooseWithinBand(scored, p.band, () => rng.next());
  if (!choice) return null;
  // Try the chosen purchase first, then the rest best first: buy it, or borrow for it if allowed.
  const ordered = [choice, ...scored.filter((i) => i !== choice).sort((a, b) => b.score - a.score)];
  for (const option of ordered) {
    if (option.loan === 0 && valid(world, option.action)) return { action: option.action };
    // Only ties are worth borrowing past the usual limit for.
    const borrow = borrowFor(world, p, option.cost + keep, option.addsTies ? pushDebt(world, p) : 0);
    if (borrow?.action.type !== 'borrow') continue;
    if (!option.addsTies) return { ...borrow, action: loanAhead(world, p, best, borrow.action, option.action) };
    if (canStillDeliver(world, assigned, borrow.action.amount, option.cost)) return borrow;
  }
  return null;
}

/**
 * With a spare action: the opening loan, if the bot would buy something next turn that it can't pay
 * for while keeping its next track's cost.
 */
function borrowToOpen(world: BotWorld, p: Params, best: DeliveryPlan | null, assigned: DeliveryPlan[]): PolicyDecision | null {
  const loan = world.turnState.actions.includes('borrow') ? null : openingLoan(world, p);
  if (loan?.type !== 'borrow') return null;
  const { cash } = world.bot;
  const keep = trackKeep(world, best, assigned);
  const cost = loanCost(world, p, best, loan.amount);
  const wanted = purchases(world, p, best, null).options.some(
    (i) => i.cost + keep > cash && i.cost + keep <= cash + loan.amount && i.value - priceOf(i.cost, cash) - cost > (best ? best.rate / 2 : 0)
  );
  return wanted ? { action: loan } : null;
}

/**
 * Build the next missing routes of the plans, best plan first, in order from the network, as far
 * as the build limit and cash allow.
 */
function buildFor(world: BotWorld, plans: DeliveryPlan[]): PolicyDecision | null {
  if (world.turnState.actions.includes('buildTrack') || plans.length === 0) return null;
  const connected = new Set(networkCities(world));
  const chosen: string[] = [];
  let cost = 0;
  let owner: DeliveryPlan | null = null;
  for (const plan of plans) {
    for (const route of plan.path.toBuild) {
      if (chosen.includes(route)) continue;
      if (chosen.length >= buildLimit(world) || !canBuildRoute(world, route, connected)) break;
      const price = trackCost(world, route);
      if (cost + price > world.bot.cash) break;
      chosen.push(route);
      cost += price;
      owner ??= plan;
      routeCities(route).forEach((c) => connected.add(c));
    }
  }
  if (chosen.length === 0) return null;
  const action: Action = { type: 'buildTrack', routes: chosen };
  return valid(world, action) ? { action, plan: toRecord(owner!) } : null;
}

/**
 * `build` with what's left of its segments going to track that later contracts are likely to need
 * (trackAhead), or a build of only that if there's no `build`. Only with cash to spare: past the rest
 * of the plans' track, the debt service their payments won't cover, the usual cushion, and a purchase
 * the bot could make now. A bot with one engine saves for its second instead, and one with an idle
 * engine saves for that engine's contract. Null if there's nothing to add.
 */
function withTrackAhead(
  world: BotWorld,
  p: Params,
  best: DeliveryPlan | null,
  assigned: DeliveryPlan[],
  bySlot: Record<EngineSlot, DeliveryPlan[]>,
  build: PolicyDecision | null
): PolicyDecision | null {
  if (build && build.action.type !== 'buildTrack') return null;
  if (world.turnState.actions.includes('buildTrack') || needsEngine(world) || cashWorth(world) < 1) return null;
  const taken = new Set(assigned.map((plan) => plan.contractId));
  if (([0, 1] as EngineSlot[]).some((slot) => isIdle(world, slot, assigned) && savingFor(world, slot, taken, bySlot))) return null;
  const routes = build?.action.type === 'buildTrack' ? build.action.routes : [];
  const planned = new Set([...routes, ...assigned.flatMap((plan) => plan.path.toBuild)]);
  const { cash } = world.bot;
  const uncommitted = cash - [...planned].reduce((sum, route) => sum + trackCost(world, route), 0) - serviceKeep(world, assigned);
  const free = uncommitted - reserve(world, null);
  const actionWorth = best ? best.rate / 2 : 0;
  const next = purchases(world, p, best, null).options.find((i) => i.cost <= free && i.value - priceOf(i.cost, cash) > actionWorth);
  const citiesWith = (keys: Iterable<string>) => new Set([...networkCities(world), ...[...keys].flatMap((key) => routeCities(key))]);
  const ahead = trackAhead(world, p, best, {
    from: citiesWith(routes),
    connected: citiesWith(planned),
    room: buildLimit(world) - routes.length,
    budget: free - (next?.cost ?? 0),
    cash: uncommitted - (next?.cost ?? 0),
  });
  if (ahead.length === 0) return null;
  const action: Action = { type: 'buildTrack', routes: [...routes, ...ahead] };
  return valid(world, action) ? { ...build, action } : null;
}

/**
 * Borrow for track the bot can't afford: the best plan whose very next route costs more than its
 * cash. A loan takes an action whatever its size, so it covers all the track the plan still
 * needs, or as much of that as the bot's debt limit allows. It takes one action, so a spare one
 * at the end of a turn sets up a build and a run for the next turn. While debt is cheap it covers
 * the next purchases too (loanAhead). A bot that's `stuck` (see
 * rescuePlan) borrows past the limit for the whole plan.
 */
function borrowForTrack(world: BotWorld, p: Params, plans: DeliveryPlan[], stuck = false): PolicyDecision | null {
  for (const plan of plans) {
    const [first] = plan.path.toBuild;
    if (!first || trackCost(world, first) <= world.bot.cash || !canBuildRoute(world, first, networkCities(world))) continue;
    // What it costs to build the first 1, 2, ... routes; borrow for the most the limit allows.
    let total = 0;
    const totals = plan.path.toBuild.map((route) => (total += trackCost(world, route))).reverse();
    for (const cost of totals) {
      const loan = borrowFor(world, p, cost, stuck ? emergencyDebt(world, p) : 0, 1);
      if (loan) return { ...loan, action: stuck ? loan.action : loanAhead(world, p, plan, loan.action, cost), plan: toRecord(plan) };
    }
    // Cargo already aboard can't be dropped, so borrow past the usual limit to deliver it, but only for the next route.
    if (carries(world, plan)) {
      const loan = borrowFor(world, p, trackCost(world, first), emergencyDebt(world, p), 1);
      if (loan) return { ...loan, plan: toRecord(plan) };
    }
  }
  return null;
}

/** Whether a plan's engine already carries its cargo. */
function carries(world: BotWorld, plan: DeliveryPlan): boolean {
  return cargo(world)[plan.slot] === plan.commodity;
}

/**
 * Turns the bot can put off a loaded engine's missing track before the engine has to wait for it.
 * The first build is this turn's at the earliest and each one after it a turn later, or all of them
 * a turn later still once cash runs short, since a loan takes an action too. Each missing route has
 * to be there on the turn the engine crosses it.
 */
export function trackSlack(world: BotWorld, plan: DeliveryPlan): number {
  const reach = Math.max(1, engineReach(world, plan.slot));
  const nextRun = runnableSlots(world).includes(plan.slot) ? 1 : 2;
  let cost = 0;
  const slack = plan.path.toBuild.map((route, i) => {
    cost += trackCost(world, route);
    const built = 1 + Math.floor(i / buildLimit(world)) + (cost > world.bot.cash ? 1 : 0);
    return nextRun + Math.floor(plan.path.routes.indexOf(route) / reach) - built;
  });
  return Math.min(...slack);
}

/**
 * Track that a loaded engine would otherwise wait for, or a loan for it. It comes before
 * purchases: a purchase can wait a turn, but the engine earns nothing until it delivers and can't
 * drop its load. The rest of the build goes to the other plans. The exception is an engine for a
 * bot that has only one (`needsEngine`).
 */
function finishLoaded(world: BotWorld, p: Params, assigned: DeliveryPlan[]): PolicyDecision | null {
  const waiting = assigned.filter(
    (plan) => carries(world, plan) && plan.path.toBuild.length > 0 && plan.turns <= turnsLeft(world) && trackSlack(world, plan) <= 0
  );
  if (waiting.length === 0) return null;
  if (!buildFor(world, waiting)) return borrowForTrack(world, p, waiting);
  return buildFor(world, [...waiting, ...assigned.filter((plan) => !waiting.includes(plan))]);
}

/**
 * Whether the bot still has an empty engine token. Until it has two engines, a better or second one
 * comes even before a loaded engine's track, since every later delivery gains from having it sooner.
 */
function needsEngine(world: BotWorld): boolean {
  return engineTypes(world).includes(null);
}

/** The next action for one plan: run toward its pickup or destination, or build (or borrow for) what's missing. */
export function advance(world: BotWorld, p: Params, plan: DeliveryPlan): PolicyDecision | null {
  const run = planRun(world, plan);
  if (run) return { action: { type: 'runTrains', runs: [run] }, plan: toRecord(plan) };
  return buildFor(world, [plan]) ?? borrowForTrack(world, p, [plan]);
}

// --- The policy ------------------------------------------------------------------------

/**
 * A turn has two actions and Run Trains only once, moving one or both engines. So the bot delivers
 * whenever it can; otherwise, with both actions left, it first buys or builds (so new engines and
 * track are there for the run), then runs both engines along their plans in one action. Track that
 * would hold up a loaded engine comes before buying anything but the bot's first two engines.
 */
export const heuristicPolicy: Policy = (world, rng) => {
  const usual = params(world);
  if (world.phase === 'setup') return chooseStart(world, rng) ?? endTurn;
  if (world.turnState.offers) return chooseOffer(world, usual, rng) ?? endTurn;
  const placement = choosePlacement(world, usual);
  if (placement) return placement;

  const bySlot = plansBySlot(world, usual);
  const affordable = assignEngines(world, usual, rng, bySlot);
  // Every contract's best plan (either engine), for purchases and for judging the private contract.
  const ranked = bestPerContract([...bySlot[0], ...bySlot[1]]);
  const rescue = affordable.length === 0 && cargo(world).every((load) => load === null) ? rescuePlan(world, usual, [...bySlot[0], ...bySlot[1]]) : null;
  const assigned = rescue ? [rescue] : affordable;
  const best = assigned[0] ?? ranked[0] ?? null;
  const p = paramsFor(usual, (assigned.length > 0 ? assigned : ranked.slice(0, 1)).map((plan) => plan.destination));
  const taken = new Set(assigned.map((plan) => plan.contractId));
  const spare = ranked.find((plan) => !taken.has(plan.contractId)) ?? null;
  const record = best ? toRecord(best) : undefined;

  const pickup = freePickup(world, assigned);
  if (pickup) return pickup;
  if (actionsLeft(world) <= 0) return { ...endTurn, plan: record };

  if (isFinalTurn(world)) {
    // Each plan's track on its own too: the best plan's may not be the one that delivers this turn.
    const builds = [assigned, ...[...bySlot[0], ...bySlot[1]].map((plan) => [plan])].flatMap((plans) => buildFor(world, plans)?.action ?? []);
    const distinct = new Map(builds.map((build) => [JSON.stringify(build), build]));
    const action = finalTurnAction(world, [...distinct.values()]);
    if (action) return { action, plan: record };
  }

  const idle = idleRuns(world, assigned, bySlot);
  const delivery = deliverNow(world, assigned, idle) ?? borrowToDeliver(world, p, assigned, idle);
  if (delivery) return delivery;

  const extended = (build: PolicyDecision | null) => withTrackAhead(world, p, best, assigned, bySlot, build);
  // What this turn's run is worth: a turn of progress on every assigned plan.
  const turnWorth = assigned.reduce((sum, plan) => sum + Math.max(0, plan.rate), 0);
  const runFirst = runnableSlots(world).length > 0 && actionsLeft(world) >= 2;
  if (runFirst) {
    const track = finishLoaded(world, p, assigned);
    const engine = track && needsEngine(world) ? invest(world, p, best, spare, assigned, rng, turnWorth, true) : null;
    if (engine) return engine;
    // A loan does nothing for this turn's run, so it can follow it.
    if (track) return (track.action.type === 'borrow' ? runPlans(world, assigned, idle) : null) ?? extended(track) ?? track;
    const purchase = invest(world, p, best, spare, assigned, rng, turnWorth);
    if (purchase) return purchase;
    const build = buildFor(world, assigned);
    if (build) return extended(build) ?? build;
  }
  const run = runPlans(world, assigned, idle);
  if (run) return run;
  if (!runFirst) {
    // No run this turn: a loan-funded purchase only has to beat an action.
    const actionWorth = best ? best.rate / 2 : 0;
    const track = finishLoaded(world, p, assigned);
    const engine = track && needsEngine(world) ? invest(world, p, best, spare, assigned, rng, actionWorth, true) : null;
    if (engine) return engine;
    if (track) return extended(track) ?? track;
    const purchase = invest(world, p, best, spare, assigned, rng, actionWorth);
    if (purchase) return purchase;
  }
  const build = buildFor(world, assigned) ?? borrowForTrack(world, p, assigned, rescue !== null);
  if (build) return extended(build) ?? build;

  const opening = borrowToOpen(world, p, best, assigned);
  if (opening) return { ...opening, plan: record };

  const tieLoan = borrowForTies(world, p, best, assigned);
  if (tieLoan) return { ...tieLoan, plan: record };

  // A private contract the bot can't realistically deliver: draw new ones, unless an engine
  // already carries its commodity (there's no way to drop a load).
  const contract = openPrivateContracts(world)[0];
  const privatePlan = ranked.find((plan) => plan.contractId === contract?.id);
  const hopeless = !privatePlan || !privatePlan.affordable || privatePlan.turns > p.horizon + 2;
  const carried = contract && cargo(world).includes(contract.commodity);
  if (contract && hopeless && !carried && !world.turnState.actions.includes('redrawPrivateContract')) {
    return { action: { type: 'redrawPrivateContract', contractId: contract.id }, plan: null };
  }

  // Pay down debt when there's nothing better to do, once debt service is due on every delivery
  // (after the first Western one), if the bot dislikes debt or it pays: each $5,000 repaid saves
  // $1,000 a delivery, so it does whenever more than five deliveries remain.
  const deliveriesLeft = incomeEstimate(world, p, best).deliveriesPerTurn * roundsLeft(world);
  const servicePays = deliveriesLeft * DEBT_SERVICE_PER_STEP > BORROW_STEP;
  const wantsToRepay = world.bot.westernDeliveryMade && (world.bot.weights.debtTolerance < 0.5 || servicePays);
  if (!world.turnState.actions.includes('repay') && cashWorth(world) >= 1 && wantsToRepay) {
    const amounts = repayOptions(world.bot).filter((a) => world.bot.cash - a >= Math.max(8000, reserve(world, best)));
    if (amounts.length > 0) return { action: { type: 'repay', amount: Math.max(...amounts) } };
  }

  const ahead = extended(null);
  if (ahead) return { ...ahead, plan: record };

  // A spare action, and no engine has moved: put the idle ones in place for their next contracts.
  const position = combine(world, idle);
  if (position) return { action: position, plan: record };

  // A spare action: go first next round, which is worth most to a bot that plays late in the
  // order (it gets two turns in a row) and also keeps rivals from taking it.
  const goFirst: Action = { type: 'goFirstNextRound' };
  if (world.playOrder[0] !== world.playerID && valid(world, goFirst)) {
    return { action: goFirst, plan: record };
  }

  return { ...endTurn, plan: record };
};

/** The best plan for each contract, best first. */
function bestPerContract(plans: DeliveryPlan[]): DeliveryPlan[] {
  const byContract = new Map<string | null, DeliveryPlan>();
  for (const plan of plans) {
    const seen = byContract.get(plan.contractId);
    if (!seen || plan.rate > seen.rate) byContract.set(plan.contractId, plan);
  }
  return [...byContract.values()].sort((a, b) => b.rate - a.rate);
}
