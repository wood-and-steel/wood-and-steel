/**
 * The starting pairs experiment (docs/STARTING_PAIRS_EXPERIMENT.md): every legal set of starting
 * pairs for the player count, in every turn order, each set on the same seeds across its turn
 * orders (common random numbers), with one strategy in every seat. Pairs are assigned, not chosen.
 */
import { STARTING_CITY_PAIRS } from '../../data/startingRoutes';
import { startingCashBonus } from '../../rules/rulesData';
import type { StrategyId } from '../heuristic/strategies';
import { playGame, type GameResult, type SeatResult } from './playGame';

export const pairName = ([a, b]: [string, string]) => `${a}–${b}`;
export const PAIR_NAMES = STARTING_CITY_PAIRS.map(pairName);

function combinations<T>(items: T[], size: number): T[][] {
  if (size === 0) return [[]];
  return items.flatMap((item, i) => combinations(items.slice(i + 1), size - 1).map((rest) => [item, ...rest]));
}

function permutations<T>(items: T[]): T[][] {
  if (items.length <= 1) return [items];
  return items.flatMap((item, i) => permutations([...items.slice(0, i), ...items.slice(i + 1)]).map((rest) => [item, ...rest]));
}

/** Sets of starting pairs that can share a table: no city in two pairs (availableStartingPairs's rule). */
export function legalPairSets(players: number): [string, string][][] {
  return combinations(STARTING_CITY_PAIRS, players).filter((set) => new Set(set.flat()).size === set.flat().length);
}

export interface PairGame {
  /** Index of the set of pairs, and of the seed, for common random numbers. */
  set: number;
  seedIndex: number;
  seed: number;
  /** Pairs in turn order: seat 0 goes first. */
  pairs: [string, string][];
}

/** Turn orders for a set: every order, or only its rotations (each pair in each position once). */
export type OrderPlan = 'all' | 'rotations';

function orders<T>(set: T[], plan: OrderPlan): T[][] {
  if (plan === 'all') return permutations(set);
  return set.map((_, r) => [...set.slice(r), ...set.slice(0, r)]);
}

/** Every game of the experiment, in a fixed order: by seed, then set, then turn order. */
export function pairGames(players: number, seeds: number, baseSeed: number, plan: OrderPlan = 'all'): PairGame[] {
  const sets = legalPairSets(players);
  const games: PairGame[] = [];
  for (let k = 0; k < seeds; k++) {
    sets.forEach((set, s) => {
      const seed = (baseSeed * 1_000_003 + s * 7_919 + k * 104_729) >>> 0;
      for (const pairs of orders(set, plan)) games.push({ set: s, seedIndex: k, seed, pairs });
    });
  }
  return games;
}

export interface PairExperimentOptions {
  players: number;
  strategy: StrategyId;
  seeds: number;
  seed: number;
  maxRounds: number;
  markets?: number;
  orders?: OrderPlan;
  /** Extra starting cash by pair name, added when play starts. */
  startingCashBonus?: Record<string, number>;
  /** Play only games whose index is `index` mod `count`. */
  shard?: { index: number; count: number };
  onGame?: (result: GameResult, done: number, total: number) => void;
}

export async function runPairExperiment(options: PairExperimentOptions): Promise<GameResult[]> {
  const { players, strategy, seeds, seed, maxRounds, markets, shard, startingCashBonus } = options;
  const all = pairGames(players, seeds, seed, options.orders);
  const mine = all.filter((_, i) => !shard || i % shard.count === shard.index);
  const results: GameResult[] = [];
  for (const game of mine) {
    const result = await playGame({
      strategies: game.pairs.map(() => strategy),
      seed: game.seed,
      maxRounds,
      markets,
      fixedOrder: true,
      startingPairs: game.pairs,
      startingCashBonus,
    });
    results.push(result);
    options.onGame?.(result, results.length, mine.length);
  }
  return results;
}

// --- Report -----------------------------------------------------------------------------

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
const meanOf = (xs: (number | null)[]) => mean(xs.filter((x): x is number => x !== null));

/**
 * 95% half-width of the mean of `values`, clustered by `clusters`. Games on the same seed share
 * their draws (common random numbers), so they aren't independent: the cluster, not the seat, is
 * the unit of sampling. The multiplier is Student's t for (clusters − 1) degrees of freedom.
 */
export function clusteredHalfWidth(values: number[], clusters: number[]): number {
  const n = values.length;
  if (n < 2) return NaN;
  const m = mean(values);
  const sums = new Map<number, number>();
  values.forEach((x, i) => sums.set(clusters[i], (sums.get(clusters[i]) ?? 0) + (x - m)));
  const c = sums.size;
  if (c < 2) return NaN;
  const variance = ([...sums.values()].reduce((a, s) => a + s * s, 0) / (n * n)) * (c / (c - 1));
  return tCritical95(c - 1) * Math.sqrt(variance);
}

/** Two-sided 95% critical value of Student's t, df 1–30 exact; beyond, an approximation within 0.01. */
const T95 = [
  12.706, 4.303, 3.182, 2.776, 2.571, 2.447, 2.365, 2.306, 2.262, 2.228, 2.201, 2.179, 2.16, 2.145, 2.131, 2.12,
  2.11, 2.101, 2.093, 2.086, 2.08, 2.074, 2.069, 2.064, 2.06, 2.056, 2.052, 2.048, 2.045, 2.042,
];
export function tCritical95(df: number): number {
  return df <= T95.length ? T95[df - 1] : 1.96 + 2.4 / df;
}

interface ScoredSeat extends SeatResult {
  /** 1 for a sole winner, 1/k for a k-way shared win, 0 otherwise. */
  winShare: number;
  /** Final ties minus the table's average. */
  margin: number;
  /** The game's seed: the cluster for intervals. */
  seed: number;
}

export function scoredSeats(games: GameResult[]): ScoredSeat[] {
  return games.flatMap((g) => {
    const winners = g.seats.filter((s) => s.won).length;
    const table = mean(g.seats.map((s) => s.ties));
    return g.seats.map((s) => ({ ...s, winShare: s.won ? 1 / winners : 0, margin: s.ties - table, seed: g.seed }));
  });
}

export interface GroupStats {
  label: string;
  seats: number;
  winRate: number;
  /** 95% half-width of the win rate. */
  winCI: number;
  margin: number;
  marginCI: number;
  ties: number;
  fulfillmentTies: number;
  tiesPerRound: number;
  roundTo20: number;
  startingContractTies: number;
  marketDeliveries: number;
  routes: number;
}

export function groupStats(label: string, seats: ScoredSeat[]): GroupStats {
  const n = seats.length;
  const clusters = seats.map((s) => s.seed);
  const wins = seats.map((s) => s.winShare);
  const margins = seats.map((s) => s.margin);
  return {
    label,
    seats: n,
    winRate: mean(wins),
    winCI: clusteredHalfWidth(wins, clusters),
    margin: mean(margins),
    marginCI: clusteredHalfWidth(margins, clusters),
    ties: mean(seats.map((s) => s.ties)),
    fulfillmentTies: mean(seats.map((s) => s.fulfillmentTies)),
    tiesPerRound: mean(seats.map((s) => s.tiesPerRound)),
    roundTo20: meanOf(seats.map((s) => s.roundTo20)),
    startingContractTies: meanOf(seats.map((s) => s.startingContractTies)),
    marketDeliveries: mean(seats.map((s) => s.marketDeliveries)),
    routes: mean(seats.map((s) => s.routes)),
  };
}

/** How a group's result reads against a fair share: both win rate and margin must agree. */
export function verdict(g: GroupStats, fair: number): string {
  const winLow = g.winRate + g.winCI < fair;
  const winHigh = g.winRate - g.winCI > fair;
  const marginLow = g.margin + g.marginCI < 0;
  const marginHigh = g.margin - g.marginCI > 0;
  if (winHigh && marginHigh) return 'favored';
  if (winLow && marginLow) return 'handicapped';
  if (winHigh || marginHigh) return 'leans ahead';
  if (winLow || marginLow) return 'leans behind';
  return '';
}

const pct = (x: number) => (Number.isFinite(x) ? `${(x * 100).toFixed(1)}%` : '–');
const n1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');
const n2 = (x: number) => (Number.isFinite(x) ? x.toFixed(2) : '–');
const signed = (x: number) => (x >= 0 ? `+${x.toFixed(1)}` : x.toFixed(1));

function statsTable(groups: GroupStats[], fair: number, firstColumn: string): string[] {
  return [
    `| ${firstColumn} | Seats | Win rate | Margin | Ties | Fulfillment ties | Ties per round | Round to 20 | Starting contract ties | Market deliveries | Routes | Reads |`,
    '|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...groups.map(
      (g) =>
        `| ${g.label} | ${g.seats} | ${pct(g.winRate)} ±${(g.winCI * 100).toFixed(1)} | ${signed(g.margin)} ±${g.marginCI.toFixed(1)} | ${n1(g.ties)} | ${n1(g.fulfillmentTies)} | ${n2(g.tiesPerRound)} | ${n1(g.roundTo20)} | ${n2(g.startingContractTies)} | ${n1(g.marketDeliveries)} | ${n1(g.routes)} | ${verdict(g, fair)} |`
    ),
  ];
}

export interface PairReportOptions {
  players: number;
  strategy: StrategyId;
  seeds: number;
  seed: number;
  maxRounds: number;
  markets: number;
  orders?: OrderPlan;
  startingCashBonus?: Record<string, number>;
}

export function pairReport(games: GameResult[], o: PairReportOptions): string {
  const seats = scoredSeats(games);
  const fair = 1 / o.players;
  const pairs = PAIR_NAMES.filter((p) => seats.some((s) => s.startingPair === p));
  const byPair = pairs.map((p) => groupStats(p, seats.filter((s) => s.startingPair === p)));
  const positions = Array.from({ length: o.players }, (_, i) => i);
  const byPosition = positions.map((i) => groupStats(`${i + 1}`, seats.filter((s) => s.turnPosition === i)));
  const finished = games.filter((g) => g.finished).length;
  const sets = legalPairSets(o.players).length;
  const orderCount = o.orders === 'rotations' ? o.players : permutations(positions).length;
  const bonus = Object.entries(o.startingCashBonus ?? {}).filter(([, v]) => v > 0);

  const lines = [
    `# Starting pairs: ${o.players} players, all ${o.strategy}${bonus.length ? ', with a starting cash bonus' : ''}`,
    '',
    `Starting cash bonuses and penalties in the game's rules at ${o.players} players: ${
      STARTING_CITY_PAIRS.filter((pair) => startingCashBonus(pair, o.players) !== 0)
        .map((pair) => {
          const amount = startingCashBonus(pair, o.players);
          return `${pairName(pair)} ${amount > 0 ? '+' : '−'}$${Math.abs(amount).toLocaleString('en-US')}`;
        })
        .join(', ') || 'none'
    }.`,
    '',
    ...(bonus.length ? [`Experimental starting cash bonus on top of those, added when play starts: ${bonus.map(([p, v]) => `${p} +$${v.toLocaleString('en-US')}`).join(', ')}.`, ''] : []),
    `${games.length} games: ${sets} sets of pairs × ${orderCount} turn orders${o.orders === 'rotations' ? ' (rotations)' : ''} × ${o.seeds} seeds (base seed ${o.seed}), round limit ${o.maxRounds}, ${o.markets} market contracts at the start. ${finished} reached 40 ties from contracts, in ${n1(mean(games.map((g) => g.rounds)))} rounds on average. A fair win rate is ${pct(fair)}.`,
    '',
    'Pairs are assigned, not chosen. Every set of pairs is played in every turn order on the same seeds, so each pair sits in each turn position equally often. Win rate counts a shared win as a share. Margin is a seat\'s final ties minus its table\'s average. ± figures are 95% intervals, clustered by seed (games on one seed share their draws, so the seed is the unit of sampling). "Favored" or "handicapped": win rate and margin both clear of fair; "leans": only one of them is.',
    '',
    '## By starting pair',
    '',
    ...statsTable(byPair, fair, 'Pair'),
    '',
    '## By turn position',
    '',
    ...statsTable(byPosition, fair, 'Turn position'),
    '',
    '## Win rate by pair and turn position',
    '',
    `| Pair | ${positions.map((i) => `${i + 1}`).join(' | ')} |`,
    `|---|${positions.map(() => '---|').join('')}`,
    ...pairs.map((p) => {
      const cells = positions.map((i) => {
        const mine = seats.filter((s) => s.startingPair === p && s.turnPosition === i);
        return `${pct(mean(mine.map((s) => s.winShare)))} (${mine.length})`;
      });
      return `| ${p} | ${cells.join(' | ')} |`;
    }),
    '',
    '## Head to head',
    '',
    'In games where both pairs played: how often the row pair finished with more ties than the column pair (equal ties count half), and in how many games.',
    '',
    `| Pair | ${pairs.join(' | ')} |`,
    `|---|${pairs.map(() => '---|').join('')}`,
    ...pairs.map((row) => {
      const cells = pairs.map((col) => {
        if (row === col) return '';
        let score = 0;
        let count = 0;
        for (const g of games) {
          const a = g.seats.find((s) => s.startingPair === row);
          const b = g.seats.find((s) => s.startingPair === col);
          if (!a || !b) continue;
          count += 1;
          score += a.ties > b.ties ? 1 : a.ties === b.ties ? 0.5 : 0;
        }
        return count ? `${pct(score / count)} (${count})` : '–';
      });
      return `| ${row} | ${cells.join(' | ')} |`;
    }),
    '',
  ];
  return lines.join('\n');
}
