import { describe, expect, test } from 'vitest';
import { railroadTieValue, type Contract } from '../Contract';
import { newPlayerProps } from '../stores/playerDefaults';
import type { PlayerProps } from '../stores/gameStore';
import { finalScore, rankFinalScores } from './finalScore';

const player = (props: Partial<PlayerProps> = {}): PlayerProps => ({ ...newPlayerProps('Ada'), ...props });

let nextId = 0;
const delivered = (commodity: string, destinationKey: string, playerID = '0'): Contract => ({
  id: `c${nextId++}`,
  commodity,
  destinationKey,
  type: 'private',
  fulfilled: true,
  playerID,
  creationTime: 0,
  turnsHeld: 0,
});

describe('finalScore', () => {
  test('scores contracts and acquisitions, with no bonus for breadth or depth of deliveries', () => {
    const contracts = [
      delivered('coal', 'Boston'),
      delivered('coal', 'Chicago'),
      delivered('coal', 'Atlanta'),
      delivered('wood', 'Boston'),
      delivered('wood', 'Boston', '1'), // someone else's
      { ...delivered('cattle', 'Boston'), fulfilled: false }, // not delivered
    ];
    const contractTies = contracts.slice(0, 4).reduce((sum, c) => sum + railroadTieValue(c), 0);
    const score = finalScore(contracts, '0', player({ railroadsAcquired: 2 }));
    expect(score.lines).toEqual([
      { key: 'contracts', label: 'Contracts fulfilled', detail: '4 deliveries', ties: contractTies },
      { key: 'acquisitions', label: 'Railroads acquired', detail: '2 railroads', ties: 2 },
    ]);
    expect(score.total).toBe(contractTies + 2);
  });

  test('takes 2 ties for each automatic loan, and none for other debt', () => {
    expect(finalScore([], '0', player({ debt: 50000 })).total).toBe(0);
    const score = finalScore([], '0', player({ railroadsAcquired: 5, automaticLoans: 2 }));
    expect(score.lines[score.lines.length - 1]).toEqual({ key: 'automaticLoans', label: 'Automatic loans', detail: '2 loans to pay debt service', ties: -4 });
    expect(score.total).toBe(1);
  });

  test('adds Monopoly, Regional Office and Challenger only when earned', () => {
    const score = finalScore([], '0', {
      ...player({ upgrades: ['commodities-exchange'], exchangeCommodity: 'coal', regionalOffice: 'NC' }),
      engines: ['challenger', null],
    });
    expect(score.lines.map((l) => [l.key, l.ties])).toEqual([
      ['contracts', 0],
      ['monopoly', 5],
      ['regionalOffice', 2],
      ['challenger', 2],
    ]);
    expect(score.total).toBe(9);
    expect(score.upgradeCount).toBe(2);
  });

  test("counts the extra tie recorded on a contract, but doesn't add one for an Exchange bought later", () => {
    const contracts = [{ ...delivered('coal', 'Boston'), exchangeTies: 1 }, delivered('coal', 'Boston')];
    const score = finalScore(contracts, '0', player({ upgrades: ['commodities-exchange'], exchangeCommodity: 'coal' }));
    expect(score.lines[0]).toMatchObject({ key: 'contracts', detail: '2 deliveries', ties: 2 * railroadTieValue(contracts[1]) + 1 });
  });

  test('two Challengers earn the Challenger bonus twice', () => {
    const score = finalScore([], '0', { ...player(), engines: ['challenger', 'challenger'] });
    expect(score.lines).toContainEqual({
      key: 'challenger',
      label: '4-6-6-4 Challenger',
      detail: '2 engines',
      ties: 4,
    });
    expect(score.total).toBe(4);
  });
});

describe('the West Coast bonus', () => {
  test('goes only to the player the table named', () => {
    expect(finalScore([], '1', player(), '1').lines).toContainEqual(
      expect.objectContaining({ key: 'westCoast', ties: 3 })
    );
    expect(finalScore([], '0', player(), '1').lines.map((l) => l.key)).not.toContain('westCoast');
    expect(finalScore([], '0', player(), null).lines.map((l) => l.key)).not.toContain('westCoast');
  });
});

describe('rankFinalScores', () => {
  test('ranks highest first; equal totals share a rank', () => {
    const score = (playerID: string, total: number) => ({ playerID, lines: [], total, upgradeCount: 0 });
    const ranked = rankFinalScores([score('a', 30), score('b', 45), score('c', 30), score('d', 12)]);
    expect(ranked.map((s) => [s.playerID, s.rank, s.tied])).toEqual([
      ['b', 1, false],
      ['a', 2, true],
      ['c', 2, true],
      ['d', 4, false],
    ]);
  });
});
