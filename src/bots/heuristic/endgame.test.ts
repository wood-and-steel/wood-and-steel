import { describe, expect, test } from 'vitest';
import { applyAction, type Action } from '../engine/actions';
import { makeWorld, type WorldSpec } from '../engine/world.testHelper';
import { tieBreakdown } from '../engine/scoring';
import type { BotWorld } from '../engine/world';
import { createRng } from '../rng';
import { cashWorth, endTiesOf, finalTurnAction, isFinalTurn, tieInvestments, turnsLeft, westCoastOpen } from './endgame';
import { params } from './params';
import { heuristicPolicy } from './policy';
import { defaultWeights } from './weights';

/** `count` fulfilled 4-tie contracts for a player: machinery from the Northeast to the far West. */
const delivered = (playerID: string, count: number): WorldSpec['contracts'] =>
  Array.from({ length: count }, (_, i) => ({ id: `done-${playerID}-${i}`, playerID, commodity: 'imports', destinationKey: 'San Diego', fulfilled: true }));

const railroad = (key: string) => ({ name: key, routes: [{ key, addedInRound: 0 }] });
const RAILROADS = { 'The Short Line': railroad('Boston-Syracuse') } as BotWorld['independentRailroads'];
const weights = { ...defaultWeights('builder'), variability: 0 };

/** A game where the rival has `rivalDone` of those deliveries. */
function late(rivalDone: number, spec: WorldSpec = {}): BotWorld {
  const world = makeWorld({
    independentRailroads: RAILROADS,
    ...spec,
    bot: { cash: 0, debt: 0, weights, ...spec.bot },
    contracts: [...(delivered('1', rivalDone) ?? []), ...(spec.contracts ?? [])],
  });
  return { ...world, round: 28, turn: 28 };
}

function playTurn(start: BotWorld): { actions: Action[]; world: BotWorld } {
  let world = start;
  const actions: Action[] = [];
  for (let i = 0; i < 10; i++) {
    const { action } = heuristicPolicy(world, createRng(1));
    actions.push(action);
    if (action.type === 'endTurn') break;
    const result = applyAction(world, action);
    if (!result.ok) throw new Error(result.error);
    world = { ...result.world, turnState: { ...result.world.turnState, awaitingOffers: false } };
  }
  return { actions, world };
}

const perContract = tieBreakdown(late(1), '1').fulfillment;
const enough = Math.ceil(40 / perContract);

describe('what cash is worth', () => {
  test('full value until the push, then less each turn, and nothing on the final turn', () => {
    expect(cashWorth(late(1))).toBe(1);
    const push = late(enough - 1);
    expect(isFinalTurn(push)).toBe(false);
    expect(cashWorth(push)).toBeGreaterThan(0);
    expect(cashWorth(push)).toBeLessThan(0.5);
    const final = late(enough);
    expect(isFinalTurn(final)).toBe(true);
    expect(turnsLeft(final)).toBe(1);
    expect(cashWorth(final)).toBe(0);
  });
});

describe('the final turn', () => {
  test('borrows for ties, only as much as they cost, and takes the most there are', () => {
    const { actions, world } = playTurn(late(enough));
    expect(actions.slice(0, 2)).toEqual([{ type: 'borrow', amount: 5000 }, { type: 'acquireRailroad', name: 'The Short Line' }]);
    expect(tieBreakdown(world).acquisitions).toBe(1);
  });

  test('a delivery and a purchase beat a loan and a purchase', () => {
    const start = late(enough, {
      board: { engineTypes: { '0': ['american', null] }, cargo: { '0': ['machinery', null] } },
      contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' }],
      bot: { cash: 4000 },
    });
    const { actions, world } = playTurn(start);
    expect(actions.map((a) => a.type)).toEqual(expect.arrayContaining(['runTrains', 'acquireRailroad']));
    expect(tieBreakdown(world).total - tieBreakdown(start).total).toBe(2);
  });

  test('trades up to a Challenger on any amount of debt', () => {
    const start = late(enough, {
      independentRailroads: {},
      board: { engineTypes: { '0': ['mountain', null] } },
      bot: { cash: 0, debt: 60000 },
    });
    const { actions } = playTurn(start);
    expect(actions.slice(0, 2)).toEqual([{ type: 'borrow', amount: 20000 }, { type: 'buyEngine', engine: 'challenger', slot: 0 }]);
  });

  test('has nothing to do when no ties are for sale', () => {
    expect(finalTurnAction(late(enough, { independentRailroads: {} }))).toBeNull();
  });
});

describe('the push', () => {
  const push = (spec: WorldSpec = {}) => late(enough - 1, spec);

  test('with a spare action, borrows for ties to buy next turn', () => {
    const world = push({ turnState: { actions: ['runTrains'], enginesRun: [0] } });
    const { action } = heuristicPolicy(world, createRng(1));
    expect(action.type).toBe('borrow');
  });

  test('spends cash on ties it would have held on to earlier', () => {
    const cash = { bot: { cash: 30000 } };
    const spent = playTurn(push(cash)).actions;
    expect(spent).toContainEqual({ type: 'acquireRailroad', name: 'The Short Line' });
  });

  test('counts the way to a Challenger only when there are turns and money for it', () => {
    const at = (engine: 'prairie' | 'mikado', funds: number) => {
      const world = push({ board: { engineTypes: { '0': [engine, null] } } });
      return tieInvestments(world, params(world), funds).filter((i) => i.action.type === 'buyEngine');
    };
    expect(at('prairie', 90000)).toEqual([]); // four purchases, and only about three turns are left
    const world = late(enough - 3, { board: { engineTypes: { '0': ['mikado', null] } } });
    const steps = tieInvestments(world, params(world), 60000).filter((i) => i.action.type === 'buyEngine');
    expect(steps.map((i) => i.action)).toEqual([{ type: 'buyEngine', engine: 'mountain', slot: 0 }]);
    expect(tieInvestments(world, params(world), 20000).filter((i) => i.action.type === 'buyEngine')).toEqual([]);
  });

  test('builds for the West Coast bonus only while no one has reached it', () => {
    const track = { 'Phoenix-San Diego': [] as string[], 'Phoenix-Santa Fe': ['0'] };
    const world = push({ board: { track } });
    expect(westCoastOpen(world)).toBe(true);
    const [coast] = tieInvestments(world, params(world), 60000).filter((i) => i.action.type === 'buildTrack');
    expect(coast).toBeDefined();
    expect(endTiesOf(world, { type: 'buildTrack', routes: ['Phoenix-San Diego'] })).toBe(3);
    const claimed = push({ board: { track: { ...track, 'Phoenix-San Diego': ['1'] } } });
    expect(westCoastOpen(claimed)).toBe(false);
    expect(tieInvestments(claimed, params(claimed), 60000).filter((i) => i.action.type === 'buildTrack')).toEqual([]);
    expect(endTiesOf(claimed, { type: 'buildTrack', routes: ['Phoenix-San Diego'] })).toBe(0);
  });
});
