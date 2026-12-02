/**
 * The turn log (docs/TURN_LOG.md): a snapshot of a player at the end of each turn, recorded by
 * End turn in playtest builds, and the report made from a game's entries.
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { Contract } from '../Contract';
import { borrow, payForTrack } from '../stores/gameActions';
import { endTurn } from '../stores/events';
import { useGameStore, type PlayerProps } from '../stores/gameStore';
import { clearCurrentGameCode, setCurrentGameCode } from '../utils/gameManager';
import { setStorageAdapter } from '../utils/storage';
import { MemoryStorageAdapter } from '../utils/storage/memoryStorageAdapter.testHelper';
import { turnLogEntry, type TurnLogEntry } from './turnLog';
import { setTurnLogAdapter, type TurnLogAdapter } from './turnLogAdapter';
import { paceByRound, summarizePlayer, turnLogReport } from './turnLogReport';

function contract(fields: Partial<Contract>): Contract {
  return {
    id: 'k1',
    commodity: 'coal',
    destinationKey: 'Boston',
    type: 'private',
    fulfilled: false,
    playerID: '0',
    creationTime: 0,
    turnsHeld: 0,
    ...fields,
  };
}

/** Player 0's turn in play; `board` changes player 0's props. */
function setUp(board: Partial<PlayerProps> = {}, contracts: Contract[] = []) {
  useGameStore.getState().resetState(2);
  useGameStore.setState((s) => ({
    G: {
      ...s.G,
      contracts,
      players: s.G.players.map(([id, p]) => [
        id,
        id === '0' ? { ...p, name: 'Jo', activeCities: ['Boston', 'Portland ME'], ...board } : { ...p, name: 'Avery 🤖' },
      ]),
    },
    ctx: { ...s.ctx, phase: 'play', round: 4, turn: 7 },
  }));
}

/** A logged turn, for report tests. */
function logged(fields: Partial<TurnLogEntry>): TurnLogEntry {
  return {
    round: 1,
    turn: 1,
    phase: 'play',
    playerID: '0',
    name: 'Jo',
    bot: false,
    cash: 10000,
    debt: 0,
    engines: ['john-bull', null],
    cargo: [null, null],
    upgrades: [],
    hubCity: null,
    regionalOffice: null,
    exchangeCommodity: null,
    activeCities: 2,
    contractTies: 0,
    deliveries: 0,
    marketDeliveries: 0,
    ledger: [],
    ...fields,
  };
}

describe('turn log entries', () => {
  test('a snapshot of the player: money, engines, upgrades, contract ties, and this turn’s money log', () => {
    setUp({ cash: 7000, debt: 5000, engines: ['mogul', 'american'], upgrades: ['timetable'] }, [
      contract({ id: 'a', fulfilled: true, destinationKey: 'Denver' }),
      contract({ id: 'b', fulfilled: true, type: 'market' }),
      contract({ id: 'c', fulfilled: true, playerID: '1' }),
      contract({ id: 'd' }),
    ]);
    borrow(5000);
    const { G, ctx } = useGameStore.getState();
    const entry = turnLogEntry(G, ctx, '0')!;
    expect(entry).toMatchObject({
      round: 4,
      turn: 7,
      playerID: '0',
      name: 'Jo',
      bot: false,
      cash: 12000,
      debt: 10000,
      engines: ['mogul', 'american'],
      upgrades: ['timetable'],
      deliveries: 2,
      marketDeliveries: 1,
      ledger: [{ label: 'Borrowed', amount: 5000 }],
    });
    expect(entry.contractTies).toBeGreaterThan(0);
    expect(turnLogEntry(G, ctx, '1')!.bot).toBe(true);
    expect(turnLogEntry(G, ctx, 'nobody')).toBeNull();
  });
});

describe('End turn records the turn', () => {
  const appended: { code: string; entry: TurnLogEntry }[] = [];
  const adapter: TurnLogAdapter = {
    append: async (code, entry) => void appended.push({ code, entry }),
    list: async () => [],
  };

  beforeEach(() => {
    appended.length = 0;
    setStorageAdapter(new MemoryStorageAdapter());
    setTurnLogAdapter(adapter);
  });
  afterEach(() => {
    setTurnLogAdapter(null);
    clearCurrentGameCode();
  });

  test('with the money log from before End turn clears it, once per turn', async () => {
    setCurrentGameCode('ABCDE');
    setUp({ cash: 10000 });
    payForTrack(3000);
    endTurn();
    await vi.waitFor(() => expect(appended).toHaveLength(1));
    expect(appended[0].code).toBe('ABCDE');
    expect(appended[0].entry).toMatchObject({ playerID: '0', cash: 7000, ledger: [{ label: 'Paid for track', amount: -3000 }] });
    expect(useGameStore.getState().G.turnLedger).toBeUndefined();
  });

  test('nothing without a current game, or outside play', async () => {
    setUp();
    endTurn();
    setCurrentGameCode('ABCDE');
    setUp();
    useGameStore.setState((s) => ({ ctx: { ...s.ctx, phase: 'setup' } }));
    endTurn();
    // The last setup player's turn ends after the phase has moved to play, still in round 0.
    setUp();
    useGameStore.setState((s) => ({ ctx: { ...s.ctx, round: 0 } }));
    endTurn();
    await new Promise((resolve) => setTimeout(resolve, 20));
    expect(appended).toHaveLength(0);
  });
});

describe('turn log report', () => {
  const human = [
    logged({ round: 1, turn: 1, ledger: [{ label: 'Paid for track', amount: -4000 }] }),
    logged({ round: 2, turn: 3, engines: ['john-bull', 'american'], cash: 5000, ledger: [{ label: 'Borrowed', amount: 5000 }] }),
    logged({
      round: 3,
      turn: 5,
      engines: ['mogul', 'american'],
      upgrades: ['hub'],
      contractTies: 22,
      deliveries: 2,
      ledger: [
        { label: 'Delivered coal to Boston', amount: 9000 },
        { label: 'Delivered fish to Raleigh', amount: 7000 },
      ],
    }),
    logged({ round: 6, turn: 11, engines: ['mogul', 'american'], upgrades: ['hub'], contractTies: 41, deliveries: 5 }),
  ];
  const bot = [logged({ playerID: '1', name: 'Avery 🤖', bot: true, round: 6, turn: 12, contractTies: 10 })];

  test('a player’s pace, engines, upgrades and turns', () => {
    expect(summarizePlayer(human)).toMatchObject({
      contractTies: 41,
      roundTo20: 3,
      roundTo40: 6,
      secondEngineRound: 2,
      engines: [
        { round: 1, engine: 'john-bull' },
        { round: 2, engine: 'american' },
        { round: 3, engine: 'mogul' },
      ],
      upgrades: [{ round: 3, upgrade: 'hub' }],
      mix: { deliveries: 1, doubleDeliveries: 1, track: 1, borrows: 1, enginePurchases: 2, upgrades: 1 },
      trackSpent: 4000,
      borrowed: 5000,
    });
    expect(paceByRound(human, [2, 5, 6])).toEqual([0, 22, 41]);
  });

  test('turns in order of play, whatever order they were saved in', () => {
    const shuffled = [human[3], human[0], human[2], human[1]];
    expect(summarizePlayer(shuffled)).toEqual(summarizePlayer(human));
    expect(paceByRound(shuffled, [2, 5, 6])).toEqual([0, 22, 41]);
  });

  test('the Hub and Regional Office count as upgrades, and first-turn purchases count', () => {
    const turns = [
      logged({ round: 1, turn: 1, engines: ['john-bull', 'american'] }),
      logged({ round: 2, turn: 3, engines: ['john-bull', 'american'], hubCity: 'Chicago' }),
      logged({ round: 3, turn: 5, engines: ['john-bull', 'american'], hubCity: 'Chicago', regionalOffice: 'NW' }),
    ];
    expect(summarizePlayer(turns)).toMatchObject({
      secondEngineRound: 1,
      upgrades: [
        { round: 2, upgrade: 'hub' },
        { round: 3, upgrade: 'regional-office' },
      ],
      mix: { enginePurchases: 1, upgrades: 2 },
    });
    // A log that starts later has no known starting point, so its first turn isn't compared.
    expect(summarizePlayer(turns.slice(1)).mix).toMatchObject({ enginePurchases: 0, upgrades: 1 });
  });

  test('a Markdown report with every player, humans marked', () => {
    const md = turnLogReport('ABCDE', [...human, ...bot]);
    expect(md).toContain('# Turn log ABCDE');
    expect(md).toContain('| Jo (human) | 6.83 | 3 | 6 | 5 | 41 |');
    expect(md).toContain('| Avery 🤖 |');
    expect(turnLogReport('ABCDE', [])).toContain('No turns logged');
  });
});
