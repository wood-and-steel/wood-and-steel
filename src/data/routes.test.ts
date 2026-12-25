import { describe, expect, test } from 'vitest';
import { cities, routes } from '.';

describe('route data', () => {
  test("every route's cities exist, and its key names them", () => {
    for (const [key, route] of routes) {
      expect(route.cities.join('-')).toBe(key);
      for (const city of route.cities) expect(cities.has(city), `${key}: unknown city "${city}"`).toBe(true);
    }
  });

  // The map is stored twice: contracts and independent railroads read the lists in cities.ts.
  test.each([...cities.keys()])('%s lists exactly the routes that touch it', (name) => {
    const touching = [...routes].filter(([, route]) => route.cities.includes(name)).map(([key]) => key);
    expect([...cities.get(name)!.routes].sort()).toEqual(touching.sort());
  });
});
