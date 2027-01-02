import { describe, expect, test } from 'vitest';
import { moneyValue } from '../../Contract';
import { applyBoardOp } from '../../board/boardOps';
import { applyAction, listActions, setOffers, type Action, type Effect } from './actions';
import type { BotWorld } from './world';
import { makeWorld } from './world.testHelper';

function apply(world: BotWorld, action: Action) {
  const result = applyAction(world, action);
  if (!result.ok) throw new Error(result.error);
  return result;
}

const moves = (effects: Effect[]) => effects.flatMap((e) => (e.kind === 'move' ? [e.move] : []));
const ops = (effects: Effect[]) => effects.flatMap((e) => (e.kind === 'boardOp' ? [e.op] : []));
const lines = (effects: Effect[]) => effects.flatMap((e) => (e.kind === 'narrate' ? [e.line] : []));
const types = (actions: Action[]) => [...new Set(actions.map((a) => a.type))].sort();

describe('turn order and phase', () => {
  test('nothing when it isn’t the bot’s turn', () => {
    const world = makeWorld({ currentPlayer: '1' });
    expect(listActions(world)).toEqual([]);
    expect(applyAction(world, { type: 'endTurn' })).toEqual({ ok: false, error: 'not this bot’s turn' });
  });

  test('setup: choose a starting pair no one else has a city of', () => {
    const world = makeWorld({ phase: 'setup', players: { '0': { activeCities: [] }, '1': { activeCities: ['New York', 'Philadelphia'] } } });
    const pairs = listActions(world).map((a) => (a.type === 'chooseStartingCities' ? a.pair.join('/') : a.type));
    expect(pairs).toEqual(['Montreal/Quebec City', 'Boston/Portland ME', 'Norfolk/Raleigh', 'Charleston/Savannah']);
    const { effects } = apply(world, { type: 'chooseStartingCities', pair: ['Boston', 'Portland ME'] });
    expect(moves(effects)).toEqual([{ name: 'generateStartingContract', args: [['Boston', 'Portland ME'], '0'] }]);
    expect(lines(effects)).toEqual(['Chose starting cities Boston & Portland ME with $10,000 starting cash']);
    expect(applyAction(world, { type: 'chooseStartingCities', pair: ['New York', 'Philadelphia'] }).ok).toBe(false);
  });

  test('setup: the pair sets the bot’s starting cash', () => {
    const world = makeWorld({ phase: 'setup', players: { '0': { activeCities: [] }, '1': { activeCities: [] }, '2': { activeCities: [] } } });
    const { effects, world: next } = apply(world, { type: 'chooseStartingCities', pair: ['Charleston', 'Savannah'] });
    expect(lines(effects)).toEqual(['Chose starting cities Charleston & Savannah with $13,000 starting cash']);
    expect(next.bot.cash).toBe(13000);
    expect(next.players.find(([id]) => id === '0')![1].cash).toBe(13000);
  });

  test('setup: a pair can start the bot below $10,000', () => {
    const world = makeWorld({ phase: 'setup', players: { '0': { activeCities: [] }, '1': { activeCities: [] }, '2': { activeCities: [] } } });
    const { effects, world: next } = apply(world, { type: 'chooseStartingCities', pair: ['Boston', 'Portland ME'] });
    expect(lines(effects)).toEqual(['Chose starting cities Boston & Portland ME with $7,000 starting cash']);
    expect(next.bot.cash).toBe(7000);
    expect(next.players.find(([id]) => id === '0')![1].cash).toBe(7000);
  });

  test('the starting engine is placed first, on a network city', () => {
    const world = makeWorld({ board: { engines: { '0': [null, null] } } });
    expect(types(listActions(world))).toEqual(['placeEngine']);
    const { effects, world: next } = apply(world, { type: 'placeEngine', slot: 0, city: 'Boston' });
    expect(ops(effects)).toEqual([{ type: 'moveEngine', playerID: '0', slot: 0, city: 'Boston' }]);
    expect(lines(effects)).toEqual(['Placed 2-4-0 John Bull in Boston']);
    expect(types(listActions(next))).toContain('runTrains');
  });

  test('two actions a turn, none repeated', () => {
    let world = makeWorld({ board: { engineTypes: { '0': ['american', 'american'] }, engines: { '0': ['Boston', 'New York'] } } });
    world = apply(world, { type: 'borrow', amount: 5000 }).world;
    expect(types(listActions(world))).not.toContain('borrow');
    expect(applyAction(world, { type: 'borrow', amount: 5000 }).ok).toBe(false);
    world = apply(world, { type: 'runTrains', runs: [{ slot: 0, path: ['Boston', 'Portland ME'], events: [] }] }).world;
    expect(listActions(world).filter((a) => a.type !== 'pickUp')).toEqual([{ type: 'endTurn' }]);
    expect(applyAction(world, { type: 'repay', amount: 5000 }).ok).toBe(false);
  });

  test('only the first line of a counted action is marked as a turn action', () => {
    const world = makeWorld({ board: { engineTypes: { '0': ['american', 'american'] }, engines: { '0': ['Boston', 'New York'] } } });
    const { effects } = apply(world, {
      type: 'runTrains',
      runs: [
        { slot: 0, path: ['Boston', 'Portland ME'], events: [] },
        { slot: 1, path: ['New York', 'Philadelphia'], events: [] },
      ],
    });
    expect(lines(effects)).toEqual(['→ Ran light engine Boston to Portland ME', 'Ran dark engine New York to Philadelphia']);
  });

  test('ending the turn', () => {
    const { effects } = apply(makeWorld(), { type: 'endTurn' });
    expect(moves(effects)).toEqual([{ name: 'endTurn', args: [] }]);
    expect(lines(effects)).toEqual([]);
  });

  test('never offers anything but known actions', () => {
    const world = makeWorld({ bot: { cash: 100000 }, contracts: [{ commodity: 'machinery', destinationKey: 'Philadelphia' }] });
    const known = ['acquireRailroad', 'borrow', 'buildTrack', 'buyEngine', 'buyUpgrade', 'endTurn', 'goFirstNextRound', 'pickUp', 'redrawPrivateContract', 'repay', 'runTrains'];
    expect(types(listActions(world)).every((t) => known.includes(t))).toBe(true);
  });
});

describe('go first next round', () => {
  test('takes it, makes the move, and narrates', () => {
    const { world, effects } = apply(makeWorld(), { type: 'goFirstNextRound' });
    expect(world.goFirstNextRound).toBe('0');
    expect(moves(effects)).toEqual([{ name: 'goFirstNextRound', args: [] }]);
    expect(lines(effects)).toEqual(['→ Will go first next round']);
  });

  test('is locked once another player took it this round', () => {
    const world: BotWorld = { ...makeWorld(), goFirstNextRound: '1' };
    expect(types(listActions(world))).not.toContain('goFirstNextRound');
    expect(applyAction(world, { type: 'goFirstNextRound' }).ok).toBe(false);
  });
});

describe('build track', () => {
  test('claims the routes, pays for them, and narrates', () => {
    const { world, effects } = apply(makeWorld(), { type: 'buildTrack', routes: ['Boston-Syracuse', 'Syracuse-Toronto'] });
    expect(ops(effects)).toEqual([
      { type: 'claimRoute', routeKey: 'Boston-Syracuse', playerID: '0' },
      { type: 'claimRoute', routeKey: 'Syracuse-Toronto', playerID: '0' },
    ]);
    expect(world.bot.cash).toBe(10000 - 5000);
    expect(world.board.track['Syracuse-Toronto']).toEqual(['0']);
    expect(lines(effects)).toEqual(['→ Built Boston–Syracuse & Syracuse–Toronto for $5,000']);
  });

  test('buys the segments themselves in a game that records track, and pays an amount in one that does not', () => {
    const build: Action = { type: 'buildTrack', routes: ['Boston-Syracuse', 'Syracuse-Toronto'] };
    expect(moves(apply(makeWorld(), build).effects)).toEqual([{ name: 'payForTrack', args: [5000] }]);

    const track = ['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia'];
    const recorded = makeWorld({ players: { '0': { activeCities: ['Boston', 'Portland ME'], track }, '1': { track: ['Norfolk-Raleigh'] } } });
    const { world, effects } = apply(recorded, build);
    expect(moves(effects)).toEqual([{ name: 'buyTrack', args: [['Boston-Syracuse', 'Syracuse-Toronto']] }]);
    expect(world.players[0][1].track).toEqual([...track, 'Boston-Syracuse', 'Syracuse-Toronto']);
  });

  test('refuses unconnected track, too many routes, and too little cash', () => {
    const world = makeWorld();
    expect(applyAction(world, { type: 'buildTrack', routes: ['Cleveland-Pittsburgh'] }).ok).toBe(false);
    expect(applyAction(world, { type: 'buildTrack', routes: ['Boston-Syracuse', 'Syracuse-Toronto', 'Montreal-Syracuse'] }).ok).toBe(false);
    expect(applyAction(makeWorld({ bot: { cash: 2000 } }), { type: 'buildTrack', routes: ['Boston-Syracuse'] }).ok).toBe(false);
  });

  test('listActions offers only affordable, connected combinations', () => {
    const builds = listActions(makeWorld({ bot: { cash: 3000 } })).filter((a) => a.type === 'buildTrack');
    expect(builds.length).toBeGreaterThan(0);
    expect(builds).toContainEqual({ type: 'buildTrack', routes: ['Boston-Syracuse'] });
    expect(builds).not.toContainEqual({ type: 'buildTrack', routes: ['New York-Syracuse'] }); // $6,000
  });
});

describe('buy an engine', () => {
  test('trading in keeps the city', () => {
    const { world, effects } = apply(makeWorld(), { type: 'buyEngine', engine: 'american', slot: 0 });
    expect(moves(effects)).toEqual([{ name: 'buyEngine', args: [0, 'american'] }]);
    expect(ops(effects)).toEqual([]);
    expect(world.bot.cash).toBe(5000);
    expect(lines(effects)).toEqual(['→ Bought 4-4-0 American for $5,000, trading in 2-4-0 John Bull']);
  });

  test('a second engine goes on a network city', () => {
    const base = makeWorld({ board: { engineTypes: { '0': ['american', null] } } });
    const { world, effects } = apply(base, { type: 'buyEngine', engine: 'mogul', slot: 1, city: 'New York' });
    expect(moves(effects)).toEqual([{ name: 'buyEngine', args: [1, 'mogul'] }]);
    expect(ops(effects)).toEqual([{ type: 'moveEngine', playerID: '0', slot: 1, city: 'New York' }]);
    expect(world.board.engines['0']).toEqual(['Boston', 'New York']);
    expect(applyAction(base, { type: 'buyEngine', engine: 'mogul', slot: 1, city: 'Chicago' }).ok).toBe(false);
  });

  test('the first Mogul on the table opens the market (the buyEngine move fills the tableau)', () => {
    const base = makeWorld({ board: { engineTypes: { '0': ['american', null] } } });
    const { effects } = apply(base, { type: 'buyEngine', engine: 'mogul', slot: 1, city: 'New York' });
    expect(moves(effects)).toEqual([{ name: 'buyEngine', args: [1, 'mogul'] }]);
    expect(lines(effects)).toContain('Opened market contracts');
  });

  test('a later Mogul does not fill the market tableau', () => {
    const base = makeWorld({ board: { engineTypes: { '0': ['american', null], '1': ['mogul', null] } } });
    const { effects } = apply(base, { type: 'buyEngine', engine: 'mogul', slot: 1, city: 'New York' });
    expect(lines(effects)).not.toContain('Opened market contracts');
    const cheaper = apply(makeWorld(), { type: 'buyEngine', engine: 'american', slot: 0 });
    expect(lines(cheaper.effects)).not.toContain('Opened market contracts');
  });

  test('an American must replace the John Bull', () => {
    const base = makeWorld();
    expect(applyAction(base, { type: 'buyEngine', engine: 'american', slot: 1, city: 'New York' }).ok).toBe(false);
    const { world } = apply(base, { type: 'buyEngine', engine: 'american', slot: 0 });
    expect(world.board.engineTypes['0']).toEqual(['american', null]);
  });

  test('a new engine can pick up where it is placed, and a new Mogul can claim a market contract', () => {
    const world = makeWorld({
      board: { engineTypes: { '0': ['american', null] } },
      contracts: [{ id: 'm1', type: 'market', playerID: null, commodity: 'imports', destinationKey: 'Boston' }],
    });
    const bought = apply(world, { type: 'buyEngine', engine: 'mogul', slot: 1, city: 'New York' }).world;
    const pickUp: Action = { type: 'pickUp', slot: 1, commodity: 'imports', claim: 'm1' };
    expect(listActions(bought)).toContainEqual(pickUp);
    const { world: next, effects } = apply(bought, pickUp);
    expect(moves(effects)).toEqual([
      { name: 'claimMarketContract', args: ['m1'] },
      { name: 'setCargo', args: [1, 'imports'] },
    ]);
    expect(ops(effects)).toEqual([]);
    expect(next.board.cargo['0']).toEqual([null, 'imports']);
    expect(next.turnState.actions).toEqual(['buyEngine']);
    expect(lines(effects)).toEqual([
      'Picked up imports in New York with dark engine, claiming market contract: imports to Boston',
    ]);
  });
});

describe('picking up', () => {
  test('free, any time, even with no actions left', () => {
    let world = makeWorld({ board: { engines: { '0': ['New York', null] } } });
    world = apply(world, { type: 'borrow', amount: 5000 }).world;
    world = apply(world, { type: 'buildTrack', routes: ['Boston-Syracuse'] }).world;
    expect(listActions(world)).toEqual([
      { type: 'pickUp', slot: 0, commodity: 'imports' },
      { type: 'pickUp', slot: 0, commodity: 'tourists' },
      { type: 'endTurn' },
    ]);
    const { world: next, effects } = apply(world, { type: 'pickUp', slot: 0, commodity: 'tourists' });
    expect(next.board.cargo['0']).toEqual(['tourists', null]);
    expect(lines(effects)).toEqual(['Picked up tourists in New York with light engine']);
  });

  test('a stopped engine picks up after it has run', () => {
    let world = makeWorld();
    world = apply(world, { type: 'runTrains', runs: [{ slot: 0, path: ['Boston', 'New York'], events: [] }] }).world;
    expect(listActions(world)).toContainEqual({ type: 'pickUp', slot: 0, commodity: 'imports' });
  });

  test('not when loaded, not what the city doesn’t supply, and claims need a Mogul', () => {
    const loaded = makeWorld({ board: { cargo: { '0': ['wood', null] } } });
    expect(applyAction(loaded, { type: 'pickUp', slot: 0, commodity: 'machinery' }).ok).toBe(false);
    expect(applyAction(makeWorld(), { type: 'pickUp', slot: 0, commodity: 'coal' }).ok).toBe(false);
    const market = makeWorld({ contracts: [{ id: 'm2', type: 'market', playerID: null, commodity: 'machinery', destinationKey: 'Philadelphia' }] });
    expect(applyAction(market, { type: 'pickUp', slot: 0, commodity: 'machinery', claim: 'm2' }).ok).toBe(false);
  });
});

describe('independent railroads', () => {
  test('acquiring moves the railroad to the bot and tells the board who acquired it', () => {
    const world = makeWorld({
      independentRailroads: { Erie: { name: 'Erie', routes: [{ key: 'Boston-Syracuse', addedInRound: 0 }] } },
    });
    const { world: next, effects } = apply(world, { type: 'acquireRailroad', name: 'Erie' });
    expect(moves(effects)).toEqual([{ name: 'acquireIndependentRailroad', args: ['Erie'] }]);
    // The first brings the board's copy of the railroads up to date, in case Erie grew.
    expect(ops(effects)).toEqual([
      { type: 'reconcileIndependentRailroads', railroads: { Erie: ['Boston-Syracuse'] }, acquirers: {} },
      { type: 'reconcileIndependentRailroads', railroads: {}, acquirers: { Erie: '0' } },
    ]);
    const stale = { ...world.board, seenIndependentRailroads: { Erie: [] } };
    expect(ops(effects).reduce(applyBoardOp, stale).track['Boston-Syracuse']).toEqual(['0']);
    expect(next.board.track['Boston-Syracuse']).toEqual(['0']);
    expect(next.bot.cash).toBe(7000);
    expect(next.players.find(([id]) => id === '0')![1].railroadsAcquired).toBe(1);
    expect(lines(effects)).toEqual(['→ Acquired Erie for $3,000']);
  });
});

describe('money', () => {
  test('borrow and repay', () => {
    const borrowed = apply(makeWorld({ bot: { debt: 15000 } }), { type: 'borrow', amount: 10000 });
    expect(borrowed.world.bot).toMatchObject({ cash: 20000, debt: 25000 });
    expect(moves(borrowed.effects)).toEqual([{ name: 'borrow', args: [10000] }]);
    expect(lines(borrowed.effects)).toEqual(['→ Borrowed $10,000']);
    const repaid = apply(makeWorld({ bot: { debt: 25000 } }), { type: 'repay', amount: 10000 });
    expect(repaid.world.bot).toMatchObject({ cash: 0, debt: 15000 });
    expect(moves(repaid.effects)).toEqual([{ name: 'repay', args: [10000] }]);
    expect(applyAction(makeWorld({ bot: { debt: 15000 } }), { type: 'repay', amount: 5000 }).ok).toBe(false);
  });
});

describe('upgrades', () => {
  const rich = { bot: { cash: 50000 } };

  test('a Hub is bought in the app', () => {
    const { world, effects } = apply(makeWorld(rich), { type: 'buyUpgrade', upgrade: 'hub', city: 'New York' });
    expect(moves(effects)).toEqual([{ name: 'buyUpgrade', args: ['hub', 'New York'] }]);
    expect(world.bot.cash).toBe(35000);
    expect(lines(effects)).toEqual(['→ Bought Hub in New York for $15,000']);
  });

  test('a Railyard is bought in the app with its city, which the board reads from there', () => {
    const { effects, world } = apply(makeWorld(rich), { type: 'buyUpgrade', upgrade: 'railyard', city: 'Boston' });
    expect(moves(effects)).toEqual([{ name: 'buyUpgrade', args: ['railyard', 'Boston'] }]);
    expect(ops(effects)).toEqual([]);
    expect(world.board.railyards['0']).toBe('Boston');
  });

  test('other upgrades are bought in the app', () => {
    const { world, effects } = apply(makeWorld(rich), { type: 'buyUpgrade', upgrade: 'timetable' });
    expect(moves(effects)).toEqual([{ name: 'buyUpgrade', args: ['timetable'] }]);
    expect(ops(effects)).toEqual([]);
    expect(world.board.upgrades['0']).toEqual(['timetable']);
    expect(lines(effects)).toEqual(['→ Bought Timetable for $15,000']);
  });

  test('a Regional Office is bought in the app', () => {
    const track = { 'Boston-Portland ME': ['0'], 'Boston-New York': ['0'], 'New York-Philadelphia': ['0'], 'Boston-Syracuse': ['0'] };
    const { effects } = apply(makeWorld({ ...rich, board: { track } }), { type: 'buyUpgrade', upgrade: 'regional-office', region: 'NE' });
    expect(moves(effects)).toEqual([{ name: 'buyUpgrade', args: ['regional-office', 'NE'] }]);
    expect(lines(effects)).toEqual(['→ Bought Regional Office in Northeast for $20,000']);
  });

  test('refused when not open to the bot', () => {
    expect(applyAction(makeWorld(rich), { type: 'buyUpgrade', upgrade: 'service-yard' }).ok).toBe(false);
    expect(applyAction(makeWorld(), { type: 'buyUpgrade', upgrade: 'timetable' }).ok).toBe(false);
  });
});

describe('running trains and contracts', () => {
  const deliverWorld = (bot = {}) =>
    makeWorld({
      board: { engineTypes: { '0': ['american', null] } },
      contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'Philadelphia' }],
      bot,
    });
  const delivery: Action = {
    type: 'runTrains',
    runs: [
      {
        slot: 0,
        path: ['Boston', 'New York', 'Philadelphia'],
        events: [
          { at: 0, kind: 'pickup', commodity: 'machinery' },
          { at: 2, kind: 'deliver', contractId: 'k1' },
        ],
      },
    ],
  };
  const value = moneyValue({ commodity: 'machinery', destinationKey: 'Philadelphia' });

  test('delivering a private contract pays, fulfills it, and asks for offers', () => {
    expect(listActions(deliverWorld())).toContainEqual(delivery);
    const { world, effects } = apply(deliverWorld(), delivery);
    expect(moves(effects)).toEqual([{ name: 'toggleContractFulfilled', args: ['k1', 0] }]);
    expect(effects.some((e) => e.kind === 'requestOffers')).toBe(true);
    expect(ops(effects)).toEqual([{ type: 'moveEngine', playerID: '0', slot: 0, city: 'Philadelphia' }]);
    expect(world.bot.cash).toBe(10000 + value);
    expect(world.bot.deliveries).toEqual({ machinery: 1 });
    expect(lines(effects)).toEqual([
      `→ Ran light engine Boston to Philadelphia, picked up machinery in Boston & delivered machinery to Philadelphia for $${value.toLocaleString('en-US')}`,
    ]);

    // Nothing else until the runner fetches offers; then only the offers.
    expect(listActions(world)).toEqual([]);
    const offered = setOffers(world, [{ commodity: 'coal', destinationKey: 'Boston' }, { commodity: 'wood', destinationKey: 'New York' }]);
    expect(types(listActions(offered))).toEqual(['choosePrivateContract']);
    const chosen = apply(offered, { type: 'choosePrivateContract', offer: { commodity: 'wood', destinationKey: 'New York' } });
    expect(moves(chosen.effects)).toEqual([{ name: 'addContract', args: ['wood', 'New York', 'private'] }]);
    expect(lines(chosen.effects)).toEqual(['Chose private contract, discarding coal to Boston']);
    expect(types(listActions(chosen.world))).toContain('endTurn');
  });

  test("delivering the bot's Exchange commodity records the extra tie, as the move does", () => {
    const before = deliverWorld({ exchangeCommodity: 'machinery' });
    expect(apply(before, delivery).world.contracts.find((c) => c.id === 'k1')).not.toHaveProperty('exchangeTies');
    before.board.upgrades['0'] = ['commodities-exchange'];
    expect(apply(before, delivery).world.contracts.find((c) => c.id === 'k1')).toMatchObject({ fulfilled: true, exchangeTies: 1 });
  });

  test('a delivery pays in full whatever the bot owes, as debt service is charged at the end of the round', () => {
    const world = { ...deliverWorld({ cash: 0, debt: 200000 }), round: 9 };
    expect(listActions(world)).toContainEqual(delivery);
    const result = apply(world, delivery);
    expect(result.world.bot).toMatchObject({ cash: value, debt: 200000 });
    expect(lines(result.effects).join()).not.toContain('debt service');
  });

  test('picking up for a market contract claims it', () => {
    const world = makeWorld({
      board: { engineTypes: { '0': ['mogul', null] }, engines: { '0': ['New York', null] } },
      contracts: [{ id: 'm1', type: 'market', playerID: null, commodity: 'imports', destinationKey: 'Boston' }],
    });
    const action: Action = {
      type: 'runTrains',
      runs: [{ slot: 0, path: ['New York', 'Boston'], events: [{ at: 0, kind: 'pickup', commodity: 'imports', claim: 'm1' }, { at: 1, kind: 'deliver', contractId: 'm1' }] }],
    };
    const { world: next, effects } = apply(world, action);
    expect(moves(effects)).toEqual([
      { name: 'claimMarketContract', args: ['m1'] },
      { name: 'toggleContractFulfilled', args: ['m1', 0] },
    ]);
    expect(effects.some((e) => e.kind === 'requestOffers')).toBe(false);
    expect(next.contracts.find((c) => c.id === 'm1')).toMatchObject({ playerID: '0', fulfilled: true });
  });

  test('with a Timetable, delivering and then picking up the same commodity still records the new load', () => {
    const world = makeWorld({
      board: {
        engineTypes: { '0': ['american', null] },
        engines: { '0': ['New York', null] },
        cargo: { '0': ['machinery', null] },
        upgrades: { '0': ['timetable'] },
      },
      contracts: [{ id: 'k1', commodity: 'machinery', destinationKey: 'New York' }],
    });
    const { world: next, effects } = apply(world, {
      type: 'runTrains',
      runs: [
        {
          slot: 0,
          path: ['New York', 'Boston'],
          events: [
            { at: 0, kind: 'deliver', contractId: 'k1' },
            { at: 1, kind: 'pickup', commodity: 'machinery' },
          ],
        },
      ],
    });
    // The delivery move clears the cargo in G, so the final load is written even though it matches the first.
    expect(moves(effects)).toEqual([
      { name: 'toggleContractFulfilled', args: ['k1', 0] },
      { name: 'setCargo', args: [0, 'machinery'] },
    ]);
    expect(next.board.cargo['0']).toEqual(['machinery', null]);
  });

  test('refuses moving off own track, too far, or delivering mid-path without a Timetable', () => {
    const world = deliverWorld();
    const run = (path: string[], events: never[] = []) => applyAction(world, { type: 'runTrains', runs: [{ slot: 0, path, events }] });
    expect(run(['Boston', 'Syracuse']).ok).toBe(false);
    expect(run(['Boston', 'New York', 'Philadelphia', 'New York']).ok).toBe(false);
  });

  test('a Roundhouse hands the commodity over and the second engine delivers', () => {
    const world = makeWorld({
      board: {
        engineTypes: { '0': ['john-bull', 'american'] },
        engines: { '0': ['Portland ME', 'New York'] },
        cargo: { '0': ['wood', null] },
        upgrades: { '0': ['roundhouse'] },
      },
      contracts: [{ id: 'k3', commodity: 'wood', destinationKey: 'Philadelphia' }],
    });
    const action = listActions(world).find((a) => a.type === 'runTrains' && a.roundhouse);
    expect(action).toBeDefined();
    const { world: next, effects } = apply(world, action!);
    expect(next.board.engines['0']).toEqual(['Boston', 'Philadelphia']);
    expect(next.board.cargo['0']).toEqual([null, null]);
    expect(next.contracts.find((c) => c.id === 'k3')!.fulfilled).toBe(true);
    expect(next.turnState.enginesRun.sort()).toEqual([0, 1]);
    expect(lines(effects)).toContain('Used Roundhouse to hand wood to dark engine in Boston');
  });

  test('Run Trains once a turn: after one, the engine that didn’t run can’t run, and no relay is offered', () => {
    let world = makeWorld({
      board: {
        engineTypes: { '0': ['john-bull', 'american'] },
        engines: { '0': ['Portland ME', 'New York'] },
        cargo: { '0': ['wood', null] },
        upgrades: { '0': ['roundhouse'] },
      },
      contracts: [{ id: 'k3', commodity: 'wood', destinationKey: 'Philadelphia' }],
    });
    world = apply(world, { type: 'runTrains', runs: [{ slot: 1, path: ['New York', 'Boston'], events: [] }] }).world;
    expect(world.turnState.actions).toEqual(['runTrains']);
    expect(listActions(world).filter((a) => a.type === 'runTrains')).toEqual([]);
    expect(types(listActions(world))).toContain('buildTrack');
    const second = applyAction(world, { type: 'runTrains', runs: [{ slot: 0, path: ['Portland ME', 'Boston'], events: [] }] });
    expect(second).toEqual({ ok: false, error: 'already did runTrains this turn' });
    const relay = applyAction(world, {
      type: 'runTrains',
      runs: [
        { slot: 0, path: ['Portland ME', 'Boston'], events: [] },
        { slot: 1, path: ['Boston', 'New York', 'Philadelphia'], events: [{ at: 2, kind: 'deliver', contractId: 'k3' }] },
      ],
      roundhouse: { approach: ['Boston'] },
    });
    expect(relay).toEqual({ ok: false, error: 'already did runTrains this turn' });
  });

  /** Light John Bull loaded with wood in Portland ME; dark American empty in Norfolk, 5 routes away; wood wanted in Montreal. */
  function longRelayWorld() {
    return makeWorld({
      board: {
        track: {
          'Montreal-Quebec City': ['0'],
          'Portland ME-Quebec City': ['0'],
          'Boston-Portland ME': ['0'],
          'Boston-New York': ['0'],
          'New York-Philadelphia': ['0'],
          'Philadelphia-Washington': ['0'],
          'Norfolk-Washington': ['0'],
        },
        engineTypes: { '0': ['john-bull', 'american'] },
        engines: { '0': ['Portland ME', 'Norfolk'] },
        cargo: { '0': ['wood', null] },
        upgrades: { '0': ['roundhouse'] },
      },
      contracts: [{ id: 'k4', commodity: 'wood', destinationKey: 'Montreal' }],
    });
  }
  const approachToPortland = ['Norfolk', 'Washington', 'Philadelphia', 'New York', 'Boston', 'Portland ME'];

  test('a Roundhouse meeting move may be longer than 4 routes', () => {
    const world = longRelayWorld();
    const { world: next, effects } = apply(world, {
      type: 'runTrains',
      runs: [
        { slot: 0, path: ['Portland ME', 'Quebec City'], events: [] },
        { slot: 1, path: ['Quebec City', 'Montreal'], events: [{ at: 1, kind: 'deliver', contractId: 'k4' }] },
      ],
      roundhouse: { approach: [...approachToPortland, 'Quebec City'] },
    });
    expect(next.contracts.find((c) => c.id === 'k4')!.fulfilled).toBe(true);
    expect(next.board.engines['0']).toEqual(['Quebec City', 'Montreal']);
    expect(lines(effects)).toContain('Used Roundhouse to hand wood to dark engine in Quebec City');
    expect(listActions(world).some((a) => a.type === 'runTrains' && a.roundhouse && a.roundhouse.approach.length - 1 > 4)).toBe(true);
  });

  test('after a Roundhouse meeting move, the second engine still runs only its range', () => {
    const world = longRelayWorld();
    // The American (range 2) meets in Portland ME; Portland ME → Quebec City → Montreal is 2 routes, so it's fine.
    const relay = (receiverPath: string[]) =>
      applyAction(world, {
        type: 'runTrains',
        runs: [
          { slot: 0, path: ['Portland ME'], events: [] },
          { slot: 1, path: receiverPath, events: [{ at: receiverPath.length - 1, kind: 'deliver', contractId: 'k4' }] },
        ],
        roundhouse: { approach: approachToPortland },
      });
    expect(relay(['Portland ME', 'Quebec City', 'Montreal']).ok).toBe(true);
    // Meeting in Boston instead would leave Montreal 3 routes away: too far for the American.
    const tooFar = applyAction(world, {
      type: 'runTrains',
      runs: [
        { slot: 0, path: ['Portland ME', 'Boston'], events: [] },
        { slot: 1, path: ['Boston', 'Portland ME', 'Quebec City', 'Montreal'], events: [{ at: 3, kind: 'deliver', contractId: 'k4' }] },
      ],
      roundhouse: { approach: ['Norfolk', 'Washington', 'Philadelphia', 'New York', 'Boston'] },
    });
    expect(tooFar.ok).toBe(false);
    expect(!tooFar.ok && tooFar.error).toMatch(/American can't move that far/);
  });

  test('discard and redraw a private contract', () => {
    const world = makeWorld({ contracts: [{ id: 'k9', commodity: 'coal', destinationKey: 'Boston' }] });
    const { world: next, effects } = apply(world, { type: 'redrawPrivateContract', contractId: 'k9' });
    expect(moves(effects)).toEqual([{ name: 'deleteContract', args: ['k9'] }]);
    expect(effects.some((e) => e.kind === 'requestOffers')).toBe(true);
    expect(lines(effects)).toEqual(['→ Discarded private contract: coal to Boston']);
    expect(next.turnState.awaitingOffers).toBe(true);
  });
});
