/** TEMPORARY study harness for issue #97 (not committed). */
const memory = new Map<string, string>();
(globalThis as unknown as { localStorage: Storage }).localStorage = {
  getItem: (k: string) => memory.get(k) ?? null,
  setItem: (k: string, v: string) => void memory.set(k, String(v)),
  removeItem: (k: string) => void memory.delete(k),
  clear: () => memory.clear(),
  key: () => null,
  length: 0,
} as Storage;
const print = console.log.bind(console);
console.log = () => {};
console.warn = () => {};
console.error = () => {};

const arg = (name: string, fallback: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : fallback;
};
const games = Number(arg('games', '300'));
const players = Number(arg('players', '4'));
const seed = Number(arg('seed', '2'));
const mode = arg('mode', 'observe'); // observe | band:strategy.key=band | aff:strategy.kind=n | hightie:strategy|all
const out = arg('out', 'study.json');

const { STRATEGY_BANDS } = await import('../heuristic/weights');
const { STRATEGY_AFFINITIES } = await import('../heuristic/strategies');
const { generatePrivateContractSpec, railroadTieValue } = await import('../../Contract');
const { commodities, cities } = await import('../../data');
const { playGame } = await import('./playGame');
const { seating } = await import('./runTournament');
const { useGameStore } = await import('../../stores/gameStore');
const { writeFileSync } = await import('node:fs');

for (const m of mode.split(',')) {
  if (m.startsWith('band:')) {
    const [lhs, band] = m.slice(5).split('=');
    const [strategy, key] = lhs.split('.');
    (STRATEGY_BANDS as any)[strategy][key] = band;
  } else if (m.startsWith('aff:')) {
    const [lhs, n] = m.slice(4).split('=');
    const [strategy, kind] = lhs.split('.');
    (STRATEGY_AFFINITIES as any)[strategy][kind] = Number(n);
  }
}
const highTie = mode.split(',').find((m) => m.startsWith('hightie:'))?.slice(8);

type Offer = { player: string; round: number; ties: number[]; extra: boolean };
let offerLog: Offer[] = [];
let seatStrategies: string[] = [];
(globalThis as any).__offerHook = (G: any, ctx: any, offers: { commodity: string; destinationKey: string }[]) => {
  const strategy = seatStrategies[Number(ctx.currentPlayer)];
  let result = offers;
  let extra = false;
  if (highTie && (highTie === 'all' || highTie === strategy)) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const spec = generatePrivateContractSpec(G, ctx);
      if (!spec) continue;
      const dest = cities.get(spec.destinationKey);
      const pool = [...commodities.keys()].filter(
        (c) => !dest?.commodities.includes(c) && railroadTieValue({ destinationKey: spec.destinationKey, commodity: c }) >= 3
      );
      if (pool.length === 0) continue;
      const commodity = pool[Math.floor(Math.random() * pool.length)];
      result = [...offers, { commodity, destinationKey: spec.destinationKey }];
      extra = true;
      break;
    }
  }
  offerLog.push({ player: ctx.currentPlayer, round: ctx.round ?? 0, ties: result.map((o) => railroadTieValue(o)), extra });
  return result;
};

const rows: any[] = [];
for (let i = 0; i < games; i++) {
  const strategies = seating(seed, i, players);
  seatStrategies = strategies;
  offerLog = [];
  const result = await playGame({ strategies, seed: (seed + i * 104_729) >>> 0, maxRounds: 80 });
  const G = useGameStore.getState().G;
  for (const seat of result.seats as any[]) {
    const id = String(seat.playerID);
    const mine = G.contracts.filter((c: any) => c.playerID === id);
    const tiesOf = (c: any) => railroadTieValue(c);
    rows.push({
      game: i,
      rounds: result.rounds,
      strategy: seat.strategy,
      won: seat.won,
      deliveries: seat.deliveries,
      offers: offerLog.filter((o) => o.player === id),
      chosenPrivate: mine.filter((c: any) => c.type === 'private').map(tiesOf),
      fulfilledPrivate: mine.filter((c: any) => c.type === 'private' && c.fulfilled).map(tiesOf),
      fulfilledMarket: mine.filter((c: any) => c.type === 'market' && c.fulfilled).map(tiesOf),
      fulfilledHighExtra: 0,
    });
  }
  if ((i + 1) % 50 === 0) print(`${i + 1}/${games}`);
}
writeFileSync(out, JSON.stringify(rows));
print(`wrote ${out}`);
