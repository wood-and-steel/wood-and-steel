import { describe, test, expect, vi } from 'vitest';
import {
  type Contract,
  commodityDistanceFrom,
  generateMarketContract,
  leastServedPlayer,
  marketAccessDistance,
  moneyValue,
  newContract,
  generatePrivateContractSpec,
  generatePrivateContractOffers,
  generateStartingContract,
  fulfilledContractsNewestFirst,
} from './Contract';
import { cities, commodities } from './data';
import type { GameContext, GameState, PlayerProps, RegionCode } from './stores/gameStore';
import { startingPlayerBoard } from './stores/playerDefaults';
import { citiesConnectedTo } from './utils/graph';
import { STARTING_CITY_PAIRS } from './data/startingRoutes';
import { cheapestTrackCost } from './rules/track';

/** A seeded stand-in for Math.random (mulberry32): the same numbers in [0, 1) for the same seed. */
function seededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Minimal game context for contract tests; only currentPlayer matters. */
function makeCtx(currentPlayer: string): GameContext {
  return { phase: 'play', currentPlayer, numPlayers: 2, playOrder: ['0', '1'], playOrderPos: 0, turn: 1, round: 1 };
}

/** Minimal game state shape for contract tests (matches Contract's expected shape). */
function makeGameState(
  activeCities: string[],
  options: {
    currentPlayer?: string;
    contracts?: Contract[];
    regionalOffice?: RegionCode | null;
    hubCity?: string | null;
    exchangeCommodity?: string | null;
  } = {}
): {
  G: GameState;
  ctx: GameContext;
} {
  const {
    currentPlayer = '0',
    contracts = [],
    regionalOffice = null,
    hubCity = null,
    exchangeCommodity = null,
  } = options;
  const exchange: Partial<PlayerProps> = exchangeCommodity
    ? { exchangeCommodity, upgrades: ['commodities-exchange'] }
    : {};
  return {
    G: {
      contracts,
      independentRailroads: {},
      players: [
        ['0', { ...startingPlayerBoard(), name: 'P0', activeCities, hubCity, regionalOffice, ...exchange }],
        ['1', { ...startingPlayerBoard(), name: 'P1', activeCities: ['Chicago', 'Detroit'], hubCity: null, regionalOffice: null }],
      ],
    },
    ctx: makeCtx(currentPlayer),
  };
}

/** Build fulfilled contracts attributed to a player (any commodity/destination is fine for counting). */
function makeFulfilledContracts(playerID: string, count: number): Contract[] {
  const samples: Array<{ destinationKey: string; commodity: string }> = [
    { destinationKey: 'Chicago', commodity: 'coal' },
    { destinationKey: 'Boston', commodity: 'imports' },
    { destinationKey: 'Atlanta', commodity: 'machinery' },
    { destinationKey: 'Denver', commodity: 'grain' },
  ];
  return Array.from({ length: count }, (_, i) => {
    const sample = samples[i % samples.length];
    const contract = newContract(sample.destinationKey, sample.commodity, {
      type: i % 2 === 0 ? 'private' : 'market',
      fulfilled: true,
      playerID,
    });
    if (!contract) throw new Error('Failed to create fulfilled contract fixture');
    return contract;
  });
}

describe('generatePrivateContractSpec', () => {
  test('returns valid spec with commodity and destinationKey when given valid G and ctx', () => {
    const { G, ctx } = makeGameState(['New York', 'Philadelphia']);
    for (let i = 0; i < 30; i++) {
      const spec = generatePrivateContractSpec(G, ctx);
      if (!spec) continue;
      expect(spec).toHaveProperty('commodity');
      expect(spec).toHaveProperty('destinationKey');
      expect(commodities.has(spec.commodity)).toBe(true);
      expect(cities.has(spec.destinationKey)).toBe(true);
      const destCity = cities.get(spec.destinationKey);
      expect(destCity!.commodities.includes(spec.commodity)).toBe(false);
    }
  });

  test('returns undefined when player not found', () => {
    const { G, ctx } = makeGameState(['New York', 'Philadelphia']);
    ctx.currentPlayer = '99';
    const spec = generatePrivateContractSpec(G, ctx);
    expect(spec).toBeUndefined();
  });

  test('returns undefined when players array is empty', () => {
    const G = {
      contracts: [] as Contract[],
      players: [] as [string, PlayerProps][],
      independentRailroads: {},
    };
    const ctx = makeCtx('0');
    const spec = generatePrivateContractSpec(G, ctx);
    expect(spec).toBeUndefined();
  });

  test('can offer an active city (such as the hub) but never the current city', () => {
    // New York is the current city (last active city); the hub is on another active city.
    const { G, ctx } = makeGameState(['Philadelphia', 'Pittsburgh', 'New York'], { hubCity: 'Pittsburgh' });
    const destinations = new Set<string>();
    for (let i = 0; i < 300; i++) {
      const spec = generatePrivateContractSpec(G, ctx);
      if (spec) destinations.add(spec.destinationKey);
    }
    expect(destinations.has('Pittsburgh')).toBe(true);
    expect(destinations.has('New York')).toBe(false);
  });

  test('with fewer than 3 fulfilled contracts, can still generate specs worth less than $6000', () => {
    const { G, ctx } = makeGameState(['New York', 'Philadelphia'], {
      contracts: makeFulfilledContracts('0', 2),
    });
    let sawLowValue = false;
    for (let i = 0; i < 80; i++) {
      const spec = generatePrivateContractSpec(G, ctx);
      if (spec && moneyValue(spec) < 6000) {
        sawLowValue = true;
        break;
      }
    }
    expect(sawLowValue).toBe(true);
  });

  test('with 3+ fulfilled contracts, prefers specs worth at least $6000 when enough commodities qualify', () => {
    // Use a distant commodityRegion so many candidates are ≥ 2 segments from NE destinations
    // (ensuring the filtered pool has ≥ 2 commodities and the floor applies).
    const { G, ctx } = makeGameState(['New York', 'Philadelphia', 'Pittsburgh'], {
      contracts: makeFulfilledContracts('0', 3),
    });
    for (let i = 0; i < 40; i++) {
      const spec = generatePrivateContractSpec(G, ctx, 'SW');
      if (!spec) continue;
      expect(moneyValue(spec)).toBeGreaterThanOrEqual(6000);
    }
  });

  test('with 3+ fulfilled contracts, falls back to unfiltered list when fewer than 2 high-value commodities', () => {
    // Seattle's nearby commodity set is small; many destinations leave 0–1 commodities at distance ≥ 2.
    const { G, ctx } = makeGameState(['Seattle'], {
      contracts: makeFulfilledContracts('0', 3),
    });
    let gotSpec = false;
    let sawLowValue = false;
    for (let i = 0; i < 50; i++) {
      const spec = generatePrivateContractSpec(G, ctx);
      if (!spec) continue;
      gotSpec = true;
      if (moneyValue(spec) < 6000) {
        sawLowValue = true;
      }
    }
    expect(gotSpec).toBe(true);
    // Fallback must allow sub-$6k contracts rather than failing generation.
    expect(sawLowValue).toBe(true);
  });
});

describe('generatePrivateContractSpec monopolyCommodity', () => {
  // Pittsburgh produces coal, so coal is in the pool for any destination that doesn't produce it.
  const active = ['New York', 'Philadelphia', 'Pittsburgh'];
  const producesCoal = (cityKey: string) => cities.get(cityKey)!.commodities.includes('coal');

  test('fails when given both commodityRegion and monopolyCommodity', () => {
    const { G, ctx } = makeGameState(active);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(generatePrivateContractSpec(G, ctx, 'SW', 'coal')).toBeUndefined();
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  test('uses the monopoly commodity when the roll is under its monopolyChance', () => {
    const { G, ctx } = makeGameState(active);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const spec = generatePrivateContractSpec(G, ctx, undefined, 'coal');
      expect(spec).toBeDefined();
      if (!producesCoal(spec!.destinationKey)) expect(spec!.commodity).toBe('coal');
    } finally {
      random.mockRestore();
    }
  });

  test('never uses the monopoly commodity when the roll is at or over its monopolyChance', () => {
    const { G, ctx } = makeGameState(active);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    try {
      const spec = generatePrivateContractSpec(G, ctx, undefined, 'coal');
      expect(spec).toBeDefined();
      expect(spec!.commodity).not.toBe('coal');
    } finally {
      random.mockRestore();
    }
  });

  test('uses the monopoly commodity about monopolyChance of the time when it is in the pool', () => {
    const { G, ctx } = makeGameState(active);
    let eligible = 0;
    let coal = 0;
    for (let i = 0; i < 1000; i++) {
      const spec = generatePrivateContractSpec(G, ctx, undefined, 'coal');
      if (!spec || producesCoal(spec.destinationKey)) continue;
      eligible++;
      if (spec.commodity === 'coal') coal++;
    }
    // coal's monopolyChance is 0.6; the pool always holds coal here, so the share sits near it
    expect(coal / eligible).toBeGreaterThan(0.5);
    expect(coal / eligible).toBeLessThan(0.7);
  });
});

describe('generatePrivateContractOffers', () => {
  test('with a Commodities Exchange, the first offer can use the Exchange commodity', () => {
    const { G, ctx } = makeGameState(['New York', 'Philadelphia', 'Pittsburgh'], { exchangeCommodity: 'coal' });
    const random = vi.spyOn(Math, 'random').mockReturnValue(0);
    try {
      const offers = generatePrivateContractOffers(G, ctx);
      const first = offers[0];
      if (!cities.get(first.destinationKey)!.commodities.includes('coal')) expect(first.commodity).toBe('coal');
    } finally {
      random.mockRestore();
    }
  });

  test('with a Commodities Exchange, only the first offer gets the monopoly boost', () => {
    const { G, ctx } = makeGameState(['New York', 'Philadelphia', 'Pittsburgh'], { exchangeCommodity: 'coal' });
    // Seeded, so the test gives the same result every run (#95). The boost only applies when coal
    // can go to the offer's city, so the gap averages about 235 in 1,000 draws; without the boost,
    // or with it on every offer, it's about 0.
    const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(95));
    try {
      let firstCoal = 0;
      let secondCoal = 0;
      const runs = 1000;
      for (let i = 0; i < runs; i++) {
        const offers = generatePrivateContractOffers(G, ctx);
        if (offers[0]?.commodity === 'coal') firstCoal++;
        if (offers[1]?.commodity === 'coal') secondCoal++;
      }
      expect(firstCoal).toBeGreaterThan(secondCoal + runs / 10);
    } finally {
      random.mockRestore();
    }
  });

  test('returns array of specs, each with commodity and destinationKey', () => {
    const { G, ctx } = makeGameState(['New York', 'Philadelphia', 'Pittsburgh']);
    for (let i = 0; i < 20; i++) {
      const offers = generatePrivateContractOffers(G, ctx);
      expect(Array.isArray(offers)).toBe(true);
      offers.forEach((offer) => {
        expect(offer).toHaveProperty('commodity');
        expect(offer).toHaveProperty('destinationKey');
      });
    }
  });

  test('returns no duplicate offers (uniqueness by commodity|destinationKey)', () => {
    const { G, ctx } = makeGameState([
      'New York',
      'Philadelphia',
      'Pittsburgh',
      'Chicago',
      'Cincinnati',
    ]);
    for (let i = 0; i < 50; i++) {
      const offers = generatePrivateContractOffers(G, ctx);
      const keys = new Set(offers.map((o) => `${o.commodity}|${o.destinationKey}`));
      expect(keys.size).toBe(offers.length);
    }
  });

  test('returns exactly 2 offers', () => {
    const { G, ctx } = makeGameState(['New York', 'Philadelphia']);
    for (let i = 0; i < 20; i++) {
      const offers = generatePrivateContractOffers(G, ctx);
      expect(offers.length).toEqual(2);
    }
  });

  test('each offer has valid commodity and destinationKey', () => {
    const { G, ctx } = makeGameState(['New York', 'Philadelphia']);
    const offers = generatePrivateContractOffers(G, ctx);
    offers.forEach((offer) => {
      expect(commodities.has(offer.commodity)).toBe(true);
      expect(cities.has(offer.destinationKey)).toBe(true);
      const destCity = cities.get(offer.destinationKey);
      expect(destCity!.commodities.includes(offer.commodity)).toBe(false);
    });
  });

  test('with 3+ fulfilled contracts, regional-office offer prefers $6000+ when enough commodities qualify', () => {
    // SW regional office from NE active cities: first offer uses SW commodities, which are
    // far from NE destinations, so the $6k floor applies to that offer.
    const { G, ctx } = makeGameState(['New York', 'Philadelphia', 'Pittsburgh'], {
      contracts: makeFulfilledContracts('0', 3),
      regionalOffice: 'SW',
    });
    for (let i = 0; i < 30; i++) {
      const offers = generatePrivateContractOffers(G, ctx);
      expect(offers.length).toBeGreaterThanOrEqual(3);
      // First offer is the regional-office offer
      expect(moneyValue(offers[0])).toBeGreaterThanOrEqual(6000);
    }
  });
});

describe('generateMarketContract', () => {
  test('generates market contracts with value of at least $6000', () => {
    const G = {
      contracts: [] as Contract[],
      players: [
        ['0', { ...startingPlayerBoard(), name: 'P0', activeCities: ['New York', 'Philadelphia', 'Pittsburgh'], hubCity: null, regionalOffice: null }],
        ['1', { ...startingPlayerBoard(), name: 'P1', activeCities: ['Raleigh', 'Norfolk'], hubCity: null, regionalOffice: null }],
      ] as [string, PlayerProps][],
      independentRailroads: {},
    };

    for (let i = 0; i < 20; i++) {
      const contract = generateMarketContract(G);

      if (contract) {
        const value = moneyValue(contract);

        expect(value).toBeGreaterThanOrEqual(6000);
      }
    }
  });

  test('without an anchor, never draws a destination that has no $6k commodity', () => {
    const activeCities = ['Montreal', 'Quebec City'];
    const G: GameState = {
      contracts: [],
      independentRailroads: {},
      players: [['0', { ...startingPlayerBoard(), name: 'P0', activeCities, hubCity: null, regionalOffice: null }]],
    };

    // Commodities from within 1 segment of the active cities, and the destinations within 2 segments
    const nearby = new Set<string>();
    citiesConnectedTo(activeCities, { distance: 1, includeFromCities: true }).forEach((key: string) =>
      cities.get(key)?.commodities.forEach((c) => nearby.add(c))
    );
    const destinations: string[] = [...citiesConnectedTo(activeCities, { distance: 2 })];
    const worthIt = (destinationKey: string) =>
      [...nearby].some((commodity) => moneyValue({ destinationKey, commodity }) >= 6000);

    // The setup must include destinations with no $6k commodity, or this test proves nothing.
    expect(destinations.filter((d) => !worthIt(d)).length).toBeGreaterThan(0);
    expect(destinations.filter(worthIt).length).toBeGreaterThan(0);

    // Sweep Math.random evenly across [0, 1) so every weighted destination, eligible or not, gets drawn.
    const steps = 200;
    const random = vi.spyOn(Math, 'random');
    try {
      for (let i = 0; i < steps; i++) {
        random.mockReturnValue(i / steps);
        const contract = generateMarketContract(G);
        expect(contract, `Math.random() = ${i / steps}`).toBeDefined();
        expect(worthIt(contract!.destinationKey)).toBe(true);
        expect(nearby.has(contract!.commodity)).toBe(true);
        expect(moneyValue(contract!)).toBeGreaterThanOrEqual(6000);
      }
    } finally {
      random.mockRestore();
    }
  });
});

describe('market contract anchoring', () => {
  const EAST = ['Boston', 'Portland ME'];
  const WEST = ['Portland OR', 'Seattle'];
  const SOUTH = ['Dallas', 'Houston'];

  function marketState(contracts: Contract[] = []): GameState {
    return {
      contracts,
      independentRailroads: {},
      players: [EAST, WEST, SOUTH].map((activeCities, i) => [
        String(i),
        { ...startingPlayerBoard(), name: `P${i}`, activeCities, hubCity: null, regionalOffice: null },
      ]) as [string, PlayerProps][],
    };
  }

  const openMarket = (commodity: string): Contract => newContract('Chicago', commodity, { type: 'market' })!;

  /** Commodities produced within 1 segment of the given cities (including them). */
  function commoditiesNear(cityKeys: string[]): Set<string> {
    const near = new Set<string>();
    citiesConnectedTo(cityKeys, { distance: 1, includeFromCities: true }).forEach((key: string) =>
      cities.get(key)?.commodities.forEach((c) => near.add(c))
    );
    return near;
  }

  test('commodityDistanceFrom measures segments to the nearest producing city', () => {
    expect(commodityDistanceFrom(['Boston'], 'machinery')).toBe(0);
    expect(commodityDistanceFrom(['Boston'], 'aluminum')).toBe(1);
    expect(commodityDistanceFrom(['Boston', 'Houston'], 'oil')).toBe(0);
    expect(commodityDistanceFrom([], 'coal')).toBe(Infinity);
  });

  test('marketAccessDistance is the nearest open commodity, Infinity with no open contracts', () => {
    expect(marketAccessDistance(EAST, [openMarket('oil'), openMarket('aluminum')])).toBe(0);
    expect(marketAccessDistance(EAST, [])).toBe(Infinity);
  });

  test('leastServedPlayer picks the player farthest from every open commodity', () => {
    const G = marketState();
    // Aluminum is in Portland ME (east) and oil in Dallas and Houston (south); the west is left out.
    expect(leastServedPlayer(G, [openMarket('aluminum'), openMarket('oil')])).toBe('1');
    // Wood is in Portland ME and Portland OR; only the south is far from it.
    expect(leastServedPlayer(G, [openMarket('wood')])).toBe('2');
  });

  test('leastServedPlayer breaks ties at random and skips players without active cities', () => {
    const G = marketState();
    expect(leastServedPlayer(G, [], () => 0)).toBe('0');
    expect(leastServedPlayer(G, [], () => 0.99)).toBe('2');
    G.players[0][1].activeCities = [];
    expect(leastServedPlayer(G, [], () => 0)).toBe('1');
    G.players.forEach(([, p]) => (p.activeCities = []));
    expect(leastServedPlayer(G, [])).toBeUndefined();
  });

  test.each([['0', EAST], ['1', WEST], ['2', SOUTH]])(
    'a contract anchored on player %s has a commodity from near their cities',
    (anchor, anchorCities) => {
      const G = marketState();
      const near = commoditiesNear(anchorCities);
      const allActive = new Set([...EAST, ...WEST, ...SOUTH]);
      const destinations = citiesConnectedTo([...allActive], { distance: 2 });
      for (let i = 0; i < 40; i++) {
        const contract = generateMarketContract(G, anchor)!;
        expect(near.has(contract.commodity)).toBe(true);
        expect(moneyValue(contract)).toBeGreaterThanOrEqual(6000);
        // The destination is still drawn from the union of everyone's active cities, never one of them.
        expect(allActive.has(contract.destinationKey)).toBe(false);
        expect(destinations.has(contract.destinationKey)).toBe(true);
      }
    }
  );

  test('an unknown anchor falls back to the whole market area', () => {
    const contract = generateMarketContract(marketState(), 'nobody');
    expect(contract).toBeDefined();
    expect(moneyValue(contract!)).toBeGreaterThanOrEqual(6000);
  });
});

describe('moneyValue', () => {
  test('calculates correct dollar value based on distance', () => {
    const contract = newContract('Chicago', 'coal', { type: 'market' });

    if (contract) {
      const value = moneyValue(contract);
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value % 3000).toBe(0);
    }
  });

  // Toronto is 1 segment from a wood supplier but 3 from Quebec City
  const wood = (extra: Partial<Contract>) =>
    ({ ...newContract('Toronto', 'wood', { type: 'private', playerID: '0' })!, ...extra });

  test('a starting contract 3 segments from its starting supplier is worth $6,000', () => {
    expect(moneyValue(wood({}))).toBe(3000);
    expect(moneyValue(wood({ subtype: 'starting', startingCities: ['Montreal', 'Quebec City'] }))).toBe(6000);
  });

  test('the bonus needs a private starting contract', () => {
    expect(moneyValue(wood({ type: 'market', subtype: 'starting', startingCities: ['Montreal', 'Quebec City'] }))).toBe(3000);
    expect(moneyValue(wood({ startingCities: ['Montreal', 'Quebec City'] }))).toBe(3000);
  });

  test('the bonus measures from the nearer starting city that supplies the commodity', () => {
    // Both Norfolk and Raleigh supply tobacco; Savannah is 3 segments from Norfolk but 2 from Raleigh, so
    // there's no $6,000 bonus, only the cost of its track
    const tobacco = { ...newContract('Savannah', 'tobacco', { type: 'private' })!, subtype: 'starting' as const };
    expect(moneyValue({ ...tobacco, startingCities: ['Norfolk', 'Raleigh'] })).toBe(5000);
  });
});

describe('moneyValue: starting contracts pay for their track', () => {
  const starting = (commodity: string, destinationKey: string, startingCities: [string, string]) =>
    ({ commodity, destinationKey, type: 'private', subtype: 'starting', startingCities });

  test('a contract that would pay less than its cheapest track pays that cost', () => {
    const pair: [string, string] = ['Norfolk', 'Raleigh'];
    // Raleigh-Atlanta $5,000, then Atlanta-Cincinnati $4,000 / Tallahassee $3,000 / Birmingham $2,000
    expect(moneyValue(starting('textiles', 'Cincinnati', pair))).toBe(9000);
    expect(moneyValue(starting('tobacco', 'Tallahassee', pair))).toBe(8000);
    expect(moneyValue(starting('tobacco', 'Birmingham', pair))).toBe(7000);
    expect(moneyValue({ commodity: 'textiles', destinationKey: 'Cincinnati' })).toBe(3000);
  });

  test('a contract that already pays more than its track keeps its value', () => {
    expect(moneyValue(starting('tobacco', 'Philadelphia', ['Norfolk', 'Raleigh']))).toBe(6000);
  });

  test.each(STARTING_CITY_PAIRS)('no starting contract from %s and %s costs more to build than it pays', (a, b) => {
    const G = { contracts: [], players: [] } as unknown as GameState;
    const random = vi.spyOn(Math, 'random').mockImplementation(seededRandom(1));
    try {
      for (let i = 0; i < 1000; i++) {
        const contract = generateStartingContract(G, [a, b], '0')!;
        expect(moneyValue(contract)).toBeGreaterThanOrEqual(cheapestTrackCost([a, b], contract.destinationKey)!);
      }
    } finally {
      random.mockRestore();
    }
  });
});

describe('generateStartingContract', () => {
  test('marks the contract as starting and records the starting cities', () => {
    const G = { contracts: [], players: [] } as unknown as GameState;
    const contract = generateStartingContract(G, ['Boston', 'Portland ME'], '0');
    expect(contract).toMatchObject({ type: 'private', subtype: 'starting', startingCities: ['Boston', 'Portland ME'], playerID: '0' });
  });
});

describe('newContract', () => {
  test('two contracts for the same commodity and city made in the same millisecond get different ids', () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
    try {
      const a = newContract('Tallahassee', 'tobacco', { type: 'private', playerID: '0' })!;
      const b = newContract('Tallahassee', 'tobacco', { type: 'private', playerID: '1' })!;
      expect(a.id).not.toBe(b.id);
    } finally {
      now.mockRestore();
    }
  });
});

describe('fulfilledContractsNewestFirst', () => {
  const c = (id: string, creationTime: number, extra: Partial<Contract> = {}): Contract => ({
    id,
    destinationKey: 'Chicago',
    commodity: 'coal',
    type: 'private',
    fulfilled: true,
    playerID: '0',
    creationTime,
    turnsHeld: 0,
    ...extra,
  });

  test("lists the player's fulfilled contracts, most recently fulfilled first", () => {
    const contracts = [
      c('late', 1, { fulfilledTime: 300 }),
      c('open', 2, { fulfilled: false }),
      c('early', 3, { fulfilledTime: 100 }),
      c('other', 4, { playerID: '1', fulfilledTime: 50 }),
      c('unrecorded-b', 6),
      c('unrecorded-a', 5),
    ];
    expect(fulfilledContractsNewestFirst(contracts, '0').map((x) => x.id)).toEqual([
      'late',
      'early',
      'unrecorded-b',
      'unrecorded-a',
    ]);
  });
});
