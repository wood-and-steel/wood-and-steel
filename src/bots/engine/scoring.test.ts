import { describe, expect, test } from 'vitest';
import { railroadTieValue } from '../../Contract';
import { gameEndTies, tieBreakdown, tiesFor } from './scoring';
import { makeWorld } from './world.testHelper';

describe('tieBreakdown', () => {
  test('fulfillment ties from fulfilled contracts, with no breadth or depth bonus', () => {
    const delivered = [
      { commodity: 'machinery', destinationKey: 'Philadelphia', fulfilled: true },
      { commodity: 'machinery', destinationKey: 'Boston', fulfilled: true, type: 'market' as const },
      { commodity: 'coal', destinationKey: 'Boston', fulfilled: true },
    ];
    const world = makeWorld({ contracts: [...delivered, { commodity: 'wood', destinationKey: 'Boston', fulfilled: false }] });
    const ties = tieBreakdown(world);
    expect(ties.fulfillment).toBe(delivered.reduce((sum, c) => sum + railroadTieValue(c), 0));
    expect(ties.total).toBe(ties.fulfillment);
  });

  test('end-of-game ties for a Regional Office and a Challenger', () => {
    const world = makeWorld({
      players: { '0': { regionalOffice: 'NE' }, '1': {} },
      board: { engineTypes: { '0': ['challenger', null] } },
    });
    expect(tieBreakdown(world)).toMatchObject({ regionalOffice: 2, challenger: 2, total: 4 });
  });

  test('two Challengers earn the Challenger ties twice', () => {
    const world = makeWorld({ board: { engineTypes: { '0': ['challenger', 'challenger'] } } });
    expect(tieBreakdown(world)).toMatchObject({ challenger: 4, total: 4 });
  });

  test('one tie for each acquired independent railroad', () => {
    const world = makeWorld({ players: { '0': { railroadsAcquired: 2 }, '1': {} } });
    expect(tieBreakdown(world)).toMatchObject({ acquisitions: 2, total: 2 });
  });

  test('game-end ties count only fulfilled contracts, not acquired railroads or end-of-game bonuses', () => {
    const delivered = { commodity: 'coal', destinationKey: 'Boston', fulfilled: true };
    const world = makeWorld({
      players: { '0': { railroadsAcquired: 2, regionalOffice: 'NE' }, '1': {} },
      contracts: [delivered],
    });
    expect(gameEndTies(world)).toBe(railroadTieValue(delivered));
  });

  test('monopoly ties when the exchange commodity is fully connected', () => {
    const track: Record<string, string[]> = {};
    for (const key of ['Boston-Syracuse', 'Syracuse-Toronto', 'Detroit-Toronto', 'Chicago-Detroit', 'Chicago-Milwaukee']) track[key] = ['0'];
    const world = makeWorld({ board: { track }, bot: { exchangeCommodity: 'machinery' } });
    expect(tieBreakdown(world).monopoly).toBe(1);
    expect(tieBreakdown(makeWorld({ bot: { exchangeCommodity: 'machinery' } })).monopoly).toBe(0);
  });

  test("a contract for the bot's Exchange commodity is worth an extra tie, which counts toward ending the game once delivered", () => {
    const coal = { commodity: 'coal', destinationKey: 'Boston' };
    const wood = { commodity: 'wood', destinationKey: 'Boston' };
    const world = makeWorld({
      bot: { exchangeCommodity: 'coal' },
      board: { upgrades: { '0': ['commodities-exchange'] } },
      contracts: [{ ...coal, fulfilled: true, exchangeTies: 1 }],
    });
    expect(tiesFor(world, coal)).toBe(railroadTieValue(coal) + 1);
    expect(tiesFor(world, wood)).toBe(railroadTieValue(wood));
    expect(gameEndTies(world)).toBe(railroadTieValue(coal) + 1);
  });
});
