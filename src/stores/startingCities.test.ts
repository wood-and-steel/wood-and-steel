/**
 * Choosing starting cities in setup: some pairs come with a starting cash bonus that depends on
 * the number of players (rulebook, Setup step 4).
 */
import { beforeEach, describe, expect, test } from 'vitest';
import { generateStartingContract } from './gameActions';
import { useGameStore } from './gameStore';
import { STARTING_CASH, STARTING_CASH_BONUSES, startingCashBonus } from '../rules/rulesData';
import { STARTING_CITY_PAIRS } from '../data/startingRoutes';

const cashOf = (id: string) => useGameStore.getState().G.players.find(([pid]) => pid === id)![1].cash;

describe('startingCashBonus', () => {
  test('matches the rulebook table', () => {
    const table = STARTING_CITY_PAIRS.map((pair) => [2, 3, 4, 5].map((n) => startingCashBonus(pair, n)));
    expect(table).toEqual([
      [0, 4000, 4000, 4000], // Montreal – Quebec City
      [0, -5000, -3000, -2000], // Boston – Portland ME
      [0, 0, 3000, 4000], // New York – Philadelphia
      [0, 0, 0, 3000], // Norfolk – Raleigh
      [0, 5000, 4000, 3000], // Charleston – Savannah
    ]);
  });

  test('every bonus names a real starting pair', () => {
    const keys = STARTING_CITY_PAIRS.map(([a, b]) => `${a}|${b}`);
    expect(Object.keys(STARTING_CASH_BONUSES).every((k) => keys.includes(k))).toBe(true);
  });
});

describe('generateStartingContract', () => {
  beforeEach(() => useGameStore.getState().resetState(4));

  test('adds the pair’s bonus to the chooser’s cash', () => {
    generateStartingContract(['New York', 'Philadelphia'], '0');
    expect(cashOf('0')).toBe(STARTING_CASH + 3000);
    expect(cashOf('1')).toBe(STARTING_CASH);
  });

  test('with cities already chosen (an older save), it passes the turn without a second bonus', () => {
    useGameStore.setState((s) => ({
      G: { ...s.G, players: s.G.players.map(([id, p]) => [id, id === '0' ? { ...p, activeCities: ['New York', 'Philadelphia'] } : p]) },
    }));
    const contracts = useGameStore.getState().G.contracts.length;
    generateStartingContract(['New York', 'Philadelphia'], '0');
    expect(cashOf('0')).toBe(STARTING_CASH);
    expect(useGameStore.getState().G.contracts.length).toBe(contracts);
    expect(useGameStore.getState().ctx.currentPlayer).not.toBe('0');
  });

  test('a pair without a bonus leaves cash alone', () => {
    generateStartingContract(['Norfolk', 'Raleigh'], '0');
    expect(cashOf('0')).toBe(STARTING_CASH);
  });

  test('a pair with a penalty takes it from the chooser’s cash', () => {
    generateStartingContract(['Boston', 'Portland ME'], '0');
    expect(cashOf('0')).toBe(STARTING_CASH - 3000);
  });
});
