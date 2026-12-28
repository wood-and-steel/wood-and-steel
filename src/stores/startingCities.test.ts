/**
 * Choosing starting cities in setup: the pair sets the player's starting cash, which depends on
 * the number of players (rulebook, Setup step 4).
 */
import { beforeEach, describe, expect, test } from 'vitest';
import { generateStartingContract } from './gameActions';
import { useGameStore } from './gameStore';
import { STARTING_CASH, STARTING_CASH_BY_PAIR, startingCash } from '../rules/rulesData';
import { STARTING_CITY_PAIRS } from '../data/startingRoutes';

const cashOf = (id: string) => useGameStore.getState().G.players.find(([pid]) => pid === id)![1].cash;

describe('startingCash', () => {
  test('matches the rulebook table', () => {
    const table = STARTING_CITY_PAIRS.map((pair) => [2, 3, 4, 5].map((n) => startingCash(pair, n)));
    expect(table).toEqual([
      [10000, 13000, 14000, 15000], // Montreal – Quebec City
      [10000, 7000, 8000, 8000], // Boston – Portland ME
      [10000, 11000, 13000, 13000], // New York – Philadelphia
      [10000, 8000, 9000, 10000], // Norfolk – Raleigh
      [10000, 13000, 14000, 15000], // Charleston – Savannah
    ]);
  });

  test('every entry names a real starting pair', () => {
    const keys = STARTING_CITY_PAIRS.map(([a, b]) => `${a}|${b}`);
    expect(Object.keys(STARTING_CASH_BY_PAIR).every((k) => keys.includes(k))).toBe(true);
  });
});

describe('generateStartingContract', () => {
  beforeEach(() => useGameStore.getState().resetState(4));

  test('sets the chooser’s cash to the pair’s starting cash', () => {
    generateStartingContract(['New York', 'Philadelphia'], '0');
    expect(cashOf('0')).toBe(13000);
    expect(cashOf('1')).toBe(STARTING_CASH);
  });

  test('with cities already chosen (an older save), it passes the turn and leaves cash alone', () => {
    useGameStore.setState((s) => ({
      G: { ...s.G, players: s.G.players.map(([id, p]) => [id, id === '0' ? { ...p, activeCities: ['New York', 'Philadelphia'] } : p]) },
    }));
    const contracts = useGameStore.getState().G.contracts.length;
    generateStartingContract(['New York', 'Philadelphia'], '0');
    expect(cashOf('0')).toBe(STARTING_CASH);
    expect(useGameStore.getState().G.contracts.length).toBe(contracts);
    expect(useGameStore.getState().ctx.currentPlayer).not.toBe('0');
  });

  test('a pair and player count not in the table starts with the default', () => {
    useGameStore.getState().resetState(2);
    generateStartingContract(['Norfolk', 'Raleigh'], '0');
    expect(cashOf('0')).toBe(STARTING_CASH);
  });

  test('a pair can start below the default', () => {
    generateStartingContract(['Boston', 'Portland ME'], '0');
    expect(cashOf('0')).toBe(8000);
  });
});
