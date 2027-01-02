import { describe, expect, test } from 'vitest';
import type { Action } from '../engine/actions';
import { makeWorld, type WorldSpec } from '../engine/world.testHelper';
import { createRng } from '../rng';
import { createBotRecord } from '../state/botStates';
import { IDLE_CASH, SPARE_CASH, TYPICAL_DELIVERIES_PER_ROUND, TYPICAL_GAME_ROUNDS, expectedPace, incomeEstimate, investments, priceOf, roundsLeft, worthwhile } from './invest';
import { chooseWithinBand, params, paramsFromWeights } from './params';
import { cheapestPath, estimateTurns, planDelivery, planForContract, plansBySlot, rankPlans } from './plans';
import { buildableRoutes, networkCities, routeCities } from '../engine/network';
import { expectedMissing, likelyOffers, openMap, trackAhead } from './ahead';
import { deliveryPayment, serviceOn } from '../engine/finance';
import { routes } from '../../data';
import { engineTypes } from '../engine/world';
import { EMERGENCY_DEBT, advance, assignEngines, heuristicPolicy, emergencyDebt, idleRuns, planRun, strandsCargo, setAsideService, trackSlack } from './policy';
import { runOptions, suppliedAt } from '../engine/movement';
import { applyAction } from '../engine/actions';
import type { EngineTypePair } from '../../rules/playerBoard';
import type { UpgradeId } from '../../board/playerBoardData';
import { affinity, type StrategyId } from './strategies';
import { defaultWeights } from './weights';
import { LOAN_ACTION_MAX, MONOPOLY_TIES, REGIONAL_OFFICE_END_TIES } from '../engine/rulesData';

const decide = (world: ReturnType<typeof makeWorld>, seed = 1) => heuristicPolicy(world, createRng(seed));
const lowVariability = (strategy: StrategyId = 'builder') => ({ ...defaultWeights(strategy), variability: 0 });

describe('params', () => {
  test('more debt tolerance, more debt; more variability, a wider band', () => {
    const base = defaultWeights('builder');
    expect(paramsFromWeights({ ...base, debtTolerance: 1 }).maxDebt).toBeGreaterThan(paramsFromWeights({ ...base, debtTolerance: 0 }).maxDebt);
    expect(paramsFromWeights({ ...base, debtTolerance: 0 }).maxDebt).toBe(10000);
    expect(paramsFromWeights({ ...base, variability: 1 }).band).toBeGreaterThan(paramsFromWeights({ ...base, variability: 0 }).band);
  });

  test('any bot may owe one full loan until debt service comes every round', () => {
    const at = (round: number, debtTolerance = 0) =>
      params(makeWorld({ round, bot: { weights: { ...defaultWeights('builder'), debtTolerance } } })).maxDebt;
    expect(at(8)).toBe(LOAN_ACTION_MAX);
    expect(at(9)).toBe(10000);
    expect(at(8, 1)).toBe(40000);
  });

  test('reach favors western destinations', () => {
    const far = paramsFromWeights({ ...defaultWeights('speculator'), reach: 1 });
    const near = paramsFromWeights({ ...defaultWeights('builder'), reach: 0 });
    expect(far.regionFactor('Denver')).toBeGreaterThan(far.regionFactor('Boston'));
    expect(near.regionFactor('Boston')).toBeGreaterThan(near.regionFactor('Denver'));
  });

  test('the endgame shortens the horizon and raises the value of ties', () => {
    const w = defaultWeights('consolidator');
    expect(paramsFromWeights(w, true).horizon).toBeLessThanOrEqual(4);
    expect(paramsFromWeights(w, true).tieDollars).toBeGreaterThan(paramsFromWeights(w).tieDollars);
  });

  test('chooseWithinBand picks only near the best, reproducibly', () => {
    const options = [{ id: 'a', score: 100 }, { id: 'b', score: 95 }, { id: 'c', score: 50 }];
    const picks = new Set(Array.from({ length: 50 }, (_, i) => chooseWithinBand(options, 0.1, createRng(i).next)!.id));
    expect([...picks].sort()).toEqual(['a', 'b']);
    expect(chooseWithinBand(options, 0, () => 0.99)!.id).toBe('a');
  });
});

describe('plans', () => {
  test('own track is free, other routes cost their build price, independent routes are off limits', () => {
    const world = makeWorld({ independentRailroads: { Erie: { name: 'Erie', routes: [{ key: 'Boston-Syracuse', addedInRound: 0 }] } } });
    const path = cheapestPath(world, ['Portland ME'], ['Philadelphia'])!;
    expect(path).toMatchObject({ cities: ['Portland ME', 'Boston', 'New York', 'Philadelphia'], toBuild: [], buildCost: 0 });
    const toSyracuse = cheapestPath(world, ['Boston'], ['Syracuse'])!;
    expect(toSyracuse.routes).not.toContain('Boston-Syracuse');
    expect(toSyracuse.toBuild.length).toBeGreaterThan(0);
  });

  test('a route with three tracks is off limits; one with two still has room', () => {
    const players = { '0': { activeCities: ['Boston'] }, '1': {}, '2': {}, '3': {} };
    const withOwners = (owners: string[]) =>
      makeWorld({ players, board: { track: { 'Boston-Portland ME': ['0'], 'Boston-Syracuse': owners } } });
    const room = withOwners(['1', '2']);
    expect(buildableRoutes(room)).toContain('Boston-Syracuse');
    expect(cheapestPath(room, ['Boston'], ['Syracuse'])).toMatchObject({ toBuild: ['Boston-Syracuse'], buildCost: 5000 });
    const full = withOwners(['1', '2', '3']);
    expect(buildableRoutes(full)).not.toContain('Boston-Syracuse');
    expect(cheapestPath(full, ['Boston'], ['Syracuse'])!.toBuild).not.toContain('Boston-Syracuse');
  });

  test('a plan picks a supplier and counts the track it needs', () => {
    const world = makeWorld({ contracts: [{ id: 'k1', commodity: 'coal', destinationKey: 'Boston' }] });
    const plan = rankPlans(world, params(world))[0];
    expect(plan).toMatchObject({ contractId: 'k1', commodity: 'coal', destination: 'Boston', affordable: true });
    expect(['Pittsburgh', 'Cincinnati', 'Chicago', 'Atlanta']).toContain(plan.pickup);
    expect(plan.path.toBuild.length).toBeGreaterThan(0);
  });

  describe('estimated turns', () => {
    const rich = makeWorld({ bot: { cash: 100000 } });
    const broke = makeWorld({ bot: { cash: 0 } });
    const track = ['Boston-Syracuse', 'Cleveland-Syracuse', 'Chicago-Cleveland', 'Chicago-Milwaukee'];
    const leg = (hops: number, toBuild: string[] = []) => ({ hops, toBuild });

    test('each run takes a turn of its own (Run Trains is once a turn)', () => {
      expect(estimateTurns(rich, leg(3), leg(3), 1)).toBe(6);
      expect(estimateTurns(rich, leg(3), leg(3), 3)).toBe(2);
      expect(estimateTurns(rich, null, leg(3), 3)).toBe(1);
      // A pickup where the engine already stands is free.
      expect(estimateTurns(rich, leg(0), leg(3), 3)).toBe(1);
    });

    test('track on the way to the pickup takes turns of its own; track after it shares them with the runs', () => {
      expect(estimateTurns(rich, leg(2, track.slice(0, 1)), leg(2), 3)).toBe(3);
      expect(estimateTurns(rich, leg(2), leg(2, track.slice(0, 1)), 3)).toBe(2);
      // Two builds take two turns, even for one run.
      expect(estimateTurns(rich, null, leg(4, track), 4)).toBe(2);
      expect(estimateTurns(rich, leg(2), leg(4, track), 4)).toBe(3);
      // One build covers a segment on each leg, and one on both legs is built once.
      expect(estimateTurns(rich, leg(1, track.slice(0, 1)), leg(1, track.slice(1, 2)), 3)).toBe(3);
      expect(estimateTurns(rich, leg(1, track.slice(0, 1)), leg(1, track.slice(0, 1)), 3)).toBe(3);
    });

    test('a loan for the track takes an action too', () => {
      expect(estimateTurns(broke, null, leg(2, track.slice(0, 1)), 3)).toBe(2);
      expect(estimateTurns(broke, leg(2, track.slice(0, 1)), leg(2), 3)).toBe(4);
      // With no track to build there's nothing to borrow for.
      expect(estimateTurns(broke, leg(2), leg(2), 3)).toBe(2);
    });
  });

  test('track beyond cash and borrowing room makes a plan unaffordable and slower', () => {
    const rich = makeWorld({ bot: { cash: 100000 } });
    const poor = makeWorld({ bot: { cash: 0, debt: 60000 } });
    const target = { contractId: 'x', commodity: 'grain', destination: 'Boston' };
    const a = planDelivery(rich, params(rich), target)!;
    const b = planDelivery(poor, params(poor), target)!;
    expect(a.affordable).toBe(true);
    expect(b.affordable).toBe(false);
    expect(b.turns).toBeGreaterThan(a.turns);
  });

  test('a starting contract plans with the payout it will actually earn', () => {
    // Wood to Toronto: $3,000 normally, $6,000 as a starting contract from Quebec City (3 segments)
    const starting = {
      id: 's1', commodity: 'wood', destinationKey: 'Toronto',
      subtype: 'starting' as const, startingCities: ['Montreal', 'Quebec City'] as [string, string],
    };
    const world = makeWorld({ contracts: [starting] });
    const contract = world.contracts.find((c) => c.id === 's1')!;
    const plan = planForContract(world, params(world), contract)!;
    const engine = engineTypes(world)[plan.slot];
    expect(plan.payment).toBe(deliveryPayment(contract, engine, false));
    expect(plan.payment).toBeGreaterThanOrEqual(6000);
  });
});

describe('heuristic policy', () => {
  test('setup: chooses an available starting pair', () => {
    const world = makeWorld({ phase: 'setup', players: { '0': { activeCities: [] }, '1': { activeCities: ['Norfolk', 'Raleigh'] } } });
    const { action } = decide(world);
    expect(action.type).toBe('chooseStartingCities');
    expect((action as Extract<Action, { type: 'chooseStartingCities' }>).pair).not.toEqual(['Norfolk', 'Raleigh']);
  });

  test('chooses the offer it can deliver soonest over one far away', () => {
    const world = makeWorld({
      bot: { weights: lowVariability() },
      board: { engineTypes: { '0': ['american', null] } },
      turnState: {
        awaitingOffers: true,
        offers: [
          { commodity: 'fruit', destinationKey: 'Portland ME' },
          { commodity: 'machinery', destinationKey: 'Philadelphia' },
        ],
      },
    });
    expect(decide(world).action).toEqual({ type: 'choosePrivateContract', offer: { commodity: 'machinery', destinationKey: 'Philadelphia' } });
  });

  test('places its starting engine', () => {
    const world = makeWorld({ board: { engines: { '0': [null, null] } }, contracts: [{ commodity: 'machinery', destinationKey: 'Philadelphia' }] });
    expect(decide(world).action.type).toBe('placeEngine');
  });

  test('the starting engine goes where its contract’s commodity is, not where a plan to build to another supplier starts', () => {
    // From a playtest game: the bot started in Savannah to build to Atlanta’s cotton, though Charleston has it.
    const place = (activeCities: [string, string], commodity: string, destinationKey: string) => {
      const world = makeWorld({
        players: { '0': { activeCities } },
        board: { track: { [[...activeCities].sort().join('-')]: ['0'] }, engines: { '0': [null, null] } },
        contracts: [{ commodity, destinationKey, subtype: 'starting', startingCities: activeCities }],
      });
      return { world, action: decide(world).action };
    };
    const { world, action } = place(['Charleston', 'Savannah'], 'cotton', 'Cincinnati');
    // The planner sees now that a build on the way to the pickup would take a turn of its own.
    expect(planForContract(world, params(world), world.contracts[0])!).toMatchObject({ start: 'Charleston', pickup: 'Charleston' });
    expect(action).toMatchObject({ type: 'placeEngine', city: 'Charleston' });
    // It still prefers building from Montreal to Ottawa’s wood here, though Quebec City has it.
    const wood = place(['Montreal', 'Quebec City'], 'wood', 'Toronto');
    expect(planForContract(wood.world, params(wood.world), wood.world.contracts[0])!).toMatchObject({ start: 'Montreal', pickup: 'Ottawa' });
    expect(wood.action).toMatchObject({ type: 'placeEngine', city: 'Quebec City' });
    const placed = applyAction(world, action);
    expect(placed.ok && decide(placed.world).action).toMatchObject({ type: 'pickUp', commodity: 'cotton' });
    // Both cities supply imports: the one nearer the destination.
    expect(place(['New York', 'Philadelphia'], 'imports', 'Raleigh').action).toMatchObject({ type: 'placeEngine', city: 'Philadelphia' });
  });

  test('picks up for free when sitting at a supplier of its planned commodity', () => {
    const world = makeWorld({ contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' }] });
    const decision = decide(world);
    expect(decision.action).toEqual({ type: 'pickUp', slot: 0, commodity: 'machinery' });
    expect(decision.plan).toMatchObject({ contractId: 'k1', commodity: 'machinery' });
  });

  test('delivers whenever it can', () => {
    const world = makeWorld({
      board: { engineTypes: { '0': ['american', null] }, cargo: { '0': ['machinery', null] } },
      contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' }],
    });
    const { action } = decide(world);
    expect(action.type).toBe('runTrains');
    expect((action as Extract<Action, { type: 'runTrains' }>).runs[0].events).toContainEqual({ at: 2, kind: 'deliver', contractId: 'k1' });
  });

  test('takes Run Trains once a turn, even when its other engine could deliver', () => {
    // The dark engine carries machinery one route from Philadelphia, where it's wanted.
    const world = (turnState = {}) =>
      makeWorld({
        board: { engineTypes: { '0': ['american', 'american'] }, engines: { '0': ['Portland ME', 'New York'] }, cargo: { '0': [null, 'machinery'] } },
        contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' }],
        turnState,
      });
    expect(decide(world()).action.type).toBe('runTrains');
    // The light engine already ran with this turn's Run Trains, so the delivery waits.
    expect(decide(world({ actions: ['runTrains'], enginesRun: [0] })).action.type).not.toBe('runTrains');
  });

  test('runs both engines in one Run Trains: one delivers, the other moves along its own plan', () => {
    const world = makeWorld({
      board: { engineTypes: { '0': ['american', 'american'] }, engines: { '0': ['Portland ME', 'Boston'] }, cargo: { '0': ['machinery', 'imports'] } },
      contracts: [
        { id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' },
        { id: 'k2', commodity: 'imports', destinationKey: 'Portland ME', type: 'market' },
      ],
    });
    const { action } = decide(world);
    expect(action.type).toBe('runTrains');
    const runs = (action as Extract<Action, { type: 'runTrains' }>).runs;
    expect(runs.map((r) => r.slot).sort()).toEqual([0, 1]);
    expect(runs.find((r) => r.slot === 1)!.events).toContainEqual({ at: 1, kind: 'deliver', contractId: 'k2' });
  });

  test('gives each engine a different contract', () => {
    const world = makeWorld({
      board: { engineTypes: { '0': ['american', 'american'] }, engines: { '0': ['Boston', 'New York'] } },
      contracts: [
        { id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' },
        { id: 'k2', commodity: 'imports', destinationKey: 'Portland ME', type: 'market' },
      ],
    });
    const plans = assignEngines(world, params(world), createRng(1));
    expect(plans).toHaveLength(2);
    expect(new Set(plans.map((x) => x.slot)).size).toBe(2);
    expect(new Set(plans.map((x) => x.contractId))).toEqual(new Set(['k1', 'k2']));
  });

  test('an empty engine never takes the contract that the other engine’s cargo is for', () => {
    // The light engine carries machinery for k1; the dark one sits in Boston, which supplies
    // machinery two routes from Philadelphia. Delivering k1 with it would strand the load.
    const world = makeWorld({
      board: { engineTypes: { '0': ['john-bull', 'american'] }, engines: { '0': ['Portland ME', 'Boston'] }, cargo: { '0': ['machinery', null] } },
      contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' }],
    });
    const shortcut = runOptions(world, 1).find((r) => r.events.some((e) => e.kind === 'deliver' && e.contractId === 'k1'))!;
    expect(shortcut).toBeDefined();
    expect(strandsCargo(world, shortcut)).toBe(true);
    for (const plan of assignEngines(world, params(world), createRng(1))) expect(plan.slot).toBe(0);
    const { action } = decide(world);
    expect(action).not.toEqual({ type: 'pickUp', slot: 1, commodity: 'machinery' });
    if (action.type === 'runTrains') {
      expect(action.runs.some((r) => r.slot === 1 && r.events.some((e) => e.kind === 'deliver'))).toBe(false);
    }
  });

  test('a loaded engine never plans an open market contract, which is claimed only on pickup', () => {
    const world = makeWorld({
      board: { engineTypes: { '0': ['mogul', 'american'] }, engines: { '0': ['Boston', 'New York'] }, cargo: { '0': ['machinery', null] } },
      contracts: [
        { id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' },
        { id: 'm1', commodity: 'machinery', destinationKey: 'Portland ME', type: 'market', playerID: null },
      ],
    });
    const plans = assignEngines(world, params(world), createRng(1));
    const carrier = plans.find((x) => x.slot === 0)!;
    expect(carrier.contractId).toBe('k1');
    // The empty engine may still claim the market contract with its own pickup.
    expect(plans.find((x) => x.slot === 1)?.contractId).toBe('m1');
  });

  test('an open market contract doesn’t count as a destination for cargo already aboard', () => {
    // The carrier's machinery can only go to k1; the market contract would need a pickup to claim.
    const world = makeWorld({
      board: { engineTypes: { '0': ['john-bull', 'mogul'] }, engines: { '0': ['Portland ME', 'Boston'] }, cargo: { '0': ['machinery', null] } },
      contracts: [
        { id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' },
        { id: 'm1', commodity: 'machinery', destinationKey: 'Portland ME', type: 'market', playerID: null },
      ],
    });
    const runs = runOptions(world, 1).filter((r) => r.events.some((e) => e.kind === 'deliver'));
    const toPrivate = runs.find((r) => r.events.some((e) => e.kind === 'deliver' && e.contractId === 'k1'))!;
    const toMarket = runs.find((r) => r.events.some((e) => e.kind === 'deliver' && e.contractId === 'm1'))!;
    expect(strandsCargo(world, toPrivate)).toBe(true);
    expect(strandsCargo(world, toMarket)).toBe(false);
  });

  test('when both engines can deliver, they deliver two different contracts in one Run Trains', () => {
    // Both carry machinery; the better-paying contract is reachable by both, the other by one.
    const world = makeWorld({
      board: { engineTypes: { '0': ['american', 'american'] }, engines: { '0': ['New York', 'Boston'] }, cargo: { '0': ['machinery', 'machinery'] } },
      contracts: [
        { id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' },
        { id: 'k2', commodity: 'machinery', destinationKey: 'Portland ME', type: 'market' },
      ],
    });
    const { action } = decide(world);
    expect(action.type).toBe('runTrains');
    const delivered = (action as Extract<Action, { type: 'runTrains' }>).runs.flatMap((r) =>
      r.events.filter((e) => e.kind === 'deliver').map((e) => (e as { contractId: string }).contractId)
    );
    expect(delivered.sort()).toEqual(['k1', 'k2']);
  });

  test('sets aside the debt service of a round that charges it', () => {
    const at = (round: number, cash = 10000) => setAsideService(makeWorld({ round, bot: { cash, debt: 30000 } })).bot;
    expect([4, 5, 6, 8, 9, 10].map((round) => at(round).cash)).toEqual([10000, 7000, 10000, 10000, 7000, 7000]);
    expect(at(9, 1000)).toMatchObject({ cash: -2000, debt: 30000 });
  });

  test('borrows with its last action for debt service it can’t pay, past its usual debt limit', () => {
    const act = (round: number, cash: number) =>
      decide(
        makeWorld({ round, turnState: { actions: ['runTrains'], enginesRun: [0] }, bot: { cash, debt: 60000, weights: { ...lowVariability(), debtTolerance: 0 } } })
      ).action;
    // $6,000 is due; the loan itself adds $1,000.
    expect(act(9, 0)).toEqual({ type: 'borrow', amount: 10000 });
    expect(act(5, 2000)).toEqual({ type: 'borrow', amount: 5000 });
    expect(act(9, 6000).type).not.toBe('borrow');
    expect(act(8, 0).type).not.toBe('borrow');
  });

  test('builds the track its plan lacks, in order from its network', () => {
    const world = makeWorld({ contracts: [{ id: 'k1', commodity: 'coal', destinationKey: 'Syracuse' }], board: { cargo: { '0': ['coal', null] } } });
    const p = params(world);
    const plan = rankPlans(world, p)[0];
    const step = advance(world, p, plan)!;
    expect(step.action.type).toBe('buildTrack');
    expect((step.action as Extract<Action, { type: 'buildTrack' }>).routes[0]).toBe(plan.path.toBuild[0]);
  });

  test('borrows past its limit only to deliver cargo already aboard', () => {
    const base = {
      contracts: [{ id: 'k1', commodity: 'coal', destinationKey: 'Syracuse' }],
      bot: { cash: 0, weights: { ...defaultWeights('builder'), debtTolerance: 0 } },
    };
    const aboard = makeWorld({ ...base, board: { cargo: { '0': ['coal', null] } }, bot: { ...base.bot, debt: 10000 } });
    const p = params(aboard);
    const step = advance(aboard, p, rankPlans(aboard, p)[0])!;
    expect(step.action.type).toBe('borrow');
    expect(aboard.bot.debt + (step.action as Extract<Action, { type: 'borrow' }>).amount).toBeLessThanOrEqual(p.maxDebt + EMERGENCY_DEBT);
  });

  test('redraws a hopeless private contract, but never one whose commodity is aboard', () => {
    const contracts = [{ id: 'k1', commodity: 'fruit', destinationKey: 'Portland ME' }];
    const broke = { cash: 0, debt: 60000, weights: lowVariability() };
    expect(decide(makeWorld({ contracts, bot: broke })).action).toEqual({ type: 'redrawPrivateContract', contractId: 'k1' });
    const aboard = makeWorld({ contracts, bot: broke, board: { cargo: { '0': ['fruit', null] } } });
    expect(decide(aboard).action.type).not.toBe('redrawPrivateContract');
  });

  test('ends the turn with no actions left', () => {
    const world = makeWorld({ turnState: { actions: ['borrow', 'buildTrack'] }, board: { engines: { '0': ['Portland ME', null] } } });
    expect(decide(world).action).toEqual({ type: 'endTurn' });
  });

  test('every decision is legal and reproducible', () => {
    const world = makeWorld({ contracts: [{ commodity: 'coal', destinationKey: 'Boston' }, { type: 'market', playerID: null, commodity: 'imports', destinationKey: 'Boston' }] });
    for (let seed = 0; seed < 20; seed++) {
      const a = decide(world, seed);
      expect(decide(world, seed)).toEqual(a);
    }
  });
});

/**
 * Turns that stalled in a playtest game: the bot's network ends in Milwaukee,
 * and its claimed textiles go to Duluth, one $5,000 parallel route past it.
 */
describe('avoiding stalls', () => {
  const NETWORK = [
    'Atlanta-Raleigh',
    'Atlanta-Cincinnati',
    'Atlanta-Tallahassee',
    'New Orleans-Tallahassee',
    'Cincinnati-Pittsburgh',
    'Cleveland-Pittsburgh',
    'Chicago-Cleveland',
    'Chicago-Milwaukee',
  ];
  const stalled = ({ cash, engines = ['Atlanta', 'Atlanta'], types = ['pacific', 'prairie'], load = ['textiles', null], turnState = {} }: {
    cash: number;
    types?: EngineTypePair;
    engines?: [string, string | null];
    load?: [string | null, string | null];
    turnState?: WorldSpec['turnState'];
  }) =>
    makeWorld({
      board: {
        track: { ...Object.fromEntries(NETWORK.map((key) => [key, ['0']])), 'Duluth-Milwaukee': ['1'] },
        engineTypes: { '0': types, '1': ['john-bull', null] },
        engines: { '0': engines, '1': ['Boston', null] },
        cargo: { '0': load },
        upgrades: { '0': ['upgraded-stations'] },
      },
      contracts: [
        { id: 'textiles', commodity: 'textiles', destinationKey: 'Duluth', type: 'market' },
        { id: 'fish', commodity: 'fish', destinationKey: 'Minneapolis' },
        // Past deliveries, which set how much the bot expects to earn from a better engine.
        ...['d1', 'd2', 'd3'].map((id) => ({ id, commodity: 'fruit', destinationKey: 'Pittsburgh', fulfilled: true })),
      ],
      bot: { cash, debt: 25000, weights: { ...lowVariability('express'), debtTolerance: 0.636 } },
      turnState,
    });

  /** The bot's actions for the rest of its turn. */
  function playTurn(start: ReturnType<typeof makeWorld>) {
    let world = start;
    const actions: Action[] = [];
    for (let i = 0; i < 10; i++) {
      const { action } = decide(world);
      actions.push(action);
      if (action.type === 'endTurn') break;
      const result = applyAction(world, action);
      if (!result.ok) throw new Error(result.error);
      world = result.world;
    }
    return { actions, world };
  }

  test('a loaded engine moves to the end of its track while its destination is off the network', () => {
    const world = stalled({ cash: 2000 });
    const plan = planForContract(world, params(world), world.contracts[0], 0)!;
    expect(plan.path.toBuild).toEqual(['Duluth-Milwaukee']);
    const run = planRun(world, plan)!;
    expect(run.path[run.path.length - 1]).toBe('Milwaukee');
    expect(run.events).toEqual([]);
    // Already there: nothing to do until the track is built.
    const waiting = stalled({ cash: 2000, engines: ['Milwaukee', 'Atlanta'] });
    expect(planRun(waiting, planForContract(waiting, params(waiting), waiting.contracts[0], 0)!)).toBeNull();
  });

  test('borrows for the next track with a spare action, so it can build and deliver next turn', () => {
    const { actions, world } = playTurn(stalled({ cash: 2000 }));
    expect(actions.map((a) => a.type)).toEqual(['runTrains', 'borrow', 'endTurn']);
    expect(world.bot.cash).toBeGreaterThanOrEqual(5000);
    const next = playTurn({ ...world, turnState: { ...world.turnState, actions: [], enginesRun: [] } });
    expect(next.actions.slice(0, 2).map((a) => a.type)).toEqual(['buildTrack', 'runTrains']);
    expect(next.world.contracts.find((c) => c.id === 'textiles')!.fulfilled).toBe(true);
  });

  test('one loan covers all the track a plan still needs, within the debt limit', () => {
    const world = makeWorld({
      contracts: [{ id: 'k1', commodity: 'imports', destinationKey: 'Chicago' }],
      board: { cargo: { '0': ['imports', null] } },
      // Once debt service comes every round, the loan covers the track (and what it adds to this round's) and no more.
      round: 9,
      bot: { cash: 0, debt: 0, weights: { ...lowVariability(), debtTolerance: 1 } },
    });
    const p = params(world);
    const plan = rankPlans(world, p)[0];
    expect(plan.path.toBuild.length).toBeGreaterThan(2);
    const at = { ...world, board: { ...world.board, engines: { ...world.board.engines, '0': [plan.path.cities[plan.path.routes.indexOf(plan.path.toBuild[0])], null] as [string, null] } } };
    const { action } = advance(at, p, rankPlans(at, p)[0])!;
    const cost = rankPlans(at, p)[0].path.buildCost;
    const track = [5000, 10000, 15000, 20000, 25000].find((amount) => amount - serviceOn(amount) >= cost)!;
    expect(action).toEqual({ type: 'borrow', amount: track });

    // Before then debt is cheap, so one loan covers the next purchases too, within the same limits.
    const early = { ...at, round: 8 };
    const cheap = params(early);
    const loan = (w: typeof early, maxDebt = cheap.maxDebt) => {
      const chosen = advance(w, { ...cheap, maxDebt }, rankPlans(w, cheap)[0])!.action;
      return chosen.type === 'borrow' ? chosen.amount : 0;
    };
    expect(loan(early)).toBeGreaterThan(track);
    expect(loan(early)).toBeLessThanOrEqual(LOAN_ACTION_MAX);
    expect(loan(early, track)).toBe(track);
  });

  test('a loan that also covers a purchase leaves the cash for it after the debt service it adds', () => {
    const base = makeWorld({
      round: 5,
      contracts: [{ id: 'k1', commodity: 'imports', destinationKey: 'Chicago' }],
      board: { engineTypes: { '0': ['american', null] }, cargo: { '0': ['imports', null] } },
      bot: { cash: 2000, debt: 5000, weights: { ...lowVariability(), debtTolerance: 1 } },
    });
    const { path } = rankPlans(base, params(base))[0];
    const engines: [string, null] = [path.cities[path.routes.indexOf(path.toBuild[0])], null];
    const world = { ...base, board: { ...base.board, engines: { '0': engines } } };
    const p = params(world);
    const plan = rankPlans(world, p)[0];
    expect(plan.path.buildCost).toBe(10000);
    const loan = (maxDebt: number) => advance(world, { ...p, maxDebt }, plan)!.action;
    // $10,000 pays for the track and leaves $2,000. $5,000 more would seem to cover a $7,000 purchase,
    // but it adds $1,000 to this round's debt service.
    expect(serviceOn(20000) - serviceOn(5000)).toBe(1000);
    expect(loan(p.maxDebt)).toEqual({ type: 'borrow', amount: 20000 });
    // Without room for enough, it borrows only for the track.
    expect(loan(20000)).toEqual({ type: 'borrow', amount: 10000 });
  });

  test('keeps enough cash for its next track rather than spending it on an engine', () => {
    // The loaded engine needs the $5,000 route; trading an engine up to a Mogul would leave $3,000.
    const world = stalled({ cash: 8000, types: ['american', 'mogul'], engines: ['Pittsburgh', 'Milwaukee'], turnState: { actions: ['runTrains'], enginesRun: [0, 1] } });
    expect(decide(world).action).toEqual({ type: 'buildTrack', routes: ['Duluth-Milwaukee'] });
  });

  test('missing track can wait only until the engine gets to it', () => {
    // The gap is the sixth segment from Atlanta.
    const slack = (spec: Parameters<typeof stalled>[0]) => {
      const world = stalled(spec);
      return trackSlack(world, planForContract(world, params(world), world.contracts[0], 0)!);
    };
    expect(slack({ cash: 5000 })).toBe(0);
    // An American gets there on its third run.
    expect(slack({ cash: 5000, types: ['american', 'prairie'] })).toBe(2);
    // An engine already at the gap can run on the track this turn, so it's needed now.
    expect(slack({ cash: 5000, engines: ['Milwaukee', 'Atlanta'] })).toBe(0);
    // A loan takes an action, so it has to come a turn sooner.
    expect(slack({ cash: 2000, types: ['american', 'prairie'] })).toBe(1);
    // Once the engines have run this turn, the track can wait for the next one, but a loan can't.
    const ran = { actions: ['runTrains' as const], enginesRun: [0 as const] };
    expect(slack({ cash: 5000, turnState: ran })).toBe(1);
    expect(slack({ cash: 2000, turnState: ran })).toBe(0);
  });

  test('builds the track a loaded engine is waiting for before buying anything', () => {
    // Enough cash for the $5,000 route and a better engine.
    const types: EngineTypePair = ['american', 'mogul'];
    const waiting = playTurn(stalled({ cash: 30000, types, engines: ['Milwaukee', 'Atlanta'] }));
    const [first] = waiting.actions;
    // Its route, then the first one the other engine's plan lacks.
    expect(first.type === 'buildTrack' && first.routes[0]).toBe('Duluth-Milwaukee');
    expect(waiting.world.contracts.find((c) => c.id === 'textiles')!.fulfilled).toBe(true);
    // Three runs away from the gap, the track can wait and the engine can't.
    expect(decide(stalled({ cash: 30000, types })).action.type).toBe('buyEngine');
  });

  test('a bot with one engine buys its second before that track, but not an upgrade or a railroad', () => {
    const alone = { cash: 30000, types: ['american', null] as EngineTypePair, engines: ['Milwaukee', null] as [string, null] };
    expect(decide(stalled(alone)).action.type).toBe('buyEngine');
    // Its engine purchase for the turn is made, so the track is next.
    const { action } = decide(stalled({ ...alone, turnState: { actions: ['buyEngine'] } }));
    expect(action).toMatchObject({ type: 'buildTrack', routes: ['Duluth-Milwaukee'] });
  });

  test('borrows for the track a loaded engine is waiting for before buying anything', () => {
    // The spare action after the run: not enough cash for the route.
    const turnState = { actions: ['runTrains' as const], enginesRun: [0 as const, 1 as const] };
    const { actions } = playTurn(stalled({ cash: 4000, engines: ['Milwaukee', 'Atlanta'], turnState }));
    expect(actions.map((a) => a.type)).toEqual(['borrow', 'endTurn']);
  });
});

describe('the opening loan and track ahead', () => {
  const NETWORK = ['Atlanta-Raleigh', 'Atlanta-Cincinnati', 'Cincinnati-Pittsburgh', 'Cleveland-Pittsburgh', 'Chicago-Cleveland', 'Chicago-Milwaukee'];
  const UPGRADES: UpgradeId[] = ['service-yard', 'upgraded-stations', 'roundhouse', 'employment-office', 'timetable', 'commodities-exchange'];
  const coal = { id: 'k1', commodity: 'coal', destinationKey: 'Milwaukee' };
  // Past deliveries, which set how much the bot expects to earn.
  const past = (count: number) => Array.from({ length: count }, (_, i) => ({ id: `d${i}`, commodity: 'fruit', destinationKey: 'Pittsburgh', fulfilled: true }));
  /** Two engines, and coal aboard for Milwaukee, all on the bot's own track. */
  const opening = (bot: WorldSpec['bot'], spec: WorldSpec = {}) =>
    makeWorld({
      players: { '0': { name: 'Avery 🤖', activeCities: ['Raleigh', 'Atlanta', 'Cincinnati', 'Pittsburgh', 'Chicago'] }, '1': { name: 'Ben', activeCities: ['Boston'] } },
      contracts: [coal, ...past(5)],
      ...spec,
      board: {
        track: Object.fromEntries(NETWORK.map((key) => [key, ['0']])),
        engineTypes: { '0': ['mogul', 'american'], '1': ['john-bull', null] },
        engines: { '0': ['Pittsburgh', 'Atlanta'], '1': ['Boston', null] },
        cargo: { '0': ['coal', null] },
        ...spec.board,
      },
      bot: { cash: 20000, weights: lowVariability(), ...bot },
    });
  const ahead = (world: ReturnType<typeof makeWorld>, room = 2, budget = world.bot.cash) =>
    trackAhead(world, params(world), rankPlans(world, params(world))[0], { from: networkCities(world), room, budget, cash: world.bot.cash });
  const ran = { actions: ['runTrains' as const], enginesRun: [0 as const, 1 as const] };

  test('a bot’s first loan is a full one; later ones are for what it needs', () => {
    const contracts = [{ id: 'k1', commodity: 'coal', destinationKey: 'Minneapolis' }];
    const loan = (debt: number) => {
      const world = opening({ cash: 0, debt }, { contracts, turnState: ran });
      const { action } = decide(world);
      return action.type === 'borrow' ? action.amount : null;
    };
    expect(loan(0)).toBe(LOAN_ACTION_MAX);
    expect(loan(15000)).toBeLessThanOrEqual(10000);
  });

  test('takes it with a spare action when there’s something to buy next turn', () => {
    const { action } = decide(opening({ cash: 3000 }, { turnState: ran }));
    expect(action).toEqual({ type: 'borrow', amount: LOAN_ACTION_MAX });
    expect(decide(opening({ cash: 3000 }, { turnState: ran, round: 9 })).action.type).not.toBe('borrow');
  });

  test('doesn’t repay before debt service comes every round', () => {
    // Nothing left to buy, and no room left on any segment it could build.
    const weights = { ...lowVariability(), debtTolerance: 0 };
    const done = (round: number) => {
      const world = opening(
        { cash: 40000, debt: 25000, weights },
        {
          round,
          contracts: [coal],
          turnState: ran,
          independentRailroads: {},
          players: { '0': { activeCities: ['Raleigh', 'Pittsburgh'], hubCity: 'Pittsburgh', regionalOffice: 'NC', exchangeCommodity: 'coal' }, '1': { activeCities: ['Boston'] } },
          board: {
            track: Object.fromEntries([...routes.keys()].map((key) => [key, NETWORK.includes(key) ? ['0'] : ['1', '2', '3']])),
            engineTypes: { '0': ['challenger', 'challenger'], '1': ['john-bull', null] },
            upgrades: { '0': UPGRADES },
            railyards: { '0': 'Pittsburgh' },
          },
        }
      );
      return decide(world).action.type;
    };
    expect(done(8)).not.toBe('repay');
    expect(done(9)).toBe('repay');
  });

  test('a loan past the limit leaves the emergency room as it was', () => {
    const weights = { ...lowVariability(), debtTolerance: 0 };
    const room = (debt: number, openingDebt: number) => {
      const world = opening({ debt, openingDebt, weights }, { round: 9 });
      return params(world).maxDebt + emergencyDebt(world) - debt;
    };
    expect(room(10000, 10000)).toBe(EMERGENCY_DEBT);
    expect(room(25000, 25000)).toBe(EMERGENCY_DEBT);
    expect(room(30000, 25000)).toBe(EMERGENCY_DEBT - 5000);
    // Once it's paid down, a new loan doesn't make room for another.
    expect(room(25000, 10000)).toBe(0);
  });

  test('the bot remembers what it owes on its opening loan, through repayments and later loans', () => {
    const play = (world: ReturnType<typeof makeWorld>, action: Action) => {
      const result = applyAction({ ...world, turnState: { ...world.turnState, actions: [] } }, action);
      if (!result.ok) throw new Error(result.error);
      return result.world;
    };
    const loan: Action = { type: 'borrow', amount: 25000 };
    const taken = play(opening({}), loan);
    expect(taken.bot.openingDebt).toBe(25000);
    const paid = play(taken, { type: 'repay', amount: 10000 });
    expect(paid.bot).toMatchObject({ debt: 15000, openingDebt: 15000 });
    expect(play(paid, { type: 'borrow', amount: 10000 }).bot).toMatchObject({ debt: 25000, openingDebt: 15000 });
    // Not a first loan once debt service comes every round.
    expect(play(opening({}, { round: 9 }), loan).bot.openingDebt).toBe(0);
  });

  test('likely offers follow the app’s rules: near the active cities, by city value', () => {
    const offers = likelyOffers(opening({}));
    expect([...offers.destinations.values()].reduce((a, b) => a + b, 0)).toBeCloseTo(1);
    expect(offers.destinations.has('San Francisco')).toBe(false);
    // Bigger, with commodities, and with a delivery's worth of growth.
    expect(offers.destinations.get('Chicago')!).toBeGreaterThan(offers.destinations.get('Raleigh')!);
    expect(offers.count).toBe(2);
  });

  test('the best offer lacks less track the more cities the network has', () => {
    const world = opening({});
    const offers = likelyOffers(world);
    const network = [...networkCities(world)];
    const now = expectedMissing(offers, network, openMap(world));
    const everywhere = expectedMissing(offers, offers.destinations.keys(), openMap(world));
    expect(now).toBeGreaterThan(everywhere);
    expect(everywhere).toBeCloseTo(0);
    // Another offer to choose from helps too.
    expect(expectedMissing({ ...offers, count: 3 }, network, openMap(world))).toBeLessThan(now);
  });

  test('track ahead touches the network, reaches a new city, and stays within its room and budget', () => {
    const world = opening({});
    const chosen = ahead(world);
    expect(chosen.length).toBeGreaterThan(0);
    expect(applyAction(world, { type: 'buildTrack', routes: chosen }).ok).toBe(true);
    const network = networkCities(world);
    expect(routeCities(chosen[0]).filter((city) => !network.has(city))).toHaveLength(1);
    expect(ahead(world, 1)).toEqual(chosen.slice(0, 1));
    expect(ahead(world, 2, 1000)).toEqual([]);
    expect(ahead(world, 0)).toEqual([]);
  });

  test('a build with a segment to spare builds ahead with it', () => {
    // Coal for Minneapolis lacks one segment.
    const contracts = [{ id: 'k1', commodity: 'coal', destinationKey: 'Minneapolis' }, ...past(5)];
    const build = (cash: number) => {
      const { action } = decide(opening({ cash, debt: 25000 }, { contracts, board: { engines: { '0': ['Milwaukee', 'Atlanta'], '1': ['Boston', null] } } }));
      return action.type === 'buildTrack' ? action.routes : [];
    };
    expect(build(20000)).toHaveLength(2);
    expect(build(20000)[0]).toBe('Milwaukee-Minneapolis');
    // Not with only enough cash for the contract's own track.
    expect(build(6000)).toEqual(['Milwaukee-Minneapolis']);
  });

  test('a spare action builds ahead, but not for a bot with one engine or late in the game', () => {
    // Both engines are as good as they get, and every upgrade costs more than its cash.
    const engineTypes: Record<string, EngineTypePair> = { '0': ['challenger', 'challenger'], '1': ['john-bull', null] };
    const build = (spec: WorldSpec = {}) => {
      const board = { engineTypes, ...spec.board };
      return decide(opening({ debt: 25000, cash: 9000 }, { turnState: ran, ...spec, board })).action.type;
    };
    expect(build()).toBe('buildTrack');
    const one: Record<string, EngineTypePair> = { ...engineTypes, '0': ['challenger', null] };
    expect(build({ board: { engineTypes: one, engines: { '0': ['Pittsburgh', null], '1': ['Boston', null] } } })).not.toBe('buildTrack');
    expect(build({ contracts: [coal, ...past(38)] })).not.toBe('buildTrack');
  });

  describe('money that isn’t spare', () => {
    const challengers: Record<string, EngineTypePair> = { '0': ['challenger', 'challenger'], '1': ['john-bull', null] };
    const weights = (debtTolerance: number) => ({ ...lowVariability(), debtTolerance });
    const buildsWith = (bot: WorldSpec['bot'], spec: WorldSpec = {}) =>
      decide(opening({ debt: 25000, ...bot }, { turnState: ran, ...spec, board: { engineTypes: challengers, ...spec.board } })).action;

    test('track ahead leaves the cash for the round’s debt service', () => {
      const build = (round: number, cash: number) => buildsWith({ cash, weights: weights(0.5) }, { round }).type;
      // $2,000 is due on $25,000.
      expect(build(8, 9000)).toBe('buildTrack');
      const least = [3, 4, 5, 6, 7, 8, 9].map((k) => k * 1000).find((cash) => build(8, cash) === 'buildTrack')!;
      expect(build(9, least)).not.toBe('buildTrack');
    });

    test('track ahead waits while an idle engine saves for a contract', () => {
      // Engine 1's only contract costs more than the bot has or can borrow.
      const saving = { id: 'k2', commodity: 'cotton', destinationKey: 'Santa Fe' };
      const bot = { cash: 12000, debt: 25000, weights: weights(0) };
      expect(buildsWith(bot).type).toBe('buildTrack');
      const contracts = [coal, { ...saving, type: 'market' as const, playerID: null }, ...past(5)];
      expect(buildsWith(bot, { contracts }).type).not.toBe('buildTrack');
    });

    test('a bot that owes debt service every round repays before it builds ahead', () => {
      const spec = { board: { upgrades: { '0': UPGRADES } } };
      expect(buildsWith({ cash: 22000, weights: weights(0.07) }, spec).type).toBe('buildTrack');
      expect(buildsWith({ cash: 22000, weights: weights(0.07) }, { ...spec, round: 9 }).type).toBe('repay');
    });

    test('cash set aside for other things doesn’t make track ahead look cheap', () => {
      const world = opening({ cash: 40000 });
      const late = { ...world, round: 36, turn: 36 };
      const choose = (cash: number) =>
        trackAhead(late, params(late), rankPlans(late, params(late))[0], { from: networkCities(late), room: 1, budget: 6000, cash });
      expect(choose(40000)).toHaveLength(1);
      expect(choose(9000)).toEqual([]);
    });
  });

  test('a full opening loan until debt service comes every round, wherever the bot delivers', () => {
    // Textiles aboard for Santa Fe, one $6,000 segment short.
    const track = [...NETWORK, 'Atlanta-Memphis', 'Kansas City-Memphis'];
    const west = (round: number, debtTolerance: number) => {
      const world = opening(
        { cash: 3000, weights: { ...lowVariability(), debtTolerance } },
        {
          round,
          contracts: [{ id: 'k1', commodity: 'textiles', destinationKey: 'Santa Fe' }, ...past(5)],
          turnState: ran,
          board: {
            track: Object.fromEntries(track.map((key) => [key, ['0']])),
            engines: { '0': ['Kansas City', 'Atlanta'], '1': ['Boston', null] },
            cargo: { '0': ['textiles', null] },
          },
        }
      );
      const { action } = decide(world);
      return action.type === 'borrow' ? action.amount : 0;
    };
    expect(west(8, 0)).toBe(LOAN_ACTION_MAX);
    // Then a bot's own limit; and not a full loan however well it bears debt.
    expect(west(9, 0)).toBeGreaterThan(0);
    expect(west(9, 0)).toBeLessThanOrEqual(10000);
    expect(west(9, 1)).toBeGreaterThan(0);
    expect(west(9, 1)).toBeLessThan(LOAN_ACTION_MAX);
  });

  test('a Hub is a likelier destination, as in the app’s draw', () => {
    const chance = (hubCity: string | null) => {
      const world = opening({}, { players: { '0': { activeCities: ['Raleigh', 'Atlanta', 'Cincinnati', 'Pittsburgh', 'Chicago'], hubCity }, '1': { activeCities: ['Boston'] } } });
      return likelyOffers(world).destinations.get('Pittsburgh')!;
    };
    expect(chance('Pittsburgh')).toBeGreaterThan(1.5 * chance(null));
  });

  test('commodities its Railyard supplies aren’t missing track', () => {
    const missing = (railyards: Record<string, string>) => {
      const world = opening({}, { board: { railyards } });
      return expectedMissing(likelyOffers(world), networkCities(world), openMap(world));
    };
    expect(missing({ '0': 'Chicago' })).toBeLessThan(missing({}));
  });
});

describe('a bot stuck with no cash', () => {
  // Nothing aboard, at its debt limit, and its contract needs one $3,000 route from Boston.
  const weights = { ...lowVariability(), debtTolerance: 0.5 };
  const stuck = (debt: number, destinationKey = 'Syracuse') =>
    makeWorld({ contracts: [{ id: 'k1', commodity: 'machinery', destinationKey }], bot: { cash: 1000, debt, weights } });
  const limit = params(stuck(0)).maxDebt;

  test('borrows past its limit for a contract that pays, rather than redrawing for ever', () => {
    let world = stuck(limit);
    expect(rankPlans(world, params(world)).every((plan) => !plan.affordable)).toBe(true);
    const types: string[] = [];
    for (let turn = 0; turn < 5 && !world.contracts[0].fulfilled; turn++) {
      for (let i = 0; i < 10; i++) {
        const { action } = decide(world);
        types.push(action.type);
        if (action.type === 'endTurn') break;
        const result = applyAction(world, action);
        if (!result.ok) throw new Error(result.error);
        world = result.world;
        if (world.contracts[0].fulfilled) break;
      }
      world = { ...world, turnState: { ...world.turnState, actions: [], enginesRun: [] } };
    }
    expect(types).toContain('borrow');
    expect(types).not.toContain('redrawPrivateContract');
    expect(world.contracts[0].fulfilled).toBe(true);
    expect(world.bot.debt).toBeLessThanOrEqual(limit + EMERGENCY_DEBT);
  });

  test('redraws instead when even the emergency room can’t pay for it', () => {
    expect(decide(stuck(limit + EMERGENCY_DEBT)).action.type).toBe('redrawPrivateContract');
  });
});

describe('idle engines', () => {
  // The light engine carries machinery to Philadelphia; the dark one is empty in New York.
  const world = (contracts: WorldSpec['contracts'] = [], turnState: WorldSpec['turnState'] = {}) =>
    makeWorld({
      board: {
        track: { 'Boston-New York': ['0'], 'New York-Philadelphia': ['0'], 'Boston-Portland ME': ['0'] },
        engineTypes: { '0': ['american', 'mogul'] },
        engines: { '0': ['Portland ME', 'New York'] },
        cargo: { '0': ['machinery', null] },
      },
      contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' }, ...contracts],
      bot: { cash: 0, debt: 60000, weights: lowVariability() },
      turnState,
    });
  const idle = (w: ReturnType<typeof world>) => {
    const p = params(w);
    const bySlot = plansBySlot(w, p);
    return { bySlot, runs: idleRuns(w, assignEngines(w, p, createRng(1), bySlot), bySlot) };
  };
  const end = (path: string[]) => path[path.length - 1];

  test('an engine saving for a plan heads for its pickup, but doesn’t load', () => {
    const w = world([{ id: 'far', commodity: 'wood', destinationKey: 'Denver', type: 'market', playerID: null }]);
    const { bySlot, runs } = idle(w);
    const far = bySlot[1].find((plan) => plan.contractId === 'far')!;
    expect(far).toMatchObject({ affordable: false, pickup: 'Portland ME' });
    expect(runs).toHaveLength(1);
    expect(runs[0]).toMatchObject({ slot: 1, events: [] });
    expect(end(runs[0].path)).toBe('Portland ME');
    // It moves in the same Run Trains as the delivery.
    const { action } = decide(w);
    expect(action.type).toBe('runTrains');
    expect((action as Extract<Action, { type: 'runTrains' }>).runs.map((r) => r.slot).sort()).toEqual([0, 1]);
  });

  test('an engine with no contract heads for the best-supplied city on its network, then stays', () => {
    const w = world();
    const supplies = (city: string) => suppliedAt(w, city).size;
    const [run] = idle({ ...w, board: { ...w.board, engines: { ...w.board.engines, '0': ['Portland ME', 'Boston'] } } }).runs;
    expect(run.slot).toBe(1);
    const most = Math.max(...['Boston', 'New York', 'Philadelphia', 'Portland ME'].map(supplies));
    expect(supplies(end(run.path))).toBe(most);
    const there = { ...w, board: { ...w.board, engines: { ...w.board.engines, '0': ['Portland ME', end(run.path)] as [string, string] } } };
    expect(idle(there).runs).toEqual([]);
  });

  test('leaves loaded engines and engines that already ran alone', () => {
    expect(idle(world()).runs.every((run) => run.slot === 1)).toBe(true);
    expect(idle(world([], { actions: ['runTrains'], enginesRun: [0] })).runs).toEqual([]);
  });
});

describe('signature purchases', () => {
  test('affinities favor each strategy’s signature purchases', () => {
    expect(affinity('express', 'engines')).toBeGreaterThan(affinity('builder', 'engines'));
    expect(affinity('regionalist', 'regionalOffice')).toBeGreaterThan(1);
    expect(affinity('consolidator', 'railroads')).toBeGreaterThan(1);
    expect(affinity('builder', 'hub')).toBe(1);
  });

  test('an Express bot values a faster engine more than a Builder does', () => {
    const value = (strategy: StrategyId) => {
      const world = makeWorld({
        bot: { ...createBotRecord({ name: 'Avery', strategy }, 1), weights: defaultWeights(strategy), cash: 30000 },
        board: { engineTypes: { '0': ['american', null] } },
        contracts: [{ commodity: 'machinery', destinationKey: 'Philadelphia' }],
      });
      const p = params(world);
      return investments(world, p, rankPlans(world, p)[0]).find((i) => i.label === 'engine mogul')!.value;
    };
    expect(value('express')).toBeGreaterThan(value('builder'));
  });

  test('a slower second engine is worth less in proportion to its reach', () => {
    const second = (upgrades: string[]) => {
      const world = makeWorld({
        board: { engineTypes: { '0': ['prairie', null] }, upgrades: { '0': upgrades } } as never,
        contracts: [{ commodity: 'machinery', destinationKey: 'Philadelphia' }],
      });
      const p = params(world);
      const list = investments(world, p, rankPlans(world, p)[0]);
      const value = (engine: string) => list.find((i) => i.label === `engine ${engine}` && i.action.type === 'buyEngine' && 'city' in i.action)!.value;
      return { american: value('american'), mogul: value('mogul'), pacific: value('pacific') };
    };
    // Prairie reach 5, Mogul 3, American 2. The Pacific's 7 is worth the full share, not more.
    const plain = second([]);
    expect(plain.american / plain.pacific).toBeCloseTo(2 / 5);
    expect(plain.mogul / plain.pacific).toBeCloseTo(3 / 5);
    // The Service Yard lifts the Prairie to 6 but not the American.
    const yard = second(['service-yard']);
    expect(yard.american / yard.pacific).toBeCloseTo(2 / 6);
  });

  test('Upgraded Stations is worth its bonus on every delivery left in the game', () => {
    // Engines fast enough for a typical game's pace.
    const board = { engineTypes: { '0': ['american', 'mogul'] } } as WorldSpec['board'];
    const start = makeWorld({ bot: { cash: 30000 }, board });
    const late = makeWorld({
      bot: { cash: 30000 },
      board,
      contracts: Array.from({ length: 13 }, () => ({ commodity: 'cotton', destinationKey: 'Seattle', fulfilled: true })),
    });
    start.turn = 0;
    late.turn = 24;
    expect(roundsLeft(start)).toBeCloseTo(TYPICAL_GAME_ROUNDS);
    expect(roundsLeft(late)).toBeLessThan(4);
    const stations = (world: ReturnType<typeof makeWorld>) => {
      const p = params(world);
      return investments(world, p, rankPlans(world, p)[0]).find((i) => i.label === 'upgrade upgraded-stations')!;
    };
    // At the start: about 0.55 deliveries a round for 30 rounds, so well over its $10,000 cost.
    expect(stations(start).value).toBeGreaterThan(30000);
    expect(stations(start).payback).toBeLessThan(10);
    expect(stations(late).value).toBeLessThan(10000);
  });

  // From a playtest game (FPTBN, turn 3): a Builder with a John Bull spent $10,000 of its $17,000 on
  // Upgraded Stations, then crawled for turns without the $5,000 for an American.
  describe('with only a John Bull', () => {
    const turn3 = (engine: 'john-bull' | 'american' = 'john-bull') => {
      const world = makeWorld({
        players: {
          '0': { name: 'Avery 🤖', activeCities: ['Boston', 'Portland ME', 'Montreal'] },
          '1': { name: 'Ben', activeCities: ['New York', 'Philadelphia'] },
        },
        bot: {
          ...createBotRecord({ name: 'Avery', strategy: 'builder' }, 1),
          weights: {
            reach: 0.209, variability: 0.063, debtTolerance: 0.159, indieAppetite: 0.273, tiesOverMoney: 0.538,
            competitiveness: 0.238, paybackPatience: 0.359, planningHorizon: 0.988,
          },
          cash: 17000,
          debt: 15000,
        },
        board: {
          track: {
            'Boston-Portland ME': ['0', '1'], 'Boston-Syracuse': ['0', '1'], 'Montreal-Syracuse': ['0'],
            'Boston-New York': ['1'], 'New York-Philadelphia': ['1'],
          },
          engines: { '0': ['Montreal', null], '1': ['New York', null] },
          engineTypes: { '0': [engine, null], '1': ['american', null] },
        } as WorldSpec['board'],
        contracts: [
          { commodity: 'wood', destinationKey: 'Montreal', fulfilled: true },
          { commodity: 'tourists', destinationKey: 'Portland ME' },
        ],
        turnState: { actions: ['runTrains'], enginesRun: [0] },
      });
      world.turn = 3;
      world.round = 3;
      return world;
    };
    const listed = (world: ReturnType<typeof makeWorld>) => {
      const p = params(world);
      const list = investments(world, p, rankPlans(world, p)[0]);
      return { list, good: worthwhile(list, p, world.bot.cash).map((i) => i.label) };
    };

    test('a bot buys the American before Upgraded Stations', () => {
      expect(listed(turn3()).good).toEqual(['engine american']);
      expect(decide(turn3()).action).toMatchObject({ type: 'buyEngine', engine: 'american', slot: 0 });
    });

    test('its trade-in needn’t pay back within the bot’s patience, but other purchases must', () => {
      const p = { ...params(turn3()), maxPayback: 0 };
      expect(worthwhile(listed(turn3()).list, p).map((i) => i.label)).toEqual(['engine american']);
      expect(worthwhile(listed(turn3('american')).list, p)).toEqual([]);
    });

    test('expected deliveries follow the engines, up to a typical game’s pace', () => {
      const pace = (types: EngineTypePair) => expectedPace(makeWorld({ board: { engineTypes: { '0': types } } }));
      expect(pace(['john-bull', null])).toBeCloseTo(1 / 7);
      expect(pace(['american', null])).toBeCloseTo(2 / 7);
      expect(pace(['american', 'mogul'])).toBe(TYPICAL_DELIVERIES_PER_ROUND);
      expect(pace(['challenger', 'challenger'])).toBe(TYPICAL_DELIVERIES_PER_ROUND);
    });
  });

  test('a Commodities Exchange is worth its monopoly ties, its extra ties on deliveries, and its weighted private offers', () => {
    const track: Record<string, string[]> = {};
    for (const key of ['Boston-Syracuse', 'Syracuse-Toronto', 'Detroit-Toronto', 'Chicago-Detroit', 'Chicago-Milwaukee']) track[key] = ['0'];
    const world = makeWorld({
      bot: { ...createBotRecord({ name: 'Avery', strategy: 'builder' }, 1), weights: defaultWeights('builder'), cash: 30000 },
      board: { track },
      contracts: [{ commodity: 'machinery', destinationKey: 'Philadelphia' }],
    });
    const p = params(world);
    const best = rankPlans(world, p)[0];
    const exchange = investments(world, p, best).find((i) => i.label === 'upgrade commodities-exchange')!;
    const { perTurn, deliveriesPerTurn } = incomeEstimate(world, p, best);
    expect(affinity('builder', 'exchange')).toBe(1);
    expect(perTurn).toBeGreaterThan(0);
    // Machinery: 1 monopoly tie, and with 6 suppliers a 0.6 monopolyChance on private offers.
    const ties = MONOPOLY_TIES.machinery * p.tieDollars * (1 + p.competition);
    // An extra tie for the machinery contract it holds, and for a quarter of its deliveries, at that chance.
    const extraTies = (1 + deliveriesPerTurn * Math.min(p.horizon, roundsLeft(world)) * 0.25 * 0.6) * p.tieDollars;
    expect(exchange.value).toBeCloseTo(ties + extraTies + perTurn * p.horizon * 0.15 * 0.6);
  });

  test('a Regional Office is worth its end-of-game ties plus its extra private offer, with no race premium', () => {
    const track: Record<string, string[]> = {};
    for (const key of ['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia', 'Boston-Syracuse']) track[key] = ['0'];
    const world = makeWorld({
      bot: { ...createBotRecord({ name: 'Avery', strategy: 'regionalist' }, 1), weights: defaultWeights('regionalist'), cash: 30000 },
      board: { track },
      contracts: [{ commodity: 'machinery', destinationKey: 'Philadelphia' }],
    });
    const p = params(world);
    const best = rankPlans(world, p)[0];
    const office = investments(world, p, best).find((i) => i.label === 'upgrade regional-office')!;
    const { perTurn } = incomeEstimate(world, p, best);
    expect(p.competition).toBeGreaterThan(0);
    const value = REGIONAL_OFFICE_END_TIES * p.tieDollars + perTurn * p.horizon * 0.1;
    expect(office.value).toBeCloseTo(value * affinity('regionalist', 'regionalOffice'));
  });

  test('a purchase must pay back within the bot’s patience, longer with idle cash', () => {
    const p = paramsFromWeights({ ...defaultWeights('merchant'), paybackPatience: 0 });
    const slow = { action: { type: 'endTurn' } as Action, cost: 10000, value: 12000, payback: 4, label: 'slow' };
    expect(worthwhile([slow], p, 0)).toEqual([]);
    expect(worthwhile([slow], p, 40000)).toEqual([slow]);
  });

  test('idle cash is worth less than its face value, down to nothing', () => {
    expect(priceOf(13000, 5000)).toBe(13000); // a loan covers the rest
    expect(priceOf(13000, IDLE_CASH)).toBe(13000);
    expect(priceOf(13000, 30000)).toBeLessThan(13000);
    expect(priceOf(13000, 30000)).toBeGreaterThan(priceOf(13000, SPARE_CASH));
    expect(priceOf(10000, SPARE_CASH + 10000)).toBe(0);
    // A purchase worth less than its face price is worth making with cash that sits idle.
    const p = { ...paramsFromWeights(defaultWeights('merchant')), maxPayback: 20 };
    const mikado = { action: { type: 'endTurn' } as Action, cost: 13000, value: 7000, payback: 11, label: 'engine mikado' };
    expect(worthwhile([mikado], p, IDLE_CASH)).toEqual([]);
    expect(worthwhile([mikado], p, 52000)).toEqual([mikado]);
  });

  test('a rich bot buys rather than holding its cash', () => {
    // An Express bot with two Pacifics sat on about $50,000 from round 20 of a playtest game.
    const track = Object.fromEntries(
      ['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia', 'Philadelphia-Washington'].map((key) => [key, ['0']])
    );
    const at = (cash: number) => ({
      ...makeWorld({
        board: { track, engineTypes: { '0': ['pacific', 'pacific'] }, engines: { '0': ['Boston', 'New York'] }, upgrades: { '0': ['upgraded-stations'] } },
        contracts: [
          ...Array.from({ length: 10 }, (_, i) => ({ id: `done${i}`, commodity: 'cotton', destinationKey: 'Thunder Bay', fulfilled: true })),
          { id: 'k1', commodity: 'aluminum', destinationKey: 'Chicago' },
        ],
        bot: { cash, debt: 25000, weights: { ...lowVariability('express'), planningHorizon: 0.258, paybackPatience: 0.698, tiesOverMoney: 0.403 }, strategy: 'express' },
      }),
      turn: 20,
      round: 20,
    });
    expect(['buyEngine', 'buyUpgrade']).not.toContain(decide(at(IDLE_CASH)).action.type);
    expect(['buyEngine', 'buyUpgrade']).toContain(decide(at(52000)).action.type);
  });
});
