import { describe, expect, it } from 'vitest';
import { bestEngineLevel, enginePurchaseOptions, monopolizableCommodities, serviceYardOpen } from './engines';

describe('bestEngineLevel', () => {
  it('is the highest level owned, or -1 with no engines', () => {
    expect(bestEngineLevel(['john-bull', null])).toBe(0);
    expect(bestEngineLevel(['american', 'mogul'])).toBe(2);
    expect(bestEngineLevel([null, null])).toBe(-1);
  });
});

describe('enginePurchaseOptions', () => {
  it('offers the next engine up as a trade-in, and up to it on an empty token', () => {
    expect(enginePurchaseOptions(['american', null], false)).toEqual([
      { engine: 'american', slot: 1, tradeIn: null, skip: false, cost: 5000 },
      { engine: 'mogul', slot: 0, tradeIn: 'american', skip: false, cost: 5000 },
      { engine: 'mogul', slot: 1, tradeIn: null, skip: false, cost: 7000 },
    ]);
  });

  it('makes any engine bought while owning a John Bull replace it', () => {
    expect(enginePurchaseOptions(['john-bull', null], false)).toEqual([
      { engine: 'american', slot: 0, tradeIn: 'john-bull', skip: false, cost: 5000 },
    ]);
    // Even the Hub's skip to the Mogul trades in the John Bull.
    expect(enginePurchaseOptions(['john-bull', null], true)).toEqual([
      { engine: 'american', slot: 0, tradeIn: 'john-bull', skip: false, cost: 5000 },
      { engine: 'mogul', slot: 0, tradeIn: 'john-bull', skip: true, cost: 12000 },
    ]);
    // A John Bull kept beside an American (from before this rule) is the one traded in.
    expect(enginePurchaseOptions(['john-bull', 'american'], false)).toEqual([
      { engine: 'american', slot: 0, tradeIn: 'john-bull', skip: false, cost: 5000 },
      { engine: 'mogul', slot: 0, tradeIn: 'john-bull', skip: false, cost: 7000 },
    ]);
  });

  it('credits half the traded-in price, rounded down to $1,000', () => {
    // Mogul $7,000 -> $3,000 credit; Consolidation costs $10,000.
    expect(enginePurchaseOptions(['american', 'mogul'], false)).toEqual([
      { engine: 'mogul', slot: 0, tradeIn: 'american', skip: false, cost: 5000 },
      { engine: 'consolidation', slot: 0, tradeIn: 'american', skip: false, cost: 8000 },
      { engine: 'consolidation', slot: 1, tradeIn: 'mogul', skip: false, cost: 7000 },
    ]);
  });

  it('lets the lesser engine jump to anything better than it, up to one above the best', () => {
    // American + Prairie: the American can become a Mogul through a Pacific; the Prairie only a Pacific.
    const options = enginePurchaseOptions(['american', 'prairie'], false);
    expect(options.map((o) => [o.engine, o.slot])).toEqual([
      ['mogul', 0],
      ['consolidation', 0],
      ['prairie', 0],
      ['pacific', 0],
      ['pacific', 1],
    ]);
    expect(options.every((o) => !o.skip)).toBe(true);
    // A Hub adds the Mikado for either token, at $5,000 more.
    const hub = enginePurchaseOptions(['american', 'prairie'], true).filter((o) => o.engine === 'mikado');
    expect(hub).toEqual([
      { engine: 'mikado', slot: 0, tradeIn: 'american', skip: true, cost: 22000 + 5000 - 2000 },
      { engine: 'mikado', slot: 1, tradeIn: 'prairie', skip: true, cost: 22000 + 5000 - 7000 },
    ]);
  });

  it('puts any engine from the American up to one above the best on an empty token', () => {
    expect(enginePurchaseOptions(['mogul', null], false).filter((o) => o.tradeIn === null)).toEqual([
      { engine: 'american', slot: 1, tradeIn: null, skip: false, cost: 5000 },
      { engine: 'mogul', slot: 1, tradeIn: null, skip: false, cost: 7000 },
      { engine: 'consolidation', slot: 1, tradeIn: null, skip: false, cost: 10000 },
    ]);
    // The engine may be on the light or the dark token; the second goes on the empty one.
    expect(enginePurchaseOptions([null, 'american'], false).filter((o) => o.tradeIn === null)).toEqual([
      { engine: 'american', slot: 0, tradeIn: null, skip: false, cost: 5000 },
      { engine: 'mogul', slot: 0, tradeIn: null, skip: false, cost: 7000 },
    ]);
  });

  it('lets a player with only a Challenger buy any engine but the John Bull as a second one', () => {
    const options = enginePurchaseOptions(['challenger', null], false);
    expect(options.every((o) => o.slot === 1 && o.tradeIn === null && !o.skip)).toBe(true);
    expect(options.map((o) => o.engine)).toEqual([
      'american',
      'mogul',
      'consolidation',
      'prairie',
      'pacific',
      'mikado',
      'mountain',
      'challenger',
    ]);
    expect(options.find((o) => o.engine === 'challenger')?.cost).toBe(30000);
    // A Hub adds nothing above the Challenger.
    expect(enginePurchaseOptions(['challenger', null], true)).toEqual(options);
  });

  it('offers no second engine while the player owns two', () => {
    expect(enginePurchaseOptions(['american', 'mogul'], false).some((o) => o.tradeIn === null)).toBe(false);
  });

  it('with a Hub, also offers two levels up for $5,000 more', () => {
    const skip = enginePurchaseOptions(['mogul', null], true).filter((o) => o.skip);
    expect(skip).toEqual([
      { engine: 'prairie', slot: 0, tradeIn: 'mogul', skip: true, cost: 14000 + 5000 - 3000 },
      { engine: 'prairie', slot: 1, tradeIn: null, skip: true, cost: 19000 },
    ]);
  });

  it('offers nothing above the Challenger', () => {
    expect(enginePurchaseOptions(['challenger', 'challenger'], true)).toEqual([]);
    // A Mountain beside a Challenger can still become one.
    expect(enginePurchaseOptions(['challenger', 'mountain'], true)).toEqual([
      { engine: 'challenger', slot: 1, tradeIn: 'mountain', skip: false, cost: 30000 - 13000 },
    ]);
  });
});

describe('serviceYardOpen', () => {
  it('opens once any player owns a Consolidation or better', () => {
    expect(serviceYardOpen([['mogul', 'american'], ['john-bull', null]])).toBe(false);
    expect(serviceYardOpen([['mogul', null], ['consolidation', null]])).toBe(true);
  });
});

describe('monopolizableCommodities', () => {
  it('lists the ten commodities supplied by 4, 5, or 6 cities', () => {
    expect(monopolizableCommodities()).toEqual([
      'cattle',
      'coal',
      'copper',
      'grain',
      'imports',
      'iron ore',
      'lead',
      'machinery',
      'textiles',
      'wood',
    ]);
  });
});
