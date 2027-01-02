import { describe, expect, test } from 'vitest';
import { cities, commodities, routes } from '../data';
import {
  checkSale,
  citiesCutOff,
  nearestNetworkCities,
  saleCheck,
  saleTally,
  sellableSegments,
  withoutSegment,
  type TrackSeller,
} from './bankruptcy';
import { networkCities } from './network';
import { withWestCoastFirst, withWestCoastSold, westCoastFirst } from './westCoast';

const seller = (track: string[], rest: Partial<TrackSeller> = {}): TrackSeller => ({
  track,
  hubCity: null,
  regionalOffice: null,
  upgrades: [],
  exchangeCommodity: null,
  ...rest,
});
const sellable = (s: TrackSeller, chosen: string[] = []) => sellableSegments(s, chosen).map(({ key }) => key);

/** Omaha - Des Moines - Chicago - Milwaukee. */
const CHAIN = ['Des Moines-Omaha', 'Chicago-Des Moines', 'Chicago-Milwaukee'];

describe('what can be sold', () => {
  test('only the ends of a line, and the next Segment in once an end is chosen', () => {
    expect(sellableSegments(seller(CHAIN))).toEqual([
      { key: 'Chicago-Milwaukee', value: 2000 },
      { key: 'Des Moines-Omaha', value: 2000 },
    ]);
    expect(sellable(seller(CHAIN), ['Des Moines-Omaha'])).toEqual(['Chicago-Des Moines', 'Chicago-Milwaukee']);
  });

  test('never the last Segment', () => {
    expect(sellable(seller(['Chicago-Milwaukee']))).toEqual([]);
    expect(sellable(seller(CHAIN), ['Des Moines-Omaha', 'Chicago-Milwaukee'])).toEqual([]);
  });

  test('any Segment of a loop, until it is open', () => {
    const loop = ['Chicago-Des Moines', 'Chicago-Milwaukee', 'Des Moines-Milwaukee'];
    expect(loop.every((key) => routes.has(key))).toBe(true);
    expect(sellable(seller(loop))).toHaveLength(3);
    expect(sellable(seller(loop), ['Chicago-Des Moines'])).toHaveLength(2);
    // A longer loop can't be broken twice in the middle: only its ends can go next.
    const square = [...loop, 'Des Moines-Omaha'];
    expect(sellable(seller(square), ['Chicago-Des Moines'])).toEqual(['Chicago-Milwaukee', 'Des Moines-Omaha']);
  });

  test('not the only connection to the Hub or Railyard city, but a city with another way in is fine', () => {
    expect(sellable(seller(CHAIN, { hubCity: 'Omaha' }))).toEqual(['Chicago-Milwaukee']);
    expect(sellable(seller(CHAIN, { railyardCity: 'Milwaukee' }))).toEqual(['Des Moines-Omaha']);
    expect(sellable(seller(CHAIN, { hubCity: 'Omaha', railyardCity: 'Milwaukee' }))).toEqual([]);
    expect(sellable(seller(CHAIN, { hubCity: 'Des Moines' }))).toHaveLength(2);
    // One outside the network has nothing to cut off.
    expect(sellable(seller(CHAIN, { hubCity: 'Miami' }))).toHaveLength(2);
  });

  test("not the only connection to a city that supplies the Exchange's commodity", () => {
    const [commodity] = [...commodities].find(([, c]) => c.cities.includes('Omaha') && !c.cities.includes('Milwaukee'))!;
    const holder = { upgrades: ['commodities-exchange'], exchangeCommodity: commodity };
    expect(sellable(seller(CHAIN, holder))).toEqual(['Chicago-Milwaukee']);
    expect(sellable(seller(CHAIN, { exchangeCommodity: commodity }))).toHaveLength(2);
  });

  test("keeps 5 cities in the Regional Office's region, or all of them with 5 or fewer", () => {
    const region = (city: string) => cities.get(city)!.region;
    // A branching network all in one region, built outward from one city.
    const grow = (size: number): string[] => {
      const track: string[] = [];
      const found = new Set(['New York']);
      for (let more = true; more && found.size < size; ) {
        more = false;
        for (const [key, { cities: ends }] of routes) {
          if (found.size >= size || !ends.every((c) => region(c) === 'NE')) continue;
          if (ends.filter((c) => found.has(c)).length !== 1) continue;
          track.push(key);
          ends.forEach((c) => found.add(c));
          more = true;
        }
      }
      return track;
    };
    expect(sellable(seller(grow(5), { regionalOffice: 'NE' }))).toEqual([]);
    const six = seller(grow(6), { regionalOffice: 'NE' });
    const first = sellable(six);
    expect(first.length).toBeGreaterThan(0);
    expect(sellable(six, [first[0]])).toEqual([]);
    expect(sellable(seller(grow(4), { regionalOffice: 'NE' }))).toEqual([]);
    expect(sellable(seller(grow(5), { regionalOffice: 'SW' })).length).toBeGreaterThan(0);
  });

  test('a network already in pieces: none may be split, and a whole one may go', () => {
    const split = seller([...CHAIN, 'Atlanta-Savannah']);
    expect(sellable(split)).toEqual(['Atlanta-Savannah', 'Chicago-Milwaukee', 'Des Moines-Omaha']);
    expect(saleCheck(split)(['Chicago-Des Moines'])).toBe(false);
    expect(sellable(split, ['Atlanta-Savannah'])).toEqual(['Chicago-Milwaukee', 'Des Moines-Omaha']);
  });

  test('a Mountain Segment sells for its printed, doubled price', () => {
    expect(sellableSegments(seller(['Boise-Butte', 'Boise-Portland OR'])).find((s) => s.key === 'Boise-Butte')?.value).toBe(6000);
  });
});

describe('the tally', () => {
  // Milwaukee - Chicago - Cincinnati - Atlanta - Raleigh.
  const ben = seller(['Chicago-Milwaukee', 'Chicago-Cincinnati', 'Atlanta-Cincinnati', 'Atlanta-Raleigh']);

  test('crosses out the least valuable once the rest cover the shortfall', () => {
    const tally = saleTally(ben, 4000, ['Chicago-Milwaukee', 'Atlanta-Raleigh']);
    expect(tally.lines).toEqual([
      { key: 'Atlanta-Raleigh', value: 5000, needed: true },
      { key: 'Chicago-Milwaukee', value: 2000, needed: false },
    ]);
    expect(tally).toMatchObject({ total: 5000, covered: true, ready: true, borrowed: 0 });
  });

  test('crosses one out when the extra is exactly its value', () => {
    expect(saleTally(ben, 5000, ['Chicago-Milwaukee', 'Atlanta-Raleigh']).sold).toEqual([{ key: 'Atlanta-Raleigh', value: 5000 }]);
    expect(saleTally(ben, 6000, ['Chicago-Milwaukee', 'Atlanta-Raleigh']).sold).toHaveLength(2);
  });

  test("keeps one in the sale that would be cut off from everything if it weren't sold", () => {
    const tally = saleTally(seller(CHAIN), 4000, ['Des Moines-Omaha', 'Chicago-Des Moines']);
    expect(tally).toMatchObject({ total: 6000, covered: true });
    expect(tally.lines.every((l) => l.needed)).toBe(true);
  });

  test('among equals, crosses out the one added last', () => {
    // Short $4,000: two $2,000 ends, then a third.
    const star = seller(['Chicago-Milwaukee', 'Chicago-Des Moines', 'Des Moines-Omaha', 'Chicago-Cincinnati']);
    const tally = saleTally(star, 5000, ['Chicago-Milwaukee', 'Des Moines-Omaha', 'Chicago-Cincinnati']);
    expect(tally.lines.map((l) => [l.key, l.needed])).toEqual([
      ['Chicago-Cincinnati', true],
      ['Chicago-Milwaukee', true],
      ['Des Moines-Omaha', false],
    ]);
  });

  test('borrows the rest, in $5,000s, only when nothing more can be sold', () => {
    expect(saleTally(seller(CHAIN), 9000, ['Des Moines-Omaha'])).toMatchObject({ ready: false, borrowed: 0 });
    expect(saleTally(seller(CHAIN), 9000, ['Des Moines-Omaha', 'Chicago-Des Moines'])).toMatchObject({
      total: 6000,
      covered: false,
      borrowed: 5000,
      ready: true,
    });
    expect(saleTally(seller(['Chicago-Milwaukee']), 6000, [])).toMatchObject({ total: 0, borrowed: 10000, ready: true });
  });

  test('removing one also removes those that could only be sold because of it', () => {
    const chosen = ['Des Moines-Omaha', 'Chicago-Des Moines'];
    expect(withoutSegment(seller(CHAIN), chosen, 'Des Moines-Omaha')).toEqual([]);
    expect(withoutSegment(seller(CHAIN), chosen, 'Chicago-Des Moines')).toEqual(['Des Moines-Omaha']);
  });
});

describe('a finished sale', () => {
  const chain = seller(CHAIN);
  test('is refused when it is short, too much, repeated, not theirs, or splits the network', () => {
    expect(checkSale(chain, 4000, ['Des Moines-Omaha'])).toMatchObject({ ok: false });
    expect(checkSale(chain, 2000, ['Des Moines-Omaha', 'Chicago-Milwaukee'])).toMatchObject({ ok: false });
    expect(checkSale(chain, 4000, ['Des Moines-Omaha', 'Des Moines-Omaha'])).toMatchObject({ ok: false });
    expect(checkSale(chain, 2000, ['Atlanta-Savannah'])).toMatchObject({ ok: false });
    expect(checkSale(chain, 4000, ['Chicago-Des Moines'])).toMatchObject({ ok: false });
    expect(checkSale(chain, 2000, [])).toMatchObject({ ok: false });
  });

  test('can be given in any order', () => {
    expect(checkSale(chain, 4000, ['Chicago-Des Moines', 'Des Moines-Omaha'])).toMatchObject({ ok: true, total: 6000, borrowed: 0 });
  });
});

describe('engines in cities cut off', () => {
  test('go to the nearest city in the network, by Segments on the map', () => {
    expect(citiesCutOff(CHAIN, ['Chicago-Milwaukee'])).toEqual([{ city: 'Milwaukee', nearest: ['Chicago', 'Des Moines'] }]);
    expect(citiesCutOff(CHAIN, [])).toEqual([]);
    // Omaha is two Segments out: Des Moines is cut off with it.
    expect(citiesCutOff(CHAIN, ['Des Moines-Omaha', 'Chicago-Des Moines'])).toContainEqual({ city: 'Des Moines', nearest: ['Chicago', 'Milwaukee'] });
  });

  test('names every city that is equally near', () => {
    const near = new Set(cities.get('Des Moines')!.routes.flatMap((key) => routes.get(key)!.cities).filter((c) => c !== 'Des Moines'));
    expect(nearestNetworkCities('Des Moines', near)).toEqual([...near].sort((a, b) => a.localeCompare(b)));
  });
});

describe('the West Coast bonus', () => {
  const game = (a: string[], b: string[], first?: string | null) => ({
    players: [['0', { track: a }], ['1', { track: b }]] as [string, { track: string[] }][],
    ...(first !== undefined && { westCoastFirst: first }),
  });
  const coast = 'Portland OR-Seattle';
  const inland = 'Boise-Portland OR';

  test('goes to nobody once its holder sells their last connection, whoever else is there or comes later', () => {
    const before = game(['Boise-Butte', inland], [coast], '0');
    const after = withWestCoastSold(before, { ...before, ...game(['Boise-Butte'], [coast]) }, '0');
    expect(westCoastFirst(after)).toBeNull();
    const rebuilt = withWestCoastFirst(after, { ...after, ...game(['Boise-Butte', inland], [coast]) });
    expect(westCoastFirst(rebuilt)).toBeNull();
  });

  test('stays when they keep a connection, or when the seller never held it', () => {
    const before = game(['Boise-Butte', inland, coast], [coast], '0');
    expect(westCoastFirst(withWestCoastSold(before, { ...before, ...game(['Boise-Butte', inland], [coast]) }, '0'))).toBe('0');
    expect(westCoastFirst(withWestCoastSold(before, { ...before, ...game(before.players[0][1].track, ['Boise-Butte']) }, '1'))).toBe('0');
  });

  test('stays with the same player in a game that never recorded them, whatever inland track is sold', () => {
    const track = ['Boise-Butte', 'Boise-Salt Lake City', inland];
    const before = game(['Boise-Butte', inland], track);
    expect(westCoastFirst(before)).toBe('0');
    expect(westCoastFirst(withWestCoastSold(before, { ...before, ...game(before.players[0][1].track, [inland]) }, '1'))).toBe('0');
  });
});

describe('every sale the sheet allows', () => {
  /** A small repeatable random number generator. */
  const random = (seed: number) => () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const pick = <T,>(from: readonly T[], next: () => number): T => from[Math.floor(next() * from.length)];

  test('is accepted by the move, and can be made one Segment at a time', () => {
    const allKeys = [...routes.keys()];
    for (let seed = 1; seed <= 150; seed++) {
      const next = random(seed);
      const track = [pick(allKeys, next)];
      const size = 2 + Math.floor(next() * 14);
      while (track.length < size) {
        const network = networkCities(track);
        const open = allKeys.filter((k) => !track.includes(k) && routes.get(k)!.cities.some((c) => network.has(c)));
        track.push(pick(open, next));
      }
      const network = [...networkCities(track)];
      const player = seller(track, {
        hubCity: next() < 0.5 ? pick(network, next) : null,
        ...(next() < 0.5 && { railyardCity: pick(network, next) }),
        regionalOffice: next() < 0.3 ? cities.get(pick(network, next))!.region : null,
        ...(next() < 0.3 && { upgrades: ['commodities-exchange'], exchangeCommodity: pick([...commodities.keys()], next) }),
      });
      const shortfall = 1000 * (1 + Math.floor(next() * 14));

      let chosen: string[] = [];
      for (let step = 0; step < 60; step++) {
        const tally = saleTally(player, shortfall, chosen);
        if (tally.ready) break;
        // Now and then change their mind, as a player would.
        if (chosen.length > 0 && next() < 0.2) chosen = withoutSegment(player, chosen, pick(chosen, next));
        else chosen = [...chosen, pick(sellableSegments(player, chosen), next).key];
      }
      const tally = saleTally(player, shortfall, chosen);
      expect(tally.ready).toBe(true);
      const keys = tally.sold.map((s) => s.key);
      expect(checkSale(player, shortfall, keys)).toMatchObject({ ok: true, total: tally.total, borrowed: tally.borrowed });

      // One at a time: some order sells them all, each allowed when it's sold.
      const allowed = saleCheck(player);
      const done: string[] = [];
      while (done.length < keys.length) {
        const nextKey = keys.find((k) => !done.includes(k) && allowed([...done, k]));
        expect(nextKey).toBeDefined();
        done.push(nextKey!);
      }
    }
  });
});
