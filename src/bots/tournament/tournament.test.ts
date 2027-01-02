import { afterEach, describe, expect, test, vi } from 'vitest';
import { STRATEGIES } from '../heuristic/strategies';
import { playGame, withStartingCashBonus } from './playGame';
import { runTournament, seating } from './runTournament';
import { csvReport, markdownReport, summarize } from './summarize';
import { clusteredHalfWidth, tCritical95, legalPairSets, pairGames, pairName, pairReport, PAIR_NAMES } from './startingPairs';
import { heuristicPolicy } from '../heuristic/policy';
import type { Policy } from '../policy';

describe('tournament seating', () => {
  test('a seeded shuffle of distinct strategies', () => {
    const seats = seating(1, 0, 4);
    expect(new Set(seats).size).toBe(4);
    expect(seating(1, 0, 4)).toEqual(seats);
    expect(seating(1, 1, 4)).not.toEqual(seats);
  });

  test('every strategy gets seats over a run', () => {
    const seen = new Set(Array.from({ length: 12 }, (_, i) => seating(3, i, 3)).flat());
    expect([...seen].sort()).toEqual(STRATEGIES.map((s) => s.id).sort());
  });
});

describe('headless games', () => {
  test('bots play a whole game through the real moves, and a seed replays it exactly', async () => {
    const a = await playGame({ strategies: ['builder', 'express', 'merchant'], seed: 5, maxRounds: 15 });
    const b = await playGame({ strategies: ['builder', 'express', 'merchant'], seed: 5, maxRounds: 15 });
    expect(b).toEqual(a);
    expect(a.seats).toHaveLength(3);
    expect(a.rounds).toBeGreaterThan(10);
    expect(a.seats.some((s) => s.deliveries > 0)).toBe(true);
    expect(a.seats.every((s) => s.errors === 0)).toBe(true);
    expect(a.seats.filter((s) => s.won).length).toBeGreaterThanOrEqual(1);
  }, 60000);

  test('every segment a bot builds or acquires is recorded in the game, as on the board', async () => {
    const { useGameStore } = await import('../../stores/gameStore');
    // Long enough for bots to acquire railroads that have grown.
    const game = await playGame({ strategies: ['builder', 'builder', 'builder'], seed: 5, maxRounds: 80 });
    const recorded = new Map(useGameStore.getState().G.players.map(([id, p]) => [id, p.track?.length]));
    for (const seat of game.seats) expect(recorded.get(seat.playerID)).toBe(seat.routes);
    expect(game.seats.every((s) => s.routes > 3)).toBe(true);
    expect(game.seats.some((s) => s.acquisitions > 0)).toBe(true);
  }, 60000);

  test('games go on through bankruptcies, and the board keeps matching the track sold', async () => {
    const { useGameStore } = await import('../../stores/gameStore');
    // Bots that spend their cash and never borrow for debt service, so they can't pay it.
    const broke: Policy = (world, rng) => {
      const decision = heuristicPolicy(world, rng);
      const { G } = useGameStore.getState();
      if (decision.action.type === 'endTurn' && world.round >= 9 && world.round % 3 === 0) {
        useGameStore.setState({ G: { ...G, players: G.players.map(([id, p]) => [id, id === world.playerID ? { ...p, cash: 0 } : p]) } });
      }
      return decision;
    };
    const game = await playGame({ strategies: ['builder', 'express', 'merchant'], seed: 5, maxRounds: 40, policy: broke });
    expect(game.seats.reduce((sum, s) => sum + s.bankruptcies, 0)).toBeGreaterThan(5);
    expect(game.seats.every((s) => s.errors === 0)).toBe(true);
    const recorded = new Map(useGameStore.getState().G.players.map(([id, p]) => [id, p.track?.length]));
    for (const seat of game.seats) expect(recorded.get(seat.playerID)).toBe(seat.routes);
  }, 60000);

  test('a solo game counts the rounds played, and the round a bot reached 40 ties is the last one', async () => {
    const solo = await playGame({ strategies: ['express'], seed: 2, maxRounds: 80 });
    expect(solo.finished).toBe(true);
    expect(solo.seats[0].roundTo40).toBe(solo.rounds);
    expect(solo.seats[0].tiesPerRound).toBeCloseTo(solo.seats[0].fulfillmentTies / solo.rounds);
  }, 60000);

  describe('a game depends only on its seed', () => {
    afterEach(() => vi.restoreAllMocks());
    // Two seats' starting contracts here are both tobacco to Tallahassee, made in the same turn of setup.
    const game = {
      strategies: ['express', 'express', 'express'] as const,
      seed: 1_215_598,
      maxRounds: 12,
      fixedOrder: true,
      startingPairs: [['Norfolk', 'Raleigh'], ['Charleston', 'Savannah'], ['New York', 'Philadelphia']] as [string, string][],
    };
    const play = () => playGame({ ...game, strategies: [...game.strategies] });

    test('not on the clock, nor on the games played before it in the same process', async () => {
      // Every contract made in the same millisecond: ids mustn't rely on the clock to be unique.
      vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
      const alone = await play();
      vi.restoreAllMocks();

      for (const seed of [11, 12, 13]) await playGame({ strategies: ['builder', 'express', 'merchant'], seed, maxRounds: 6 });
      let tick = 1_800_000_000_000;
      vi.spyOn(Date, 'now').mockImplementation(() => tick++);
      const after = await play();

      expect(after).toEqual(alone);
      expect(alone.seats.every((s) => s.deliveries > 0)).toBe(true);
    }, 60000);
  });

  test('summaries and reports cover each strategy that played', async () => {
    const games = await runTournament({ games: 2, players: 2, seed: 9, maxRounds: 8 });
    const rows = summarize(games);
    expect(rows.reduce((n, r) => n + r.seats, 0)).toBe(4);
    const md = markdownReport(games, { players: 2, seed: 9, maxRounds: 8, markets: 3 });
    expect(md).toContain('# Bot tournament');
    for (const r of rows) expect(md).toContain(`| ${r.strategy} |`);
    expect(csvReport(games).trim().split('\n')).toHaveLength(1 + 4);
  }, 60000);
});

describe('starting pairs experiment', () => {
  test('legal sets share no city', () => {
    expect(legalPairSets(3)).toHaveLength(10);
    expect(legalPairSets(5)).toHaveLength(1);
    for (const set of legalPairSets(3)) expect(new Set(set.flat()).size).toBe(6);
  });

  test('rotations put each pair in each turn position once a set', () => {
    const games = pairGames(5, 2, 1, 'rotations');
    expect(games).toHaveLength(5 * 2);
    for (let i = 0; i < 5; i++) expect(new Set(games.slice(0, 5).map((g) => pairName(g.pairs[i]))).size).toBe(5);
  });

  test('every pair sits in every turn position equally often, and a set shares its seed across turn orders', () => {
    const games = pairGames(3, 2, 1);
    expect(games).toHaveLength(10 * 6 * 2);
    const counts = new Map<string, number>();
    for (const g of games) g.pairs.forEach((p, i) => counts.set(`${pairName(p)}@${i}`, (counts.get(`${pairName(p)}@${i}`) ?? 0) + 1));
    for (const name of PAIR_NAMES) {
      const perPosition = [0, 1, 2].map((i) => counts.get(`${name}@${i}`));
      expect(new Set(perPosition).size).toBe(1);
    }
    const seeds = new Set(games.filter((g) => g.set === 0 && g.seedIndex === 0).map((g) => g.seed));
    expect(seeds.size).toBe(1);
  });

  test('seats get the pairs and turn order they are given', async () => {
    const pairs: [string, string][] = [['Charleston', 'Savannah'], ['Montreal', 'Quebec City'], ['New York', 'Philadelphia']];
    const game = await playGame({ strategies: ['builder', 'builder', 'builder'], seed: 4, maxRounds: 3, fixedOrder: true, startingPairs: pairs });
    expect(game.seats.map((s) => s.startingPair)).toEqual(pairs.map(pairName));
    expect(game.seats.map((s) => s.turnPosition)).toEqual([0, 1, 2]);
    expect(game.seats.every((s) => (s.startingContractTies ?? 0) > 0)).toBe(true);
    const md = pairReport([game], { players: 3, strategy: 'builder', seeds: 1, seed: 4, maxRounds: 3, markets: 3 });
    expect(md).toContain('| Charleston–Savannah |');
  }, 60000);

  test('a starting cash bonus goes to the named pairs only', () => {
    const G = {
      contracts: [],
      players: [['0', { cash: 10000 }], ['1', { cash: 10000 }]],
      independentRailroads: {},
    } as unknown as Parameters<typeof withStartingCashBonus>[0];
    const after = withStartingCashBonus(G, { 0: 'Charleston–Savannah', 1: 'New York–Philadelphia' }, { 'Charleston–Savannah': 5000 });
    expect(after.players.map(([, p]) => p.cash)).toEqual([15000, 10000]);
  });

  test('a finished game plays out the round in which a seat reached 40 ties, and no more', async () => {
    const { useGameStore } = await import('../../stores/gameStore');
    // It takes a game where a seat other than the last in the final round's turn order reaches 40, so
    // someone still has that round's turn to play (stopping at once would skip them). Which seeds
    // give one changes with the bots, so look for the first.
    const play = async (seed: number) => {
      const game = await playGame({ strategies: ['builder', 'builder', 'builder'], seed, maxRounds: 80 });
      const { ctx } = useGameStore.getState();
      const firstTo40 = game.seats.filter((s) => s.roundTo40 === game.rounds).map((s) => ctx.playOrder.indexOf(s.playerID));
      return { game, ctx, early: Math.min(...firstTo40) < 2 };
    };
    let seed = 5;
    let played = await play(seed);
    while (!played.early && seed < 15) played = await play(++seed);
    const { game, ctx, early } = played;
    expect(early).toBe(true);
    expect(game.finished).toBe(true);
    // The round was finished (the game-end phase starts only after the last seat ends its turn)…
    expect(ctx.phase).toBe('game-end');
    // …and no seat began the next one.
    expect(ctx.playOrderPos).toBe(0);
    expect(game.seats.every((s) => s.roundTo40 === null || s.roundTo40 === game.rounds)).toBe(true);
  }, 120000);
});

describe('clustered intervals', () => {
  test('use Student\'s t for few clusters', () => {
    expect(tCritical95(1)).toBe(12.706);
    expect(tCritical95(7)).toBe(2.365);
    expect(Math.abs(tCritical95(60) - 2.0)).toBeLessThan(0.01);
  });

  test('copies of the same seed add no precision', () => {
    const values = [1, 0, 1, 0, 0, 1];
    const once = clusteredHalfWidth(values, [1, 2, 3, 4, 5, 6]);
    const twice = clusteredHalfWidth([...values, ...values], [1, 2, 3, 4, 5, 6, 1, 2, 3, 4, 5, 6]);
    expect(twice).toBeCloseTo(once);
  });
});
