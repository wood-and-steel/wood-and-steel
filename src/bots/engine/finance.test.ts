import { describe, expect, test } from 'vitest';
import { moneyValue } from '../../Contract';
import { borrowOptions, debtServiceCharge, debtServiceDue, debtServicesWithin, deliveryPayment, nextDebtServiceRound, repayOptions, serviceOn } from './finance';

describe('debt service', () => {
  test('10% of debt, rounded down to $1,000, except that $500 rounds up', () => {
    const service = Object.fromEntries([0, 5, 10, 15, 20, 25, 30, 35, 50, 95].map((k) => [k, serviceOn(k * 1000) / 1000]));
    expect(service).toEqual({ 0: 0, 5: 1, 10: 1, 15: 1, 20: 2, 25: 2, 30: 3, 35: 3, 50: 5, 95: 9 });
  });

  test('due after round 5, then after every round from round 9', () => {
    const rounds = Array.from({ length: 14 }, (_, i) => i);
    expect(rounds.filter(debtServiceDue)).toEqual([5, 9, 10, 11, 12, 13]);
    expect([0, 5, 6, 8, 9, 10, 30].map(nextDebtServiceRound)).toEqual([5, 5, 9, 9, 9, 10, 30]);
    expect(debtServicesWithin(1, 8)).toBe(1);
    expect(debtServicesWithin(5, 6)).toBe(3);
    expect(debtServicesWithin(6, 3)).toBe(0);
  });

  test('a player without the cash gets the smallest loan that covers it, charged on the debt before that loan', () => {
    expect(debtServiceCharge({ cash: 0, debt: 0 })).toEqual({ paid: 0, borrowed: 0 });
    expect(debtServiceCharge({ cash: 3000, debt: 30000 })).toEqual({ paid: 3000, borrowed: 0 });
    expect(debtServiceCharge({ cash: 2000, debt: 30000 })).toEqual({ paid: 3000, borrowed: 5000 });
    expect(debtServiceCharge({ cash: 0, debt: 50000 })).toEqual({ paid: 5000, borrowed: 5000 });
    expect(debtServiceCharge({ cash: 0, debt: 60000 })).toEqual({ paid: 6000, borrowed: 10000 });
    // Not an action, so not held to one action's $25,000.
    expect(debtServiceCharge({ cash: 0, debt: 300000 })).toEqual({ paid: 30000, borrowed: 30000 });
  });
});

describe('deliveryPayment', () => {
  const contract = { commodity: 'coal', destinationKey: 'Boston' };
  const value = moneyValue(contract);

  test('contract value, plus $3,000 with Upgraded Stations', () => {
    expect(value).toBeGreaterThan(0);
    expect(deliveryPayment(contract, 'american', false)).toBe(value);
    expect(deliveryPayment(contract, 'american', true)).toBe(value + 3000);
  });

  test('Mountain and Challenger earn 1 1/3x, rounded down to $1,000', () => {
    expect(deliveryPayment(contract, 'mountain', false)).toBe(Math.floor((value * 4) / 3 / 1000) * 1000);
    expect(deliveryPayment(contract, 'challenger', true)).toBe(Math.floor((value * 4) / 3 / 1000) * 1000 + 3000);
  });
});

describe('borrowing and repaying', () => {
  test('borrow in $5,000 steps, up to $25,000', () => {
    expect(borrowOptions()).toEqual([5000, 10000, 15000, 20000, 25000]);
  });

  test('repay in $5,000 steps up to $25,000, never below $15,000 of debt, and only with the cash', () => {
    expect(repayOptions({ debt: 15000, cash: 50000 })).toEqual([]);
    expect(repayOptions({ debt: 20000, cash: 50000 })).toEqual([5000]);
    expect(repayOptions({ debt: 30000, cash: 50000 })).toEqual([5000, 10000, 15000]);
    expect(repayOptions({ debt: 60000, cash: 50000 })).toEqual([5000, 10000, 15000, 20000, 25000]);
    expect(repayOptions({ debt: 30000, cash: 7000 })).toEqual([5000]);
  });
});
