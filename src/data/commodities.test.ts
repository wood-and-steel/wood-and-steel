import { describe, test, expect } from 'vitest';
import { cities, commodities } from '.';

describe('commodity data', () => {
  test.each([...commodities.keys()])('%s regions are exactly the regions of its cities', (key) => {
    const commodity = commodities.get(key)!;
    const cityRegions = commodity.cities.map((cityKey) => {
      const city = cities.get(cityKey);
      expect(city, `${key}: unknown city "${cityKey}"`).toBeDefined();
      return city!.region;
    });
    expect([...new Set(commodity.regions)].sort()).toEqual([...new Set(cityRegions)].sort());
    expect(commodity.regions.length, `${key}: duplicate regions`).toBe(new Set(commodity.regions).size);
  });

  test.each([...commodities.keys()])('%s monopolyChance matches its number of cities', (key) => {
    const commodity = commodities.get(key)!;
    const expected: Record<number, number> = { 4: 0.4, 5: 0.5, 6: 0.6 };
    expect(commodity.monopolyChance).toBe(expected[commodity.cities.length]);
  });
});
