import { describe, expect, it } from 'vitest';
import { newPlayerProps, normalizePlayerProps, normalizePlayers, startingPlayerBoard } from './playerDefaults';

describe('startingPlayerBoard', () => {
  it('starts with $10,000, no debt, a John Bull on the light token, and nothing else', () => {
    expect(startingPlayerBoard()).toEqual({
      cash: 10000,
      debt: 0,
      engines: ['john-bull', null],
      cargo: [null, null],
      upgrades: [],
      exchangeCommodity: null,
      bankruptcies: 0,
      railroadsAcquired: 0,
    });
  });

  it('returns fresh arrays each time', () => {
    const a = startingPlayerBoard();
    a.engines[1] = 'mogul';
    a.upgrades.push('timetable');
    expect(startingPlayerBoard().engines).toEqual(['john-bull', null]);
    expect(startingPlayerBoard().upgrades).toEqual([]);
  });
});

describe('newPlayerProps', () => {
  it('names the player and gives them the starting board and no cities', () => {
    expect(newPlayerProps('Ada', '#123456')).toEqual({
      name: 'Ada',
      activeCities: [],
      hubCity: null,
      regionalOffice: null,
      avatarColor: '#123456',
      track: [],
      ...startingPlayerBoard(),
    });
  });

  it('leaves out avatarColor when none is given', () => {
    expect(newPlayerProps('Ada')).not.toHaveProperty('avatarColor');
  });
});

describe('normalizePlayerProps', () => {
  it('gives a player saved before the app tracked money the starting board, keeping what was saved', () => {
    const old = { name: 'Ada', activeCities: ['Boston', 'Portland ME'], hubCity: 'Boston', regionalOffice: 'NE', avatarColor: '#abc' };
    expect(normalizePlayerProps(old)).toEqual({ ...old, ...startingPlayerBoard() });
  });

  it('leaves out track for a player saved before it was recorded, and cleans up saved track', () => {
    expect(normalizePlayerProps({ name: 'Ada' })).not.toHaveProperty('track');
    expect(normalizePlayerProps({ name: 'Ada', track: 'Boston-New York' })).not.toHaveProperty('track');
    expect(normalizePlayerProps({ name: 'Ada', track: [] }).track).toEqual([]);
    expect(
      normalizePlayerProps({ name: 'Ada', track: ['Boston-New York', 'Boston-Seattle', 7, 'Boston-New York'] }).track
    ).toEqual(['Boston-New York']);
  });

  it('fills in the starting segment of a player whose cities were chosen without recording it', () => {
    const withCities = (activeCities: string[], track?: string[]) =>
      normalizePlayerProps({ ...newPlayerProps('Ada'), activeCities, track }).track;
    expect(withCities(['Portland ME', 'Boston'], [])).toEqual(['Boston-Portland ME']);
    // Deliveries and acquired railroads reorder and add to active cities.
    expect(withCities(['New York', 'Chicago', 'Philadelphia'], [])).toEqual(['New York-Philadelphia']);
    expect(withCities([], [])).toEqual([]);
    expect(withCities(['Boston', 'Portland ME'], ['Boston-New York'])).toEqual(['Boston-New York']);
    expect(withCities(['Boston', 'Portland ME'])).toBeUndefined();
  });

  it('keeps acquired track only for Segments in the player\'s track', () => {
    const acquired = (track: unknown, acquiredTrack: unknown) =>
      normalizePlayerProps({ ...newPlayerProps('Ada'), track, acquiredTrack }).acquiredTrack;
    expect(acquired(['Boston-New York', 'Boston-Syracuse'], ['Boston-Syracuse', 'nowhere', 7])).toEqual(['Boston-Syracuse']);
    expect(acquired(['Boston-New York'], ['Boston-Syracuse'])).toBeUndefined();
    expect(acquired(['Boston-New York'], 'junk')).toBeUndefined();
    expect(acquired(undefined, ['Boston-New York'])).toBeUndefined();
  });

  it('keeps valid saved values', () => {
    const saved = {
      ...newPlayerProps('Ada'),
      cash: 4000,
      debt: 15000,
      engines: ['mogul', 'american'],
      cargo: ['coal', null],
      upgrades: ['railyard', 'timetable'],
      exchangeCommodity: 'grain',
      bankruptcies: 3,
      railroadsAcquired: 2,
    };
    expect(normalizePlayerProps(saved)).toEqual(saved);
  });

  it('replaces invalid values with start values', () => {
    const player = normalizePlayerProps({
      name: 'Ada',
      cash: -5,
      debt: 'lots',
      engines: ['steam-car', 'mogul', 'extra'],
      cargo: ['unobtainium', 'coal'],
      upgrades: ['hub', 'timetable', 'timetable', 7],
      exchangeCommodity: 'gold',
      regionalOffice: 'XX',
      bankruptcies: -1,
      railroadsAcquired: 1.5,
    });
    expect(player).toMatchObject({
      cash: 10000,
      debt: 0,
      engines: ['john-bull', null],
      cargo: [null, 'coal'],
      upgrades: ['timetable'],
      exchangeCommodity: null,
      regionalOffice: null,
      bankruptcies: 0,
      railroadsAcquired: 0,
      activeCities: [],
      hubCity: null,
    });
  });

  it('drops the loans older saves recorded for debt service', () => {
    const player = normalizePlayerProps({ ...newPlayerProps('Ada'), automaticLoans: 2 });
    expect(player).not.toHaveProperty('automaticLoans');
    expect(player.bankruptcies).toBe(0);
  });

  it('drops what older saves recorded about Central and Western deliveries', () => {
    const player = normalizePlayerProps({ ...newPlayerProps('Ada'), centralDebtServicePaid: true, westernDeliveryMade: true });
    expect(player).toEqual(newPlayerProps('Ada'));
  });

  it('accepts debt only in $5,000 steps and cash only in $1,000 units', () => {
    expect(normalizePlayerProps({ name: 'Ada', debt: 7500, cash: 2500 })).toMatchObject({ debt: 0, cash: 10000 });
    expect(normalizePlayerProps({ name: 'Ada', debt: 20000, cash: 3000 })).toMatchObject({ debt: 20000, cash: 3000 });
  });

  it('keeps fields it does not know about', () => {
    expect(normalizePlayerProps({ name: 'Ada', futureField: 3 })).toHaveProperty('futureField', 3);
  });
});

describe('normalizePlayers', () => {
  it('normalizes each [id, props] pair and drops anything else', () => {
    const players = normalizePlayers([['0', { name: 'Ada' }], 'junk', [1, { name: 'Ben' }]]);
    expect(players.map(([id, p]) => [id, p.name, p.cash])).toEqual([
      ['0', 'Ada', 10000],
      ['1', 'Ben', 10000],
    ]);
  });

  it('returns no players for a non-array', () => {
    expect(normalizePlayers(undefined)).toEqual([]);
  });
});
