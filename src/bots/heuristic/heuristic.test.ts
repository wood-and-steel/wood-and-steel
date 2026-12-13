import { describe, expect, test } from 'vitest';
import type { Action } from '../engine/actions';
import { makeWorld } from '../engine/world.testHelper';
import { createRng } from '../rng';
import { createBotRecord } from '../state/botStates';
import { TYPICAL_GAME_ROUNDS, incomeEstimate, investments, roundsLeft, worthwhile } from './invest';
import { chooseWithinBand, params, paramsFromWeights } from './params';
import { cheapestPath, estimateTurns, planDelivery, planForContract, rankPlans } from './plans';
import { deliveryPayment } from '../engine/finance';
import { engineTypes } from '../engine/world';
import { EMERGENCY_DEBT, advance, assignEngines, heuristicPolicy, strandsCargo } from './policy';
import { runOptions } from '../engine/movement';
import { applyAction } from '../engine/actions';
import { affinity, type StrategyId } from './strategies';
import { defaultWeights } from './weights';
import { MONOPOLY_TIES, REGIONAL_OFFICE_END_TIES } from '../engine/rulesData';

const decide = (world: ReturnType<typeof makeWorld>, seed = 1) => heuristicPolicy(world, createRng(seed));
const lowVariability = (strategy: StrategyId = 'builder') => ({ ...defaultWeights(strategy), variability: 0 });

describe('params', () => {
  test('more debt tolerance, more debt; more variability, a wider band', () => {
    const base = defaultWeights('builder');
    expect(paramsFromWeights({ ...base, debtTolerance: 1 }).maxDebt).toBeGreaterThan(paramsFromWeights({ ...base, debtTolerance: 0 }).maxDebt);
    expect(paramsFromWeights({ ...base, debtTolerance: 0 }).maxDebt).toBe(10000);
    expect(paramsFromWeights({ ...base, variability: 1 }).band).toBeGreaterThan(paramsFromWeights({ ...base, variability: 0 }).band);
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

  test('a plan picks a supplier and counts the track it needs', () => {
    const world = makeWorld({ contracts: [{ id: 'k1', commodity: 'coal', destinationKey: 'Boston' }] });
    const plan = rankPlans(world, params(world))[0];
    expect(plan).toMatchObject({ contractId: 'k1', commodity: 'coal', destination: 'Boston', affordable: true });
    expect(['Pittsburgh', 'Cincinnati', 'Chicago', 'Atlanta']).toContain(plan.pickup);
    expect(plan.path.toBuild.length).toBeGreaterThan(0);
  });

  test('each run takes a turn of its own (Run Trains is once a turn); builds share the other action', () => {
    const world = makeWorld();
    expect(estimateTurns(world, { toBuild: [] }, [3, 3], 1)).toBe(6);
    expect(estimateTurns(world, { toBuild: ['a', 'b', 'c', 'd'] }, [1], 3)).toBe(2);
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

  test('borrows first when debt service would block a delivery it is ready to make', () => {
    // Cleveland is the first Central delivery, so $45,000 of debt costs $9,000 of debt service.
    const world = makeWorld({
      board: {
        track: { 'Boston-New York': ['0'], 'Cleveland-New York': ['0'] },
        engineTypes: { '0': ['american', null] },
        engines: { '0': ['New York', null] },
        cargo: { '0': ['imports', null] },
      },
      contracts: [{ id: 'k1', commodity: 'imports', destinationKey: 'Cleveland' }],
      bot: { cash: 0, debt: 45000, weights: { ...lowVariability('speculator'), debtTolerance: 1 } },
    });
    const deliver = runOptions(world, 0).find((r) => r.events.some((e) => e.kind === 'deliver'))!;
    expect(applyAction(world, { type: 'runTrains', runs: [deliver] }).ok).toBe(false);
    const { action } = decide(world);
    expect(action.type).toBe('borrow');
    const after = applyAction(world, action);
    expect(after.ok && applyAction(after.world, { type: 'runTrains', runs: [deliver] }).ok).toBe(true);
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

  test('a slower second engine is worth less in proportion to its reach, up to a matching one', () => {
    const second = (upgrades: string[]) => {
      const world = makeWorld({
        board: { engineTypes: { '0': ['prairie', null] }, upgrades: { '0': upgrades } } as never,
        contracts: [{ commodity: 'machinery', destinationKey: 'Philadelphia' }],
      });
      const p = params(world);
      const list = investments(world, p, rankPlans(world, p)[0]);
      const value = (engine: string) => list.find((i) => i.label === `engine ${engine}` && i.action.type === 'buyEngine' && 'city' in i.action)!.value;
      return { american: value('american'), prairie: value('prairie'), pacific: value('pacific') };
    };
    // Prairie reach 5, American 2.
    const plain = second([]);
    expect(plain.american / plain.prairie).toBeCloseTo(2 / 5);
    // A matching or faster second engine is worth the full share, not more.
    expect(plain.pacific).toBeCloseTo(plain.prairie);
    // The Service Yard lifts the Prairie to 6 but not the American.
    const yard = second(['service-yard']);
    expect(yard.american / yard.prairie).toBeCloseTo(2 / 6);
    expect(yard.pacific).toBeCloseTo(yard.prairie);
  });

  test('Upgraded Stations is worth its bonus on every delivery left in the game', () => {
    const start = makeWorld({ bot: { cash: 30000 } });
    const late = makeWorld({
      bot: { cash: 30000 },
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

  test('a Commodities Exchange is worth its monopoly ties plus its weighted private offers', () => {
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
    const { perTurn } = incomeEstimate(world, p, best);
    expect(affinity('builder', 'exchange')).toBe(1);
    expect(perTurn).toBeGreaterThan(0);
    // Machinery has 6 suppliers: 4 monopoly ties, and a 0.6 monopolyChance on private offers.
    const ties = MONOPOLY_TIES[6] * p.tieDollars * (1 + p.competition);
    expect(exchange.value).toBeCloseTo(ties + perTurn * p.horizon * 0.15 * 0.6);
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
});
