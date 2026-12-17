/**
 * Run a bot tournament (docs/BOT_PLAN.md, Tournament):
 *
 *   npm run bots:tournament -- --games 200 --players 4 --seed 1 --rounds 80
 *   npm run bots:tournament -- --games 60 --players 1 --seed 2 --name solo
 *
 * Plays headless bot-only games through the real moves, store, runner, and heuristic, then writes
 * src/bots/tournament/results/summary.md (by strategy) and games.csv (every seat of every game).
 * With `--name solo`, it writes solo.md and solo.csv instead. One bot a game (`--players 1`) is the
 * solo benchmark: how many rounds a bot takes to reach 40 ties on its own.
 *
 * The starting pairs experiment (docs/STARTING_PAIRS_EXPERIMENT.md):
 *
 *   npm run bots:tournament -- --experiment starting-pairs --players 3 --strategy builder --seeds 8 --seed 1
 *
 * writes results/starting-pairs-3p-builder.md and .csv. To split it across processes, run each with
 * `--shard k/n` (k from 0), which writes a .shard-k-of-n.json, then once more with `--merge n`.
 * `--orders rotations` plays each set in its rotations only (each pair in each turn position once),
 * so more seeds fit in the same games. `--bonus 5000 --bonus-cities Montreal,Charleston` gives the
 * pairs with those cities extra starting cash (an experiment, not a rule).
 */
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

function arg(name: string, fallback: number): number {
  const i = process.argv.indexOf(`--${name}`);
  const value = i >= 0 ? Number(process.argv[i + 1]) : fallback;
  if (!Number.isFinite(value)) throw new Error(`--${name} must be a number`);
  return value;
}

// The app's modules expect a browser's localStorage; with no current game code, moves don't save.
const memory = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, String(v)),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: () => null,
  length: 0,
} as Storage;

// The app logs a lot during play; keep the output to progress and the summary.
const print = console.log.bind(console);
const printError = console.error.bind(console);
console.log = () => {};
console.info = () => {};
console.warn = () => {};
console.error = (...args: unknown[]) => {
  if (String(args[0]).startsWith('[tournament]')) printError(...args);
};

function text(flag: string): string | undefined {
  const i = process.argv.indexOf(`--${flag}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

function name(fallback: string): string {
  const value = text('name') ?? fallback;
  if (!value || !/^[a-z0-9-]+$/.test(value)) throw new Error('--name must be lowercase letters, digits, or dashes');
  return value;
}
const { marketTableauSize } = await import('../../Contract');
const { runTournament } = await import('./runTournament');
const players = arg('players', 4);
const options = {
  games: arg('games', 60),
  players,
  seed: arg('seed', 1),
  maxRounds: arg('rounds', 80),
  // Market contracts at the start of play; by default the full tableau for the player count.
  markets: arg('markets', marketTableauSize(players)),
};

const { csvReport, markdownReport, moneyCsv } = await import('./summarize');
const out = join(process.cwd(), 'src/bots/tournament/results');
mkdirSync(out, { recursive: true });

if (text('experiment') === 'starting-pairs') {
  const { isStrategyId } = await import('../heuristic/strategies');
  const { runPairExperiment, pairReport } = await import('./startingPairs');
  type PairOptions = import('./startingPairs').PairReportOptions;
  const strategy = text('strategy') ?? 'builder';
  if (!isStrategyId(strategy)) throw new Error(`--strategy: unknown strategy ${strategy}`);
  const orders = (text('orders') ?? 'all') as 'all' | 'rotations';
  if (orders !== 'all' && orders !== 'rotations') throw new Error('--orders must be all or rotations');
  // --bonus 5000 --bonus-cities Montreal,Charleston: extra starting cash for pairs with those cities.
  const bonusCities = (text('bonus-cities') ?? '').split(',').filter(Boolean);
  const { STARTING_CITY_PAIRS } = await import('../../data/startingRoutes');
  const startingCashBonus = Object.fromEntries(
    STARTING_CITY_PAIRS.filter((pair) => pair.some((c) => bonusCities.includes(c))).map(([a, b]) => [`${a}–${b}`, arg('bonus', 0)])
  );
  const unknownCities = bonusCities.filter((city) => !STARTING_CITY_PAIRS.some((pair) => pair.includes(city)));
  if (unknownCities.length > 0) throw new Error(`--bonus-cities: not in any starting pair: ${unknownCities.join(', ')}`);
  let pairOptions: PairOptions = { players, strategy, seeds: arg('seeds', 8), seed: options.seed, maxRounds: options.maxRounds, markets: options.markets, orders, startingCashBonus };
  const bonusSuffix = arg('bonus', 0) > 0 && bonusCities.length > 0 ? '-bonus' : '';
  const base = name(`starting-pairs-${players}p-${strategy}${bonusSuffix}`);
  const shardText = text('shard');
  const merge = text('merge');
  let games: Awaited<ReturnType<typeof runPairExperiment>>;
  if (merge !== undefined) {
    const count = Number(merge);
    const files = Array.from({ length: count }, (_, k) => join(out, `${base}.shard-${k}-of-${count}.json`));
    // Each shard records the options it ran with; the report uses those, not this command's flags.
    const shards: { options: typeof pairOptions; games: typeof games }[] = files.map((f) => JSON.parse(readFileSync(f, 'utf8')));
    const recorded = shards.map((s) => JSON.stringify(s.options));
    if (recorded.some((o) => o !== recorded[0])) throw new Error('--merge: the shards were run with different options');
    pairOptions = shards[0].options;
    games = shards.flatMap((s) => s.games);
    games.sort((a, b) => a.seed - b.seed);
    for (const f of files) rmSync(f);
  } else {
    const shard = shardText ? (([index, count]) => ({ index, count }))(shardText.split('/').map(Number)) : undefined;
    if (shard && !(shard.count > 0 && shard.index >= 0 && shard.index < shard.count)) throw new Error('--shard must be k/n with 0 <= k < n');
    const started = Date.now();
    games = await runPairExperiment({
      ...pairOptions,
      shard,
      onGame: (_r, done, total) => {
        if (done % 20 === 0 || done === total) print(`${done}/${total} games (${Math.round((Date.now() - started) / 1000)}s)`);
      },
    });
    if (shard) {
      const file = join(out, `${base}.shard-${shard.index}-of-${shard.count}.json`);
      writeFileSync(file, JSON.stringify({ options: pairOptions, games }));
      print(`Wrote ${file}`);
      process.exit(0);
    }
  }
  const report = pairReport(games, pairOptions);
  writeFileSync(join(out, `${base}.md`), report);
  writeFileSync(join(out, `${base}.csv`), csvReport(games));
  print(`\n${report}`);
  print(`Wrote ${join('src/bots/tournament/results', `${base}.md`)} and ${base}.csv`);
  process.exit(0);
}

const reportName = name('summary');

const started = Date.now();
const games = await runTournament({
  ...options,
  onGame: (_result, i) => {
    if ((i + 1) % 10 === 0 || i + 1 === options.games) {
      print(`${i + 1}/${options.games} games (${Math.round((Date.now() - started) / 1000)}s)`);
    }
  },
});

const summary = markdownReport(games, options);
const csvName = reportName === 'summary' ? 'games.csv' : `${reportName}.csv`;
writeFileSync(join(out, `${reportName}.md`), summary);
writeFileSync(join(out, csvName), csvReport(games));
const moneyName = reportName === 'summary' ? 'money.csv' : `${reportName}-money.csv`;
writeFileSync(join(out, moneyName), moneyCsv(games));
print(`\n${summary}`);
print(`Wrote ${join('src/bots/tournament/results', `${reportName}.md`)}, ${csvName} and ${moneyName}`);
