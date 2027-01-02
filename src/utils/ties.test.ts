import { describe, expect, test } from 'vitest';
import { railroadTieValue, type Contract } from '../Contract';
import { formatTies, tiesSoFar } from './ties';

const contract = (c: Partial<Contract>): Contract =>
  ({ id: 'c', type: 'private', commodity: 'coal', destinationKey: 'Boston', playerID: '0', fulfilled: true, ...c }) as Contract;

const players = (bankruptcies = 0): [string, { bankruptcies: number }][] => [['0', { bankruptcies }], ['1', { bankruptcies: 0 }]];

describe('tiesSoFar', () => {
  test("counts only the player's fulfilled contracts", () => {
    const contracts = [contract({}), contract({ id: 'd', playerID: '1' }), contract({ id: 'e', fulfilled: false })];
    expect(tiesSoFar({ contracts, players: players() }, '0')).toBe(railroadTieValue(contracts[0]));
  });

  test('takes 5 for each bankruptcy, even below zero', () => {
    const contracts = [contract({})];
    expect(tiesSoFar({ contracts, players: players(2) }, '0')).toBe(railroadTieValue(contracts[0]) - 10);
    expect(tiesSoFar({ contracts: [], players: players(2) }, '1')).toBe(0);
  });
});

test('formatTies puts a real minus sign on a negative number', () => {
  expect([3, 0, -5].map(formatTies)).toEqual(['3', '0', '−5']);
});
