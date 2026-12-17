/**
 * Tournament summaries (docs/BOT_PLAN.md, Tournament): results by strategy as Markdown, and every
 * seat of every game as CSV.
 */
import { STRATEGIES, type StrategyId } from '../heuristic/strategies';
import type { GameResult, RoundMoney, SeatResult } from './playGame';

export interface StrategySummary {
  strategy: StrategyId;
  seats: number;
  /** Share of seats that won. */
  winRate: number;
  ties: number;
  fulfillmentTies: number;
  deliveries: number;
  debt: number;
  cash: number;
  routes: number;
  /** Share of seats ending with each. */
  hub: number;
  railyard: number;
  regionalOffice: number;
  exchange: number;
  acquisitions: number;
  borrows: number;
  redraws: number;
  upgrades: number;
  idleTurns: number;
  errors: number;
  bestEngines: Record<string, number>;
  tiesPerRound: number;
  /** Average round of reaching 20 and 40 game-end ties, over seats that reached it, and the share that did. */
  roundTo20: number;
  reached20: number;
  roundTo40: number;
  reached40: number;
  /** Share of seats that bought a second engine, and the average round they did. */
  secondEngine: number;
  secondEngineRound: number;
  /** Share of Run Trains actions that moved both engines, and Roundhouse relays per seat. */
  runBothShare: number;
  relays: number;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
/** Mean of the non-null values (NaN if none). */
const meanOf = (xs: (number | null)[]) => {
  const present = xs.filter((x): x is number => x !== null);
  return present.length ? mean(present) : NaN;
};

export function summarize(games: GameResult[]): StrategySummary[] {
  const seats = games.flatMap((g) => g.seats);
  return STRATEGIES.map(({ id }) => {
    const mine = seats.filter((s) => s.strategy === id);
    const avg = (f: (s: SeatResult) => number) => mean(mine.map(f));
    const bestEngines: Record<string, number> = {};
    for (const s of mine) if (s.bestEngine) bestEngines[s.bestEngine] = (bestEngines[s.bestEngine] ?? 0) + 1;
    return {
      strategy: id,
      seats: mine.length,
      winRate: avg((s) => (s.won ? 1 : 0)),
      ties: avg((s) => s.ties),
      fulfillmentTies: avg((s) => s.fulfillmentTies),
      deliveries: avg((s) => s.deliveries),
      debt: avg((s) => s.debt),
      cash: avg((s) => s.cash),
      routes: avg((s) => s.routes),
      hub: avg((s) => (s.hub ? 1 : 0)),
      railyard: avg((s) => (s.railyard ? 1 : 0)),
      regionalOffice: avg((s) => (s.regionalOffice ? 1 : 0)),
      exchange: avg((s) => (s.exchange ? 1 : 0)),
      acquisitions: avg((s) => s.acquisitions),
      borrows: avg((s) => s.borrows),
      redraws: avg((s) => s.redraws),
      upgrades: avg((s) => s.upgrades.length),
      idleTurns: avg((s) => s.idleTurns),
      errors: avg((s) => s.errors),
      bestEngines,
      tiesPerRound: avg((s) => s.tiesPerRound),
      roundTo20: meanOf(mine.map((s) => s.roundTo20)),
      reached20: avg((s) => (s.roundTo20 !== null ? 1 : 0)),
      roundTo40: meanOf(mine.map((s) => s.roundTo40)),
      reached40: avg((s) => (s.roundTo40 !== null ? 1 : 0)),
      secondEngine: avg((s) => (s.secondEngineRound !== null ? 1 : 0)),
      secondEngineRound: meanOf(mine.map((s) => s.secondEngineRound)),
      runBothShare: mine.reduce((n, s) => n + s.runBoth, 0) / Math.max(1, mine.reduce((n, s) => n + s.runActions, 0)),
      relays: avg((s) => s.relays),
    };
  }).filter((s) => s.seats > 0);
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const n1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : '–');
const n2 = (x: number) => x.toFixed(2);
const k = (x: number) => `$${Math.round(x / 1000)}k`;

export interface ReportOptions {
  players: number;
  seed: number;
  maxRounds: number;
  markets: number;
}

/**
 * Market fairness across games: how far the worst-served seat is from the open market
 * compared with the best-served one, and how evenly market deliveries are spread.
 */
export interface MarketFairness {
  /** Average worst-minus-best marketAccessDistance (segments), per round. */
  accessGap: number;
  /** Average seat marketAccessDistance (segments). */
  access: number;
  /** Average market deliveries per seat. */
  deliveries: number;
  /** Average, per game, of the most minus the fewest market deliveries among its seats. */
  deliverySpread: number;
  /** Share of seats with no market deliveries. */
  shutOut: number;
}

export function marketFairness(games: GameResult[]): MarketFairness {
  const seats = games.flatMap((g) => g.seats);
  return {
    accessGap: mean(games.map((g) => g.marketAccessGap)),
    access: mean(seats.map((s) => s.marketAccess)),
    deliveries: mean(seats.map((s) => s.marketDeliveries)),
    deliverySpread: mean(
      games.map((g) => {
        const counts = g.seats.map((s) => s.marketDeliveries);
        return Math.max(...counts) - Math.min(...counts);
      })
    ),
    shutOut: mean(seats.map((s) => (s.marketDeliveries === 0 ? 1 : 0))),
  };
}

export function markdownReport(games: GameResult[], options: ReportOptions): string {
  const rows = summarize(games);
  const finished = games.filter((g) => g.finished);
  const market = marketFairness(games);
  const lines = [
    options.players === 1 ? '# Bot solo benchmark' : '# Bot tournament',
    '',
    `${games.length} games, ${options.players} bots each, seed ${options.seed}, round limit ${options.maxRounds}, ` +
      `${options.markets} market contracts at the start. ${finished.length} games reached 40 ties from contracts, ` +
      `in ${n1(mean(finished.map((g) => g.rounds)))} rounds on average. A fair win rate is ${pct(1 / options.players)}.`,
    '',
    '| Strategy | Seats | Win rate | Ties | Fulfillment ties | Deliveries | Routes | Debt | Cash | Borrows | Redraws | Idle turns | Errors |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.strategy} | ${r.seats} | ${pct(r.winRate)} | ${n1(r.ties)} | ${n1(r.fulfillmentTies)} | ${n1(r.deliveries)} | ${n1(r.routes)} | ` +
        `${k(r.debt)} | ${k(r.cash)} | ${n1(r.borrows)} | ${n1(r.redraws)} | ${n1(r.idleTurns)} | ${n1(r.errors)} |`
    ),
    '',
    '## Pace',
    '',
    'Ties per round are fulfillment ties over the rounds played. Rounds to 20 and 40 ties average the seats that got there; ' +
      'the share that did is in parentheses. The game stops when the first seat reaches 40, so in games of several bots only the winner reaches it.',
    '',
    '| Strategy | Ties per round | Round to 20 ties | Round to 40 ties | Second engine | Run Trains moving both engines | Roundhouse relays |',
    '|---|---|---|---|---|---|---|',
    ...rows.map(
      (r) =>
        `| ${r.strategy} | ${n2(r.tiesPerRound)} | ${n1(r.roundTo20)} (${pct(r.reached20)}) | ${n1(r.roundTo40)} (${pct(r.reached40)}) | ` +
        `${pct(r.secondEngine)}, round ${n1(r.secondEngineRound)} | ${pct(r.runBothShare)} | ${n1(r.relays)} |`
    ),
    '',
    '## Purchases',
    '',
    '| Strategy | Upgrades (avg) | Hub | Railyard | Regional Office | Commodities Exchange | Railroads acquired (avg) | Best engine (most common) |',
    '|---|---|---|---|---|---|---|---|',
    ...rows.map((r) => {
      const engines = Object.entries(r.bestEngines).sort((a, b) => b[1] - a[1]);
      const common = engines
        .slice(0, 2)
        .map(([e, c]) => `${e} ${pct(c / r.seats)}`)
        .join(', ');
      return `| ${r.strategy} | ${n1(r.upgrades)} | ${pct(r.hub)} | ${pct(r.railyard)} | ${pct(r.regionalOffice)} | ${pct(r.exchange)} | ${n1(r.acquisitions)} | ${common} |`;
    }),
    '',
    '## Market fairness',
    '',
    'Access is the number of segments from a seat\'s active cities to the nearest source of an open market ' +
      'contract\'s commodity, sampled once a round. The gap is the worst-served seat\'s access minus the best-served seat\'s.',
    '',
    '| Access gap | Access | Market deliveries per seat | Delivery spread per game | Seats with no market deliveries |',
    '|---|---|---|---|---|',
    `| ${n1(market.accessGap)} | ${n1(market.access)} | ${n1(market.deliveries)} | ${n1(market.deliverySpread)} | ${pct(market.shutOut)} |`,
    '',
    ...(games.some((g) => g.seats.some((s) => s.money?.length)) ? moneyReport(games) : []),
  ];
  return lines.join('\n');
}

/** Average money per seat in one round, over the seats whose game played that round. */
export interface MoneyRow extends RoundMoney {
  /** 'all', or a strategy. */
  strategy: string;
  seats: number;
  /** Share of games still being played in this round. */
  gamesInPlay: number;
}

const MONEY_FIELDS = ['cash', 'debt', 'spent', 'contractIncome', 'debtService', 'borrowed', 'repaid'] as const;

/** Money by round, for every seat and by strategy: per player per game, averaged over games still in play. */
export function moneyByRound(games: GameResult[]): MoneyRow[] {
  const longest = Math.max(0, ...games.map((g) => g.rounds));
  const groups = ['all', ...STRATEGIES.map((s) => s.id)];
  const rows: MoneyRow[] = [];
  for (let round = 1; round <= longest; round++) {
    const inPlay = games.filter((g) => g.rounds >= round);
    for (const strategy of groups) {
      const seats = inPlay.flatMap((g) => g.seats).filter((s) => strategy === 'all' || s.strategy === strategy);
      const rounds = seats.map((s) => s.money.find((m) => m.round === round)).filter((m): m is RoundMoney => !!m);
      if (rounds.length === 0) continue;
      const row = { strategy, round, seats: rounds.length, gamesInPlay: inPlay.length / games.length } as MoneyRow;
      for (const f of MONEY_FIELDS) row[f] = mean(rounds.map((m) => m[f]));
      rows.push(row);
    }
  }
  return rows;
}

export function moneyCsv(games: GameResult[]): string {
  const header = ['round', 'strategy', 'seats', 'games_in_play', 'cash', 'debt', 'spent', 'contract_income', 'debt_service', 'borrowed', 'repaid'];
  const rows = moneyByRound(games).map((r) =>
    [r.round, r.strategy, r.seats, r.gamesInPlay.toFixed(3), ...MONEY_FIELDS.map((f) => Math.round(r[f]))].join(',')
  );
  return [header.join(','), ...rows].join('\n') + '\n';
}

/** Money section of the report: every seat's average by round, and each strategy's game totals. */
function moneyReport(games: GameResult[]): string[] {
  const all = moneyByRound(games).filter((r) => r.strategy === 'all' && (r.round % 5 === 0 || r.round === 1));
  const seats = games.flatMap((g) => g.seats);
  const total = (s: SeatResult, f: 'spent' | 'contractIncome' | 'debtService' | 'borrowed') => s.money.reduce((n, m) => n + m[f], 0);
  return [
    '## Money',
    '',
    'Per player per game, averaged over the games still being played in that round. Cash and debt are at the end of the round; ' +
      'spent (track, engines, upgrades, railroads) and contract income (delivery payouts before debt service) are during it.',
    '',
    '| Round | Games in play | Cash | Debt | Spent | Contract income | Debt service | Borrowed |',
    '|---|---|---|---|---|---|---|---|',
    ...all.map(
      (r) =>
        `| ${r.round} | ${pct(r.gamesInPlay)} | ${k(r.cash)} | ${k(r.debt)} | ${k(r.spent)} | ${k(r.contractIncome)} | ${k(r.debtService)} | ${k(r.borrowed)} |`
    ),
    '',
    'Totals over a game, per seat:',
    '',
    '| Strategy | Spent | Contract income | Debt service | Borrowed | Income per $ spent |',
    '|---|---|---|---|---|---|',
    ...STRATEGIES.map(({ id }) => {
      const mine = seats.filter((s) => s.strategy === id);
      if (mine.length === 0) return '';
      const avg = (f: Parameters<typeof total>[1]) => mean(mine.map((s) => total(s, f)));
      return `| ${id} | ${k(avg('spent'))} | ${k(avg('contractIncome'))} | ${k(avg('debtService'))} | ${k(avg('borrowed'))} | ${n2(avg('contractIncome') / avg('spent'))} |`;
    }).filter(Boolean),
    '',
  ];
}

const CSV_HEADER = [
  'seed', 'rounds', 'finished', 'player', 'strategy', 'won', 'ties', 'fulfillment_ties', 'deliveries', 'cash', 'debt',
  'best_engine', 'upgrades', 'hub', 'railyard', 'regional_office', 'exchange', 'routes', 'acquisitions', 'borrows',
  'redraws', 'idle_turns', 'errors', 'market_deliveries', 'market_access', 'market_access_gap',
  'ties_per_round', 'round_to_20', 'round_to_40', 'second_engine_round', 'run_actions', 'run_both', 'relays',
  'starting_pair', 'turn_position', 'starting_contract_ties', 'starting_contract', 'starting_contract_round',
];

export function csvReport(games: GameResult[]): string {
  const rows = games.flatMap((g) =>
    g.seats.map((s) =>
      [
        g.seed, g.rounds, g.finished, s.playerID, s.strategy, s.won, s.ties, s.fulfillmentTies, s.deliveries, s.cash, s.debt,
        s.bestEngine ?? '', s.upgrades.join(' '), s.hub, s.railyard, s.regionalOffice, s.exchange, s.routes, s.acquisitions,
        s.borrows, s.redraws, s.idleTurns, s.errors, s.marketDeliveries, s.marketAccess.toFixed(2),
        g.marketAccessGap.toFixed(2),
        s.tiesPerRound.toFixed(2), s.roundTo20 ?? '', s.roundTo40 ?? '', s.secondEngineRound ?? '', s.runActions, s.runBoth,
        s.relays, s.startingPair, s.turnPosition, s.startingContractTies ?? '', s.startingContract, s.startingContractRound ?? '',
      ].join(',')
    )
  );
  return [CSV_HEADER.join(','), ...rows].join('\n') + '\n';
}
