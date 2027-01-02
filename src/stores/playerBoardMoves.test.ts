/**
 * Moves that track the player board and money (docs/PLAYER_APP_REDESIGN_PLAN.md, Moves): cash
 * never goes negative, each move's rules are enforced, money changes reach this turn's ledger,
 * and Undo and End turn behave.
 */
import { beforeEach, describe, expect, test } from 'vitest';
import { generatePrivateContractOffers, moneyValue, railroadTieValue, type Contract } from '../Contract';
import {
  acquireIndependentRailroad,
  borrow,
  buyEngine,
  buyTrack,
  buyUpgrade,
  addContract,
  claimMarketContract,
  generateStartingContract,
  goFirstNextRound,
  independentRailroadPrice,
  payForTrack,
  repay,
  replacePrivateContract,
  setCargo,
  setPlayerBoard,
  toggleContractFulfilled,
} from './gameActions';
import { undoStateFor, useGameStore, type PlayerProps } from './gameStore';
import { endTurn } from './events';
import { hasActionFor } from '../rules/turnActions';
import { deserializeState, serializeState } from '../utils/stateSerialization';
import { contractTies } from '../utils/ties';
import type { GameContext, GameState } from './gameStore';

const me = (): PlayerProps => useGameStore.getState().G.players.find(([id]) => id === '0')![1];
const them = (): PlayerProps => useGameStore.getState().G.players.find(([id]) => id === '1')![1];
const ledger = () => useGameStore.getState().G.turnLedger;

/** Player 0's turn in play with starting cities; `board` changes player 0's props. Snapshot taken. */
function setUp(board: Partial<PlayerProps> = {}, other: Partial<PlayerProps> = {}) {
  useGameStore.getState().resetState(2);
  useGameStore.setState((s) => ({
    G: {
      ...s.G,
      players: s.G.players.map(([id, p]) => [
        id,
        id === '0'
          ? { ...p, activeCities: ['Boston', 'Portland ME'], ...board }
          : { ...p, activeCities: ['Norfolk', 'Raleigh'], ...other },
      ]),
    },
    ctx: { ...s.ctx, phase: 'play' },
  }));
  const { G, ctx } = useGameStore.getState();
  useGameStore.getState().setTurnStartSnapshot({ G, ctx });
}

/** Adds an unfulfilled contract held by player 0. */
function holdContract(contract: Partial<Contract>): Contract {
  const c: Contract = {
    id: 'k1',
    commodity: 'coal',
    destinationKey: 'Boston',
    type: 'private',
    fulfilled: false,
    playerID: '0',
    creationTime: 0,
    turnsHeld: 0,
    ...contract,
  };
  useGameStore.setState((s) => ({ G: { ...s.G, contracts: [c, ...s.G.contracts] } }));
  return c;
}

beforeEach(() => setUp());

describe('borrowing and repaying', () => {
  test('borrowing adds to cash and debt in $5,000 steps, up to $25,000', () => {
    expect(borrow(25000)).toBe(true);
    expect(me()).toMatchObject({ cash: 35000, debt: 25000 });
    expect(ledger()).toEqual({ playerID: '0', entries: [{ label: 'Borrowed', amount: 25000 }] });
    expect(borrow(30000)).toBe(false);
    expect(borrow(2500)).toBe(false);
    expect(borrow(0)).toBe(false);
    expect(borrow(-5000)).toBe(false);
  });

  test('repaying needs $20,000+ debt, never goes below $15,000, and needs the cash', () => {
    setUp({ debt: 15000, cash: 20000 });
    expect(repay(5000)).toBe(false);
    setUp({ debt: 25000, cash: 20000 });
    expect(repay(15000)).toBe(false);
    expect(repay(10000)).toBe(true);
    expect(me()).toMatchObject({ cash: 10000, debt: 15000 });
    setUp({ debt: 20000, cash: 4000 });
    expect(repay(5000)).toBe(false);
    setUp({ debt: 60000, cash: 40000 });
    expect(repay(30000)).toBe(false);
    expect(repay(12000)).toBe(false);
    expect(repay(25000)).toBe(true);
    expect(me()).toMatchObject({ cash: 15000, debt: 35000 });
  });
});

describe('paying for track', () => {
  test('takes a typed amount in $1,000 units, never more than the cash', () => {
    expect(payForTrack(7000)).toBe(true);
    expect(me().cash).toBe(3000);
    expect(payForTrack(4000)).toBe(false);
    expect(payForTrack(1500)).toBe(false);
    expect(me().cash).toBe(3000);
    expect(ledger()?.entries).toEqual([{ label: 'Paid for track', amount: -7000 }]);
  });
});

describe('buying track', () => {
  const start = ['Boston-Portland ME'];

  test('charges for the segments, records them in the order built, and logs one line', () => {
    setUp({ track: start, cash: 20000 }, { track: ['Boston-New York'] });
    // Boston – New York is parallel to the other player's: $3,000 + $1,000.
    expect(buyTrack(['New York-Philadelphia', 'Boston-New York'])).toBe(true);
    expect(me().track).toEqual(['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia']);
    expect(me().cash).toBe(14000);
    expect(ledger()?.entries).toEqual([{ label: 'Paid for track', amount: -6000 }]);
    expect(them().track).toEqual(['Boston-New York']);
  });

  test("doesn't add active cities", () => {
    setUp({ track: start });
    expect(buyTrack(['Boston-New York'])).toBe(true);
    expect(me().activeCities).toEqual(['Boston', 'Portland ME']);
  });

  test('refuses what it costs more than the cash, or the rules refuse, changing nothing', () => {
    setUp({ track: start, cash: 2000 });
    expect(buyTrack(['Boston-New York'])).toBe(false);
    setUp({ track: start, cash: 50000 });
    expect(buyTrack([])).toBe(false);
    expect(buyTrack(['New York-Philadelphia'])).toBe(false);
    expect(buyTrack(['Boston-New York', 'Boston-Syracuse', 'Portland ME-Quebec City'])).toBe(false);
    expect(me()).toMatchObject({ cash: 50000, track: start });
    expect(ledger()).toBeUndefined();
  });

  test('builds 3 with an Employment Office, and again in the same turn', () => {
    setUp({ track: start, cash: 50000, upgrades: ['employment-office'] });
    expect(buyTrack(['Boston-New York', 'Boston-Syracuse', 'Portland ME-Quebec City'])).toBe(true);
    expect(buyTrack(['New York-Philadelphia'])).toBe(true);
    expect(me().track).toHaveLength(5);
  });

  test("refuses an independent railroad's segment until the player acquires it", () => {
    setUp({ track: start, cash: 50000 });
    useGameStore.setState((s) => ({
      G: {
        ...s.G,
        independentRailroads: {
          'Test Line': {
            name: 'Test Line',
            routes: ['Boston-New York', 'New York-Philadelphia'].map((key) => ({ key, addedInRound: 0 })),
          },
        },
      },
    }));
    expect(buyTrack(['Boston-New York'])).toBe(false);
    expect(acquireIndependentRailroad('Test Line')).toBe(true);
    expect(me().track).toEqual([...start, 'Boston-New York', 'New York-Philadelphia']);
    expect(buyTrack(['Philadelphia-Washington'])).toBe(true);
    // Remembered apart from what was built
    expect(me().acquiredTrack).toEqual(['Boston-New York', 'New York-Philadelphia']);
    expect(setPlayerBoard('0', { track: [...start, 'New York-Philadelphia'] })).toBe(true);
    expect(me().acquiredTrack).toEqual(['New York-Philadelphia']);
    useGameStore.getState().undoCurrentTurn();
    expect(me().acquiredTrack).toBeUndefined();
  });

  test('Undo gives back the money and the track', () => {
    setUp({ track: start });
    expect(buyTrack(['Boston-New York'])).toBe(true);
    useGameStore.getState().undoCurrentTurn();
    expect(me()).toMatchObject({ cash: 10000, track: start });
  });

  test('games started before track was recorded refuse it, and stay unrecorded', () => {
    setUp({ track: undefined, cash: 50000 }, { track: undefined });
    expect(buyTrack(['Boston-New York'])).toBe(false);
    expect(setPlayerBoard('0', { track: start })).toBe(false);
    expect(payForTrack(3000)).toBe(true);
    expect(me().track).toBeUndefined();
  });

  test('the playtest fix-up can correct it', () => {
    setUp({ track: start });
    expect(setPlayerBoard('1', { track: ['Norfolk-Raleigh', 'nowhere'] })).toBe(true);
    expect(them().track).toEqual(['Norfolk-Raleigh']);
  });

  test('the playtest fix-up can correct active cities, but not remove them all', () => {
    setUp({}, { track: start });
    expect(setPlayerBoard('1', { activeCities: ['Atlanta', 'nowhere', 'Boston', 'Atlanta'] })).toBe(true);
    expect(them()).toMatchObject({ activeCities: ['Atlanta', 'Boston'], track: start });
    expect(setPlayerBoard('1', { activeCities: ['nowhere'] })).toBe(false);
    expect(them().activeCities).toEqual(['Atlanta', 'Boston']);
  });

  test('choosing starting cities records the starting segment', () => {
    useGameStore.getState().resetState(2);
    generateStartingContract(['New York', 'Philadelphia'], '0');
    expect(me()).toMatchObject({ activeCities: ['New York', 'Philadelphia'], track: ['New York-Philadelphia'] });
    expect(them().track).toEqual([]);
  });
});

describe('buying an engine', () => {
  test('trades in the engine on that token for half its price', () => {
    expect(buyEngine(0, 'american')).toBe(true);
    expect(me()).toMatchObject({ engines: ['american', null], cash: 5000 });
    expect(ledger()?.entries).toEqual([{ label: 'Bought 4-4-0 American, trading in 2-4-0 John Bull', amount: -5000 }]);
  });

  test('puts a new engine on an empty token, keeping each token’s cargo', () => {
    setUp({ engines: ['american', null], cargo: ['coal', null], cash: 20000 });
    expect(buyEngine(1, 'mogul')).toBe(true);
    expect(me()).toMatchObject({ engines: ['american', 'mogul'], cargo: ['coal', null], cash: 13000 });
    expect(buyEngine(0, 'consolidation')).toBe(true); // $10,000 less the American's $2,000
    expect(me()).toMatchObject({ engines: ['consolidation', 'mogul'], cargo: ['coal', null], cash: 5000 });
  });

  test('only one level up, or two with a Hub for $5,000 more', () => {
    setUp({ cash: 50000 });
    expect(buyEngine(0, 'mogul')).toBe(false);
    setUp({ cash: 50000, hubCity: 'Boston' });
    expect(buyEngine(0, 'mogul')).toBe(true);
    expect(me().cash).toBe(50000 - 7000 - 5000);
  });

  test('the lesser engine may jump past the best, but not past one level above it', () => {
    setUp({ engines: ['american', 'prairie'], cash: 50000 });
    expect(buyEngine(1, 'consolidation')).toBe(false); // not better than the Prairie it would replace
    expect(buyEngine(0, 'mikado')).toBe(false); // two above the best needs a Hub
    expect(buyEngine(0, 'pacific')).toBe(true); // $18,000 less the American's $2,000
    expect(me()).toMatchObject({ engines: ['pacific', 'prairie'], cash: 34000 });
  });

  test('refuses a second engine of the same type, except a Challenger', () => {
    setUp({ engines: ['american', 'prairie'], cash: 50000 });
    expect(buyEngine(0, 'prairie')).toBe(false); // as a trade-in
    setUp({ engines: ['american', null], cash: 50000 });
    expect(buyEngine(1, 'american')).toBe(false); // on the empty token
    expect(me()).toMatchObject({ engines: ['american', null], cash: 50000 });
    setUp({ engines: ['challenger', null], cash: 50000 });
    expect(buyEngine(1, 'challenger')).toBe(true);
    expect(me()).toMatchObject({ engines: ['challenger', 'challenger'], cash: 20000 });
  });

  test('an engine bought while owning a John Bull replaces it', () => {
    setUp({ cash: 50000 });
    expect(buyEngine(1, 'american')).toBe(false);
    expect(buyEngine(0, 'american')).toBe(true);
    expect(me()).toMatchObject({ engines: ['american', null], cash: 45000 });
    setUp({ cash: 50000, hubCity: 'Boston' });
    expect(buyEngine(1, 'mogul')).toBe(false);
  });

  test('refused without the cash', () => {
    setUp({ cash: 4000 });
    expect(buyEngine(0, 'american')).toBe(false);
    expect(me()).toMatchObject({ engines: ['john-bull', null], cash: 4000 });
  });

  test('the first Mogul on the table fills the market tableau', () => {
    const open = () => useGameStore.getState().G.contracts.filter((c) => c.type === 'market' && c.playerID === null);
    setUp({ engines: ['american', null], cash: 20000 });
    expect(buyEngine(1, 'mogul')).toBe(true);
    expect(open()).toHaveLength(3);

    setUp({ engines: ['american', null], cash: 20000 }, { engines: ['mogul', null] });
    expect(buyEngine(1, 'mogul')).toBe(true);
    expect(open()).toHaveLength(0);
  });
});

describe('buying an upgrade', () => {
  test('charges the price and records it once', () => {
    setUp({ cash: 30000 });
    expect(buyUpgrade('timetable')).toBe(true);
    expect(me()).toMatchObject({ upgrades: ['timetable'], cash: 15000 });
    expect(buyUpgrade('timetable')).toBe(false);
    expect(ledger()?.entries).toEqual([{ label: 'Bought Timetable', amount: -15000 }]);
  });

  test('a Railyard needs a city without another player\'s', () => {
    setUp({ cash: 10000 }, { upgrades: ['railyard'], railyardCity: 'Chicago' });
    expect(buyUpgrade('railyard')).toBe(false);
    expect(buyUpgrade('railyard', 'Atlantis')).toBe(false);
    expect(buyUpgrade('railyard', 'Chicago')).toBe(false);
    expect(buyUpgrade('railyard', 'Boston')).toBe(true);
    expect(me()).toMatchObject({ upgrades: ['railyard'], railyardCity: 'Boston', cash: 0 });
  });

  test('a playtest edit sets, changes and removes the Railyard city, which goes with the Railyard', () => {
    setUp({ upgrades: ['railyard'] });
    expect(me().railyardCity).toBeUndefined();
    setPlayerBoard('0', { railyardCity: 'Boston' });
    expect(me().railyardCity).toBe('Boston');
    setPlayerBoard('0', { railyardCity: null });
    expect(me().railyardCity).toBeUndefined();
    setPlayerBoard('0', { railyardCity: 'Boston' });
    setPlayerBoard('0', { upgrades: [] });
    expect(me().railyardCity).toBeUndefined();
  });

  test('refused without the cash', () => {
    expect(buyUpgrade('timetable')).toBe(false);
    expect(me()).toMatchObject({ upgrades: [], cash: 10000 });
  });

  test('the Service Yard opens once anyone owns a Consolidation', () => {
    setUp({ cash: 30000 });
    expect(buyUpgrade('service-yard')).toBe(false);
    setUp({ cash: 30000 }, { engines: ['consolidation', null] });
    expect(buyUpgrade('service-yard')).toBe(true);
  });

  test('a Hub needs a city no one else has, and joins the active cities', () => {
    setUp({ cash: 30000 }, { hubCity: 'Raleigh' });
    expect(buyUpgrade('hub')).toBe(false);
    expect(buyUpgrade('hub', 'Raleigh')).toBe(false);
    expect(buyUpgrade('hub', 'New York')).toBe(true);
    expect(me()).toMatchObject({ hubCity: 'New York', cash: 15000 });
    expect(me().activeCities).toEqual(['Boston', 'New York', 'Portland ME']);
    expect(ledger()?.entries).toEqual([{ label: 'Bought Hub (New York)', amount: -15000 }]);
  });

  test('a Regional Office needs a region no one else has', () => {
    setUp({ cash: 30000 }, { regionalOffice: 'SE' });
    expect(buyUpgrade('regional-office', 'SE')).toBe(false);
    expect(buyUpgrade('regional-office', 'XX')).toBe(false);
    expect(buyUpgrade('regional-office', 'NE')).toBe(true);
    expect(me()).toMatchObject({ regionalOffice: 'NE', cash: 10000 });
  });

  test('a Commodities Exchange needs a monopolizable commodity no one else holds', () => {
    const track = ['Des Moines-Kansas City', 'Des Moines-Minneapolis', 'Des Moines-Omaha', 'Fargo-Winnipeg'];
    setUp({ cash: 30000, track }, { exchangeCommodity: 'coal', upgrades: ['commodities-exchange'] });
    expect(buyUpgrade('commodities-exchange', 'steel')).toBe(false);
    expect(buyUpgrade('commodities-exchange', 'coal')).toBe(false);
    expect(buyUpgrade('commodities-exchange', 'grain')).toBe(true);
    expect(me()).toMatchObject({ exchangeCommodity: 'grain', upgrades: ['commodities-exchange'], cash: 10000 });
  });

  test('a Commodities Exchange needs every supplying city in the network, in a game that records track', () => {
    setUp({ cash: 30000, track: ['Des Moines-Kansas City', 'Des Moines-Minneapolis', 'Des Moines-Omaha'] });
    expect(buyUpgrade('commodities-exchange', 'grain')).toBe(false);
    expect(me()).toMatchObject({ exchangeCommodity: null, cash: 30000 });
    setUp({ cash: 30000, track: undefined });
    expect(buyUpgrade('commodities-exchange', 'grain')).toBe(true);
  });
});

describe('cargo', () => {
  test('records or clears cargo on a token with an engine', () => {
    expect(setCargo(0, 'machinery')).toBe(true);
    expect(me().cargo).toEqual(['machinery', null]);
    expect(setCargo(1, 'coal')).toBe(false);
    expect(setCargo(0, 'unobtainium')).toBe(false);
    expect(setCargo(0, null)).toBe(true);
    expect(me().cargo).toEqual([null, null]);
    expect(ledger()).toBeUndefined();
  });
});

describe('fulfilling a contract', () => {
  test('pays the contract value', () => {
    setUp({ debt: 10000 });
    const c = holdContract({ commodity: 'coal', destinationKey: 'Boston' });
    expect(toggleContractFulfilled(c.id)).toBe(true);
    const value = moneyValue(c);
    expect(me().cash).toBe(10000 + value);
    expect(ledger()?.entries).toEqual([{ label: 'Delivered coal to Boston', amount: value }]);
  });

  test("records an extra tie for the player's Commodities Exchange commodity, and for no other", () => {
    setUp({ upgrades: ['commodities-exchange'], exchangeCommodity: 'coal' });
    const coal = holdContract({ commodity: 'coal', destinationKey: 'Boston' });
    const wood = holdContract({ id: 'wood', commodity: 'wood', destinationKey: 'Chicago' });
    toggleContractFulfilled(coal.id);
    toggleContractFulfilled(wood.id);
    const { contracts } = useGameStore.getState().G;
    expect(contracts.find((c) => c.id === coal.id)).toMatchObject({ fulfilled: true, exchangeTies: 1 });
    expect(contracts.find((c) => c.id === wood.id)).not.toHaveProperty('exchangeTies');
    expect(contractTies(contracts, '0')).toBe(railroadTieValue(coal) + 1 + railroadTieValue(wood));
  });

  test("a delivery made before buying the Exchange doesn't gain a tie", () => {
    setUp({ cash: 30000, track: undefined });
    const coal = holdContract({ commodity: 'coal', destinationKey: 'Boston' });
    toggleContractFulfilled(coal.id);
    expect(buyUpgrade('commodities-exchange', 'coal')).toBe(true);
    expect(contractTies(useGameStore.getState().G.contracts, '0')).toBe(railroadTieValue(coal));
  });

  test('takes no debt service, wherever it goes and whatever the player owes', () => {
    setUp({ cash: 0, debt: 200000 });
    let cash = 0;
    for (const [i, destinationKey] of ['Chicago', 'Boise', 'Boston'].entries()) {
      const c = holdContract({ id: `k${i}`, commodity: 'coal', destinationKey });
      expect(toggleContractFulfilled(c.id)).toBe(true);
      cash += moneyValue(c);
      expect(me()).toMatchObject({ cash, debt: 200000, automaticLoans: 0 });
    }
    expect(ledger()?.entries.map((e) => e.label)).toEqual(['Delivered coal to Chicago', 'Delivered coal to Boise', 'Delivered coal to Boston']);
  });

  test('a Mountain or Challenger earns 1 1/3x (rounded down to $1,000), plus Upgraded Stations', () => {
    setUp({ engines: ['mountain', 'prairie'], upgrades: ['upgraded-stations'] });
    const c = holdContract({ commodity: 'coal', destinationKey: 'Boston' });
    const value = moneyValue(c);
    toggleContractFulfilled(c.id, 0);
    expect(me().cash).toBe(10000 + Math.floor((value * 4) / 3 / 1000) * 1000 + 3000);
  });

  test('without the delivering engine, the bonus applies only when both engines would earn it', () => {
    setUp({ engines: ['mountain', 'prairie'] });
    const c = holdContract({ commodity: 'coal', destinationKey: 'Boston' });
    toggleContractFulfilled(c.id);
    expect(me().cash).toBe(10000 + moneyValue(c));
    setUp({ engines: ['mountain', null] });
    const d = holdContract({ commodity: 'coal', destinationKey: 'Boston' });
    toggleContractFulfilled(d.id);
    expect(me().cash).toBe(10000 + Math.floor((moneyValue(d) * 4) / 3 / 1000) * 1000);
  });

  test('works whether or not cargo was recorded, and clears matching cargo', () => {
    setUp({ cargo: ['coal', null] });
    const c = holdContract({ commodity: 'coal', destinationKey: 'Boston' });
    expect(toggleContractFulfilled(c.id)).toBe(true);
    expect(me().cargo).toEqual([null, null]);
    expect(me().activeCities).toContain('Boston');
  });

  test('makes an already-active delivery city the current city, so the next offers skip it', () => {
    const c = holdContract({ commodity: 'coal', destinationKey: 'Boston' });
    expect(toggleContractFulfilled(c.id)).toBe(true);
    expect(me().activeCities).toEqual(['Portland ME', 'Boston']);
    const { G, ctx } = useGameStore.getState();
    for (let i = 0; i < 100; i++) {
      for (const offer of generatePrivateContractOffers(G, ctx)) {
        expect(offer.destinationKey).not.toBe('Boston');
      }
    }
  });
});

describe('independent railroads', () => {
  const erie = { Erie: { name: 'Erie', routes: [{ key: 'Boston-Syracuse', addedInRound: 0 }, { key: 'Buffalo-Syracuse', addedInRound: 1 }] } };

  test('cost $3,000 per route, and the player must afford it', () => {
    useGameStore.setState((s) => ({ G: { ...s.G, independentRailroads: erie } }));
    expect(independentRailroadPrice(useGameStore.getState().G, 'Erie')).toBe(6000);
    expect(acquireIndependentRailroad('Erie')).toBe(true);
    expect(me().cash).toBe(4000);
    expect(me().railroadsAcquired).toBe(1);
    expect(ledger()?.entries).toEqual([{ label: 'Acquired Erie', amount: -6000 }]);

    setUp({ cash: 5000 });
    useGameStore.setState((s) => ({ G: { ...s.G, independentRailroads: erie } }));
    expect(acquireIndependentRailroad('Erie')).toBe(false);
    expect(useGameStore.getState().G.independentRailroads).toHaveProperty('Erie');
    expect(me().railroadsAcquired).toBe(0);
  });

  test('cost $4,000 per route once anyone has delivered to the West', () => {
    useGameStore.setState((s) => ({ G: { ...s.G, independentRailroads: erie } }));
    holdContract({ commodity: 'coal', destinationKey: 'Boise', playerID: '1', fulfilled: true });
    expect(independentRailroadPrice(useGameStore.getState().G, 'Erie')).toBe(8000);
  });
});

describe('claiming a market contract', () => {
  const market = (id = 'm1') => holdContract({ id, type: 'market', playerID: null, commodity: 'coal', destinationKey: 'Boston' });

  test('needs a Mogul or better', () => {
    market();
    expect(claimMarketContract('m1')).toBe(false);
    setUp({ engines: ['mogul', null] });
    market();
    expect(claimMarketContract('m1')).toBe(true);
  });

  test('holds only one claimed contract at a time', () => {
    setUp({ engines: ['mogul', null] });
    market('m1');
    market('m2');
    expect(claimMarketContract('m1')).toBe(true);
    expect(claimMarketContract('m2')).toBe(false);
  });

  test('can record the commodity on an engine', () => {
    setUp({ engines: ['mogul', 'american'] });
    market();
    expect(claimMarketContract('m1', 1)).toBe(true);
    expect(me().cargo).toEqual([null, 'coal']);
  });
});

describe('the turn', () => {
  test('ending the turn clears the money log', () => {
    borrow(5000);
    expect(ledger()).toBeDefined();
    endTurn();
    expect(ledger()).toBeUndefined();
  });

  test('Undo restores money, engines and the money log', () => {
    borrow(5000);
    buyEngine(0, 'american');
    useGameStore.getState().undoCurrentTurn();
    expect(me()).toMatchObject({ cash: 10000, debt: 0, engines: ['john-bull', null] });
    expect(ledger()).toBeUndefined();
  });

  test('the money log belongs to the current player', () => {
    borrow(5000);
    expect(them().cash).toBe(10000);
    expect(ledger()?.playerID).toBe('0');
  });
});

describe('playtest fix-up', () => {
  test("sets any player's board, falling back to start values for anything invalid", () => {
    expect(setPlayerBoard('1', { cash: 3000, debt: 15000, engines: ['mogul', null], upgrades: ['timetable'] })).toBe(true);
    expect(them()).toMatchObject({ cash: 3000, debt: 15000, engines: ['mogul', null], upgrades: ['timetable'] });
    expect(setPlayerBoard('1', { debt: 7500 })).toBe(true);
    expect(them().debt).toBe(0);
    expect(setPlayerBoard('9', { cash: 1000 })).toBe(false);
  });
});


describe('replacePrivateContract', () => {
  const contracts = () => useGameStore.getState().G.contracts;

  test("swaps the player's private contract for the new one in a single change", () => {
    setUp();
    holdContract({ id: 'old' });
    holdContract({ id: 'market', type: 'market' });
    holdContract({ id: 'done', fulfilled: true });
    const before = contracts().length;
    expect(replacePrivateContract('0', 'wine', 'Boston')).toBe(true);
    const ids = contracts().map((c) => c.id);
    expect(ids).not.toContain('old');
    expect(ids).toEqual(expect.arrayContaining(['market', 'done']));
    expect(contracts()).toHaveLength(before);
    expect(contracts()[0]).toMatchObject({ commodity: 'wine', destinationKey: 'Boston', type: 'private', playerID: '0' });
  });

  test("is refused when it is not that player's turn", () => {
    setUp();
    holdContract({ id: 'old' });
    expect(replacePrivateContract('1', 'wine', 'Boston')).toBe(false);
    expect(contracts().map((c) => c.id)).toContain('old');
  });
});

describe('counting the turn\'s actions', () => {
  const actions = () => useGameStore.getState().G.turnActions;
  const taken = () => actions()?.map((a) => a.kind);

  test('each action counts, refused moves and cargo do not, and Undo and End turn reset the count', () => {
    expect(borrow(5000)).toBe(true);
    expect(repay(5000)).toBe(false);
    expect(setCargo(0, 'coal')).toBe(true);
    expect(taken()).toEqual(['borrow']);
    expect(goFirstNextRound()).toBe(true);
    expect(taken()).toEqual(['borrow', 'goFirstNextRound']);
    useGameStore.getState().undoCurrentTurn();
    expect(taken()).toBeUndefined();
    borrow(5000);
    endTurn();
    expect(taken()).toBeUndefined();
  });

  test('track, engines, upgrades, railroads and drawing a new contract each count', () => {
    setUp({ cash: 200000 });
    useGameStore.setState((s) => ({
      G: { ...s.G, independentRailroads: { Erie: { name: 'Erie', routes: [{ key: 'Buffalo-Cleveland', addedInRound: 0 }] } } },
    }));
    expect(payForTrack(4000)).toBe(true);
    expect(buyEngine(0, 'american')).toBe(true);
    expect(buyUpgrade('timetable')).toBe(true);
    expect(acquireIndependentRailroad('Erie')).toBe(true);
    expect(replacePrivateContract('0', 'coal', 'Boston')).toBe(true);
    expect(taken()).toEqual(['buildTrack', 'buyEngine', 'buyUpgrade', 'acquireRailroad', 'redrawPrivateContract']);
  });

  test('two deliveries are one Run Trains, which stays open after two actions', () => {
    holdContract({ id: 'k1' });
    holdContract({ id: 'k2', destinationKey: 'Portland ME' });
    expect(toggleContractFulfilled('k1')).toBe(true);
    borrow(5000);
    expect(hasActionFor(actions(), 'buyEngine')).toBe(false);
    expect(hasActionFor(actions(), 'runTrains')).toBe(true);
    expect(toggleContractFulfilled('k2')).toBe(true);
    expect(taken()).toEqual(['runTrains', 'borrow']);
    expect(hasActionFor([{ kind: 'borrow' }, { kind: 'buyEngine' }], 'runTrains')).toBe(false);
  });

  test('track bought or money borrowed in parts is one action, up to what one action allows', () => {
    setUp({ cash: 100000, track: ['Boston-New York'] }, { track: ['Norfolk-Raleigh'] });
    expect(buyTrack(['New York-Philadelphia'])).toBe(true);
    expect(buyTrack(['Philadelphia-Pittsburgh'])).toBe(true);
    expect(taken()).toEqual(['buildTrack']);
    expect(buyTrack(['Cleveland-Pittsburgh'])).toBe(true);
    expect(taken()).toEqual(['buildTrack', 'buildTrack']);

    setUp();
    borrow(5000);
    borrow(20000);
    expect(taken()).toEqual(['borrow']);
    borrow(5000);
    expect(taken()).toEqual(['borrow', 'borrow']);

    setUp({ cash: 100000 });
    payForTrack(2000);
    payForTrack(3000);
    expect(taken()).toEqual(['buildTrack']);
  });

  test('each entry says what was done and its cash change, in one entry for an action done in parts', () => {
    setUp({ cash: 100000 });
    payForTrack(2000);
    payForTrack(3000);
    borrow(5000);
    borrow(10000);
    buyEngine(0, 'american');
    replacePrivateContract('0', 'coal', 'Boston');
    expect(actions()).toEqual([
      { kind: 'buildTrack', used: 0, amount: -5000 },
      { kind: 'borrow', used: 15000, amount: 15000 },
      { kind: 'buyEngine', detail: expect.stringMatching(/, trading in .*John Bull/), amount: expect.any(Number) },
      { kind: 'redrawPrivateContract', contract: { commodity: 'coal', destinationKey: 'Boston' } },
    ]);
  });

  test('deliveries and the contract chosen after go under Run Trains', () => {
    setUp({ cash: 50000, debt: 20000 });
    addContract('wine', 'Boston', 'private');
    expect(actions()).toBeUndefined();
    holdContract({ id: 'k1' });
    holdContract({ id: 'k2', destinationKey: 'Portland ME' });
    toggleContractFulfilled('k1');
    addContract('wine', 'Boston', 'private');
    borrow(5000);
    toggleContractFulfilled('k2');
    expect(taken()).toEqual(['runTrains', 'borrow']);
    const lines = actions()![0].lines!;
    expect(lines.filter((l) => l.kind === 'delivery')).toHaveLength(2);
    expect(lines).toContainEqual({ kind: 'newContract', commodity: 'wine', destinationKey: 'Boston' });
    // Every dollar in the money log is in the list too.
    const sum = (amounts: (number | undefined)[]) => amounts.reduce<number>((total, a) => total + (a ?? 0), 0);
    expect(sum(lines.map((l) => ('amount' in l ? l.amount : 0))) + 5000).toBe(
      sum(useGameStore.getState().G.turnLedger!.entries.map((e) => e.amount))
    );
  });

  test('claiming a market contract is listed but not counted', () => {
    setUp({ engines: ['mogul', null] });
    holdContract({ id: 'm', type: 'market', playerID: null });
    borrow(5000);
    expect(claimMarketContract('m')).toBe(true);
    expect(taken()).toEqual(['borrow', 'claimMarketContract']);
    expect(hasActionFor(actions(), 'buyEngine')).toBe(true);
    goFirstNextRound();
    expect(hasActionFor(actions(), 'buyEngine')).toBe(false);
  });

  test('after a reload, Undo still goes back to the start of the turn and clears the count', () => {
    borrow(5000);
    goFirstNextRound();
    const { G, ctx } = useGameStore.getState();
    const saved = JSON.parse(JSON.stringify(serializeState({ ...G }, { ...ctx })));
    const loaded = deserializeState(saved) as unknown as { G: GameState; ctx: GameContext };
    useGameStore.getState().resetState(2);
    useGameStore.setState({ ...loaded, ...undoStateFor(loaded.G, loaded.ctx) });
    expect(useGameStore.getState().hasMovedThisTurn).toBe(true);
    expect(taken()).toHaveLength(2);

    useGameStore.getState().undoCurrentTurn();
    expect(me()).toMatchObject({ cash: 10000, debt: 0 });
    expect(taken()).toBeUndefined();
    expect(useGameStore.getState().G).not.toHaveProperty('turnStart');

    borrow(5000);
    endTurn();
    expect(useGameStore.getState().G).not.toHaveProperty('turnStart');
  });
});
