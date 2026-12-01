import { describe, expect, test } from 'vitest';
import { railroadTieValue, type Contract } from '../Contract';
import { contractTies } from './ties';

const contract = (c: Partial<Contract>): Contract =>
  ({ id: 'c', type: 'private', commodity: 'coal', destinationKey: 'Boston', playerID: '0', fulfilled: true, ...c }) as Contract;

describe('contractTies', () => {
  test("counts only the player's fulfilled contracts", () => {
    const contracts = [contract({}), contract({ id: 'd', playerID: '1' }), contract({ id: 'e', fulfilled: false })];
    expect(contractTies(contracts, '0')).toBe(railroadTieValue(contracts[0]));
  });
});
