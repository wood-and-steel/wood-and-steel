import { describe, expect, it } from 'vitest';
import { commodities } from '../data';
import { bestEngineLevel, enginePurchaseOptions, monopolizableCommodities, serviceYardOpen } from './engines';
import { MONOPOLY_TIES } from './rulesData';
import { ENGINE_TYPES } from './playerBoard';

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
    // It can't become a second American.
    expect(enginePurchaseOptions(['john-bull', 'american'], false)).toEqual([
      { engine: 'mogul', slot: 0, tradeIn: 'john-bull', skip: false, cost: 7000 },
    ]);
  });

  it('credits half the traded-in price, rounded down to $1,000', () => {
    // Mogul $7,000 -> $3,000 credit; Consolidation costs $10,000.
    expect(enginePurchaseOptions(['american', 'mogul'], false)).toEqual([
      { engine: 'consolidation', slot: 0, tradeIn: 'american', skip: false, cost: 8000 },
      { engine: 'consolidation', slot: 1, tradeIn: 'mogul', skip: false, cost: 7000 },
    ]);
  });

  it('lets the lesser engine jump to anything better than it but the best itself, up to one above the best', () => {
    // American + Prairie: the American can become a Mogul, Consolidation, or Pacific; the Prairie only a Pacific.
    const options = enginePurchaseOptions(['american', 'prairie'], false);
    expect(options.map((o) => [o.engine, o.slot])).toEqual([
      ['mogul', 0],
      ['consolidation', 0],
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

  it('puts any engine from the American up to one above the best on an empty token, except the one owned', () => {
    expect(enginePurchaseOptions(['mogul', null], false).filter((o) => o.tradeIn === null)).toEqual([
      { engine: 'american', slot: 1, tradeIn: null, skip: false, cost: 5000 },
      { engine: 'consolidation', slot: 1, tradeIn: null, skip: false, cost: 10000 },
    ]);
    // The engine may be on the light or the dark token; the second goes on the empty one.
    expect(enginePurchaseOptions([null, 'american'], false).filter((o) => o.tradeIn === null)).toEqual([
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

  it('never leaves two of the same engine, except Challengers', () => {
    const types = ENGINE_TYPES.map((e) => e.id).filter((id) => id !== 'john-bull');
    for (const a of types) {
      for (const b of [null, ...types]) {
        for (const hub of [false, true]) {
          for (const o of enginePurchaseOptions([a, b], hub)) {
            const other = o.slot === 0 ? b : a;
            if (other === o.engine) expect(o.engine).toBe('challenger');
          }
        }
      }
    }
  });

  it('lets a player who already has a matching pair trade either one in', () => {
    expect(enginePurchaseOptions(['pacific', 'pacific'], false).map((o) => [o.engine, o.slot])).toEqual([
      ['mikado', 0],
      ['mikado', 1],
    ]);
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
  it('are all commodities on the map, for 1 to 6 ties', () => {
    for (const [commodity, ties] of Object.entries(MONOPOLY_TIES)) {
      expect(commodities.has(commodity), commodity).toBe(true);
      expect(ties).toBeGreaterThanOrEqual(1);
      expect(ties).toBeLessThanOrEqual(6);
    }
  });

  it('lists the seventeen commodities in order', () => {
    expect(monopolizableCommodities()).toEqual([
      'cattle',
      'coal',
      'copper',
      'cotton',
      'fish',
      'fruit',
      'grain',
      'imports',
      'iron ore',
      'lead',
      'machinery',
      'nickel',
      'sheep',
      'textiles',
      'tourists',
      'wine',
      'wood',
    ]);
  });
});
