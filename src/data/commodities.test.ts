import { describe, test, expect } from 'vitest';
import { cities, commodities } from '.';
import { MONOPOLY_TIES } from '../rules/rulesData';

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

  test.each([...commodities.keys()])('%s monopolyChance matches its number of cities, if it can have an Exchange', (key) => {
    const commodity = commodities.get(key)!;
    const expected = key in MONOPOLY_TIES ? Math.max(4, commodity.cities.length) / 10 : undefined;
    expect(commodity.monopolyChance).toBe(expected);
  });
});
