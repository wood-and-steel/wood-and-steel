import { describe, expect, test } from 'vitest';
import { applyAction, type Action } from '../engine/actions';
import { trackCost } from '../engine/costs';
import { makeWorld, type WorldSpec } from '../engine/world.testHelper';
import { serviceOn } from '../engine/finance';
import { tieBreakdown } from '../engine/scoring';
import type { BotWorld } from '../engine/world';
import type { PlayerProps } from '../../stores/gameStore';
import { createRng } from '../rng';
import { PUSH_DEBT, cashWorth, endTiesOf, finalTurnAction, isFinalTurn, tieInvestments, turnsLeft, westCoastOpen } from './endgame';
import { params } from './params';
import { EMERGENCY_DEBT, emergencyDebt, heuristicPolicy } from './policy';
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

describe('bankruptcy near the end', () => {
  test('a player who has played and can’t pay debt service won’t end the game', () => {
    const at = (round: number, cash: number, playOrder: string[]) => {
      const world = late(Math.ceil(40 / perContract));
      return isFinalTurn({
        ...world,
        round,
        playOrder,
        players: world.players.map(([id, p]) => [id, id === '1' ? { ...p, cash, debt: 30000 } : p]),
      });
    };
    expect(at(28, 0, ['1', '0'])).toBe(false);
    expect(at(28, 3000, ['1', '0'])).toBe(true);
    // No debt service is due after round 6.
    expect(at(6, 0, ['1', '0'])).toBe(true);
    // Still to play: they can borrow.
    expect(at(28, 0, ['0', '1'])).toBe(true);
  });

  test('the West Coast bonus isn’t worth track once it’s lost for good', () => {
    const world = late(1, { board: { track: { 'Boise-Salt Lake City': ['0'] } } });
    const build: Action = { type: 'buildTrack', routes: ['Boise-Portland OR'] };
    expect(endTiesOf(world, build)).toBe(3);
    expect(westCoastOpen({ ...world, westCoastLost: true })).toBe(false);
    expect(endTiesOf({ ...world, westCoastLost: true }, build)).toBe(0);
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
    const { actions, world } = playTurn(start);
    // $20,000 would pay for it, but leave too little for the round's debt service.
    expect(actions.slice(0, 2)).toEqual([{ type: 'borrow', amount: 25000 }, { type: 'buyEngine', engine: 'challenger', slot: 0 }]);
    expect(world.bot.cash).toBeGreaterThanOrEqual(serviceOn(world.bot.debt));
  });

  const LINE = { 'Boston-New York': ['0'], 'New York-Philadelphia': ['0'], 'Philadelphia-Washington': ['0'] };

  test('buys a faster engine to reach a delivery', () => {
    const start = late(enough, {
      independentRailroads: {},
      board: { track: LINE, engineTypes: { '0': ['american', null] }, cargo: { '0': ['machinery', null] } },
      contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Washington' }],
      bot: { cash: 10000 },
    });
    const { actions } = playTurn(start);
    expect(actions.slice(0, 2)).toMatchObject([{ type: 'buyEngine', engine: 'mogul', slot: 0 }, { type: 'runTrains' }]);
  });

  test('buys a Hub to skip to a Challenger', () => {
    const start = late(enough, {
      independentRailroads: {},
      board: { engineTypes: { '0': ['mikado', null] } },
      bot: { cash: 39000 },
    });
    const { actions } = playTurn(start);
    expect(actions.slice(0, 2)).toMatchObject([{ type: 'buyUpgrade', upgrade: 'hub' }, { type: 'buyEngine', engine: 'challenger', slot: 0 }]);
  });

  test('borrows for the debt service it can’t pay, rather than go bankrupt', () => {
    const broke = (cash: number) => finalTurnAction(late(enough, { independentRailroads: {}, bot: { cash, debt: 35000 } }));
    // $3,000 is due, or $4,000 after the loan.
    expect(broke(0)).toEqual({ type: 'borrow', amount: 5000 });
    expect(broke(3000)).toBeNull();
  });

  test('doesn’t buy a tie with the cash for its debt service, unless it can borrow as well', () => {
    const at = (cash: number, actions: Action['type'][]) =>
      finalTurnAction(late(enough, { bot: { cash, debt: 35000 }, turnState: { actions } as WorldSpec['turnState'] }));
    expect(at(4000, ['borrow'])).toBeNull();
    expect(at(7000, ['borrow'])).toEqual({ type: 'acquireRailroad', name: 'The Short Line' });
    expect(at(4000, [])).not.toBeNull();
  });

  test('a bankruptcy costs more than the West Coast bonus', () => {
    const coast = (debt: number) =>
      finalTurnAction(
        late(enough, {
          independentRailroads: {},
          board: { track: { 'Boise-Salt Lake City': ['0'] } },
          bot: { cash: 8000, debt },
          turnState: { actions: ['borrow'] } as WorldSpec['turnState'],
        })
      );
    expect(coast(0)).toMatchObject({ type: 'buildTrack', routes: ['Boise-Portland OR'] });
    expect(coast(80000)).toBeNull();
  });

  test('builds the track one loaded engine needs, even if a better plan needs track too', () => {
    const start = late(enough, {
      independentRailroads: {},
      board: {
        track: { 'Boston-New York': ['0'], 'New York-Philadelphia': ['0'] },
        engineTypes: { '0': ['pacific', 'pacific'] },
        engines: { '0': ['Philadelphia', 'Philadelphia'] },
        cargo: { '0': ['wine', 'coal'] },
      },
      contracts: [
        { id: 'long', commodity: 'wine', destinationKey: 'Chicago' },
        { id: 'short', commodity: 'coal', destinationKey: 'Washington' },
      ],
      bot: { cash: 12000 },
    });
    const { actions, world } = playTurn(start);
    expect(actions.slice(0, 2)).toEqual([{ type: 'buildTrack', routes: ['Philadelphia-Washington'] }, expect.objectContaining({ type: 'runTrains' })]);
    expect(world.contracts.find((c) => c.id === 'short')?.fulfilled).toBe(true);
  });

  test('has nothing to do when no ties are for sale', () => {
    expect(finalTurnAction(late(enough, { independentRailroads: {} }))).toBeNull();
  });
});

describe('a rival about to end the game', () => {
  const TRACK = { 'Boston-New York': ['0'], 'Norfolk-Raleigh': ['1'], 'Norfolk-Washington': ['1'] };
  /** The rival is a delivery short of 40, with a load for Washington and an engine in Raleigh. */
  const ready = (
    spec: { track?: Record<string, string[]>; load?: string | null; commodity?: string; board?: WorldSpec['board']; rival?: Partial<PlayerProps> } = {}
  ) =>
    late(enough - 1, {
      players: {
        '0': { name: 'Avery', activeCities: ['Boston', 'Portland ME'] },
        '1': { name: 'Ben', activeCities: ['Norfolk', 'Raleigh'], cash: 0, debt: 0, ...spec.rival },
      },
      board: {
        track: spec.track ?? TRACK,
        engineTypes: { '0': ['john-bull', null], '1': ['mogul', null] },
        engines: { '0': ['Boston', null], '1': ['Raleigh', null] },
        cargo: { '1': [spec.load === undefined ? 'wine' : spec.load, null] },
        ...spec.board,
      },
      contracts: [
        // Bring the rival within reach of 40.
        ...Array.from({ length: 40 - 1 - perContract * (enough - 1) }, (_, i) => ({ id: `one${i}`, playerID: '1', commodity: 'imports', destinationKey: 'Philadelphia', fulfilled: true })),
        { id: 'last', playerID: '1', commodity: spec.commodity ?? 'wine', destinationKey: 'Washington' },
      ],
    });

  test('makes this the bot’s final turn if the rival plays later this round', () => {
    const world = ready();
    expect(tieBreakdown(world, '1').fulfillment).toBeLessThan(40);
    expect(isFinalTurn(world)).toBe(true);
    // It buys ties now instead of borrowing for a turn that won't come.
    const { actions } = playTurn(world);
    expect(actions).toContainEqual({ type: 'acquireRailroad', name: 'The Short Line' });
  });

  test('but not if the rival already played, or can’t deliver this turn', () => {
    expect(isFinalTurn({ ...ready(), playOrder: ['1', '0'] })).toBe(false);
    expect(isFinalTurn(ready({ track: { 'Boston-New York': ['0'], 'Norfolk-Raleigh': ['1'] } }))).toBe(false);
    expect(isFinalTurn(ready({ load: 'coal' }))).toBe(false);
    expect(isFinalTurn(ready({ load: null }))).toBe(false); // no wine on the rival's track to pick up
  });

  test('counts what the rival’s Railyard supplies', () => {
    // Boston's machinery reaches a Railyard in Philadelphia, though the rival has no track to Boston.
    const world = (railyards: Record<string, string>) =>
      ready({
        load: null,
        commodity: 'machinery',
        track: { 'Boston-New York': ['0'], 'Philadelphia-Washington': ['1'] },
        board: { engines: { '0': ['Boston', null], '1': ['Philadelphia', null] }, railyards },
      });
    expect(isFinalTurn(world({}))).toBe(false);
    expect(isFinalTurn(world({ '1': 'Philadelphia' }))).toBe(true);
  });

  test('counts a Roundhouse relay that neither engine could deliver alone', () => {
    // Raleigh to Washington is two segments; the loaded John Bull goes one, and the other takes it on.
    const world = (upgrades: Record<string, 'roundhouse'[]>) =>
      ready({
        board: {
          engineTypes: { '0': ['john-bull', null], '1': ['john-bull', 'john-bull'] },
          engines: { '0': ['Boston', null], '1': ['Raleigh', 'Norfolk'] },
          upgrades,
        },
      });
    expect(isFinalTurn(world({}))).toBe(false);
    expect(isFinalTurn(world({ '1': ['roundhouse'] }))).toBe(true);
  });

  test('counts the delivery whatever the rival owes', () => {
    expect(isFinalTurn(ready({ rival: { debt: 300000 } }))).toBe(true);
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

  test('a Hub’s surcharge counts in the way to a Challenger', () => {
    const player = { name: 'Avery', activeCities: ['Boston'], hubCity: 'Boston' };
    const world = late(enough - 3, {
      players: { '0': player, '1': { name: 'Ben', activeCities: ['Norfolk'] } },
      board: { engineTypes: { '0': ['pacific', null] } },
    });
    // Mikado for $13,000, then a Challenger for $24,000: $19,000 and $5,000 to skip the Mountain.
    const toMikado = (funds: number) =>
      tieInvestments(world, params(world), funds).filter((i) => i.action.type === 'buyEngine' && i.action.engine === 'mikado');
    expect(toMikado(36000)).toEqual([]);
    expect(toMikado(37000)).toHaveLength(1);
  });

  test('a loan for ties covers the track money that buying them must leave', () => {
    // The railroad costs $4,000, which the bot has, but not on top of its next track.
    const world = push({
      turnState: { actions: ['buildTrack'] },
      board: { engineTypes: { '0': ['pacific', null] }, engines: { '0': ['Philadelphia', null] }, cargo: { '0': ['machinery', null] } },
      contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Washington' }],
      bot: { cash: 5000 },
    });
    const { action } = heuristicPolicy(world, createRng(1));
    expect(action.type).toBe('borrow');
    const loan = action.type === 'borrow' ? action.amount : 0;
    expect(world.bot.cash + loan).toBeGreaterThanOrEqual(4000 + trackCost(world, 'Philadelphia-Washington'));
  });

  test('takes the largest loan it can for ties, even if the debt service it adds leaves less than the usual cushion', () => {
    const low = { ...weights, debtTolerance: 0.17 };
    const limit = params(push({ bot: { weights: low } })).maxDebt + PUSH_DEBT;
    const debt = limit - 5000;
    expect(serviceOn(limit) - serviceOn(debt)).toBe(1000);
    // Nothing left after the round's debt service. The last $5,000 it may borrow nets $4,000: the
    // railroad's price, but not the cushion too.
    const world = push({ turnState: { actions: ['runTrains'], enginesRun: [0] }, bot: { cash: serviceOn(debt), debt, weights: low } });
    expect(heuristicPolicy(world, createRng(1)).action).toEqual({ type: 'borrow', amount: 5000 });
  });

  test('has room past the usual limit to borrow for ties, on top of the emergency room', () => {
    expect(emergencyDebt(push())).toBe(PUSH_DEBT + EMERGENCY_DEBT);
    expect(emergencyDebt(late(1))).toBe(EMERGENCY_DEBT);
  });

  test('an opening loan past its limit leaves a bot the push’s room to borrow for ties', () => {
    const at = (debt: number, openingDebt: number) => {
      const routes = ['Boston-Syracuse', 'Syracuse-Toronto', 'Detroit-Toronto', 'Chicago-Detroit'].map((key) => ({ key, addedInRound: 0 }));
      const world = push({
        independentRailroads: { 'The Long Line': { name: 'The Long Line', routes } },
        turnState: { actions: ['runTrains'], enginesRun: [0] },
        // $2,000, once this round's debt service is paid on the debt it would then have.
        bot: { cash: 2000 + serviceOn(debt + 20000), debt, openingDebt, weights: { ...weights, debtTolerance: 0 } },
      });
      const { action } = heuristicPolicy(world, createRng(1));
      return action.type === 'borrow' ? action.amount : 0;
    };
    expect(at(10000, 10000)).toBe(20000);
    expect(at(25000, 25000)).toBe(20000);
    // Other debt past the limit does use it up.
    expect(at(25000, 0)).toBe(0);
  });

  test('borrows past the usual limit only for ties', () => {
    // At the limit with nothing for ties in reach: other purchases don't get the push's room.
    const world = push({ independentRailroads: {}, board: { engineTypes: { '0': ['american', null] } } });
    const limit = params(world).maxDebt;
    const { world: after } = playTurn({ ...world, bot: { ...world.bot, cash: serviceOn(limit), debt: limit } });
    expect(after.bot.debt).toBeLessThanOrEqual(limit);
  });

  test('acquiring a railroad that reaches the West Coast first earns the bonus', () => {
    const railroads = { Coastal: railroad('Phoenix-San Diego') } as BotWorld['independentRailroads'];
    const acquire = { type: 'acquireRailroad', name: 'Coastal' } as const;
    const track = { 'Phoenix-Santa Fe': ['0'] };
    const start = push({ independentRailroads: railroads, board: { track }, bot: { cash: 60000 } });
    expect(endTiesOf(start, acquire)).toBe(1 + 3); // the railroad's own tie, and the bonus
    const result = applyAction(start, acquire);
    if (!result.ok) throw new Error(result.error);
    expect(westCoastOpen(result.world)).toBe(false);
    const claimed = push({ independentRailroads: railroads, board: { track: { ...track, 'Los Angeles-San Diego': ['1'] } }, bot: { cash: 60000 } });
    expect(endTiesOf(claimed, acquire)).toBe(1);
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
