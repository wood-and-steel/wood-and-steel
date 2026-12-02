/**
 * A Markdown report of one game's turn log (docs/TURN_LOG.md): each player's pace (railroad ties
 * from contracts by round), when they bought their second engine and each faster one, when they
 * bought upgrades, and how they spent their turns. Pure, so it runs anywhere.
 */
import { startingPlayerBoard } from '../stores/playerDefaults';
import type { TurnLogEntry } from './turnLog';

export interface PlayerSummary {
  playerID: string;
  name: string;
  bot: boolean;
  turns: number;
  lastRound: number;
  contractTies: number;
  deliveries: number;
  tiesPerRound: number;
  roundTo20: number | null;
  roundTo40: number | null;
  secondEngineRound: number | null;
  /** Each new best engine and the round it arrived. */
  engines: { round: number; engine: string }[];
  /** Each upgrade and the round it was bought. */
  upgrades: { round: number; upgrade: string }[];
  /** Turns in which the player did each. */
  mix: {
    deliveries: number;
    doubleDeliveries: number;
    track: number;
    enginePurchases: number;
    upgrades: number;
    borrows: number;
    repays: number;
    acquisitions: number;
  };
  trackSpent: number;
  borrowed: number;
  finalCash: number;
  finalDebt: number;
}

const ENGINE_ORDER = ['john-bull', 'american', 'mogul', 'consolidation', 'prairie', 'pacific', 'mikado', 'mountain', 'challenger'];
const level = (engine: string | null) => (engine ? ENGINE_ORDER.indexOf(engine) : -1);
const best = (engines: (string | null)[]) => engines.reduce<string | null>((a, b) => (level(b) > level(a) ? b : a), null);

/** Entries grouped by player, each in turn order (round, then turn; ties keep the order given). */
export function byPlayer(entries: TurnLogEntry[]): Map<string, TurnLogEntry[]> {
  const groups = new Map<string, TurnLogEntry[]>();
  for (const entry of entries) {
    const list = groups.get(entry.playerID) ?? [];
    list.push(entry);
    groups.set(entry.playerID, list);
  }
  for (const list of groups.values()) list.sort((a, b) => a.round - b.round || a.turn - b.turn);
  return groups;
}

/**
 * A player's upgrades, including the Hub and Regional Office, which are kept in their own
 * fields rather than in `upgrades`.
 */
export function upgradesOf(entry: Pick<TurnLogEntry, 'upgrades' | 'hubCity' | 'regionalOffice'>): string[] {
  return [...entry.upgrades, ...(entry.hubCity ? ['hub'] : []), ...(entry.regionalOffice ? ['regional-office'] : [])];
}

/** How every player starts round 1, to compare the first logged turn with. */
function startingSnapshot(): Pick<TurnLogEntry, 'engines' | 'upgrades' | 'hubCity' | 'regionalOffice'> {
  const board = startingPlayerBoard();
  return { engines: [...board.engines], upgrades: [...board.upgrades], hubCity: null, regionalOffice: null };
}

export function summarizePlayer(given: TurnLogEntry[]): PlayerSummary {
  const turns = [...given].sort((a, b) => a.round - b.round || a.turn - b.turn);
  const last = turns[turns.length - 1];
  const firstRound = (test: (e: TurnLogEntry) => boolean) => turns.find(test)?.round ?? null;
  const engines: PlayerSummary['engines'] = [];
  const upgrades: PlayerSummary['upgrades'] = [];
  const mix = { deliveries: 0, doubleDeliveries: 0, track: 0, enginePurchases: 0, upgrades: 0, borrows: 0, repays: 0, acquisitions: 0 };
  let trackSpent = 0;
  let borrowed = 0;
  // A log that starts in round 1 starts from the starting board, so first-turn purchases count.
  let previous: Pick<TurnLogEntry, 'engines' | 'upgrades' | 'hubCity' | 'regionalOffice'> | null =
    turns[0].round <= 1 ? startingSnapshot() : null;
  for (const turn of turns) {
    const top = best(turn.engines);
    if (top && (engines.length === 0 || level(top) > level(engines[engines.length - 1].engine))) {
      engines.push({ round: turn.round, engine: top });
    }
    for (const upgrade of upgradesOf(turn)) {
      if (!upgrades.some((u) => u.upgrade === upgrade)) upgrades.push({ round: turn.round, upgrade });
    }
    const labels = turn.ledger.map((e) => e.label);
    const delivered = labels.filter((l) => l.startsWith('Delivered')).length;
    if (delivered > 0) mix.deliveries += 1;
    if (delivered > 1) mix.doubleDeliveries += 1;
    if (labels.includes('Paid for track')) mix.track += 1;
    if (labels.includes('Borrowed')) mix.borrows += 1;
    if (labels.includes('Repaid debt')) mix.repays += 1;
    if (labels.some((l) => l.startsWith('Acquired'))) mix.acquisitions += 1;
    // Engine and upgrade purchases share the "Bought …" label, so they're read from the snapshots.
    if (previous && JSON.stringify(previous.engines) !== JSON.stringify(turn.engines)) mix.enginePurchases += 1;
    if (previous && upgradesOf(turn).length > upgradesOf(previous).length) mix.upgrades += 1;
    for (const e of turn.ledger) {
      if (e.label === 'Paid for track') trackSpent -= e.amount;
      if (e.label === 'Borrowed') borrowed += e.amount;
    }
    previous = turn;
  }
  return {
    playerID: last.playerID,
    name: last.name,
    bot: last.bot,
    turns: turns.length,
    lastRound: last.round,
    contractTies: last.contractTies,
    deliveries: last.deliveries,
    tiesPerRound: last.contractTies / Math.max(1, last.round),
    roundTo20: firstRound((e) => e.contractTies >= 20),
    roundTo40: firstRound((e) => e.contractTies >= 40),
    secondEngineRound: firstRound((e) => e.engines.filter((x) => x !== null).length >= 2),
    engines,
    upgrades,
    mix,
    trackSpent,
    borrowed,
    finalCash: last.cash,
    finalDebt: last.debt,
  };
}

/** Contract ties at the end of each of `rounds` (the last entry at or before it). */
export function paceByRound(turns: TurnLogEntry[], rounds: number[]): (number | null)[] {
  const ordered = [...turns].sort((a, b) => a.round - b.round || a.turn - b.turn);
  return rounds.map((round) => {
    const upTo = ordered.filter((e) => e.round <= round);
    return upTo.length > 0 ? upTo[upTo.length - 1].contractTies : null;
  });
}

const dash = (x: number | null) => (x === null ? '–' : String(x));
const k = (x: number) => `$${Math.round(x / 1000)}k`;

export function turnLogReport(code: string, entries: TurnLogEntry[]): string {
  if (entries.length === 0) return `# Turn log ${code}\n\nNo turns logged for this game.\n`;
  const groups = [...byPlayer(entries).values()];
  const players = groups.map(summarizePlayer);
  const lastRound = Math.max(...players.map((p) => p.lastRound));
  const rounds = Array.from({ length: Math.ceil(lastRound / 5) }, (_, i) => Math.min((i + 1) * 5, lastRound));
  const label = (p: PlayerSummary) => `${p.name}${p.bot ? '' : ' (human)'}`;
  const lines = [
    `# Turn log ${code}`,
    '',
    `${entries.length} turns over ${lastRound} rounds. Ties are railroad ties from contracts (40 ends the game).`,
    '',
    '## Pace',
    '',
    '| Player | Ties per round | Round to 20 ties | Round to 40 ties | Deliveries | Final ties |',
    '|---|---|---|---|---|---|',
    ...players.map(
      (p) => `| ${label(p)} | ${p.tiesPerRound.toFixed(2)} | ${dash(p.roundTo20)} | ${dash(p.roundTo40)} | ${p.deliveries} | ${p.contractTies} |`
    ),
    '',
    '### Ties by round',
    '',
    `| Player | ${rounds.map((r) => `R${r}`).join(' | ')} |`,
    `|---|${rounds.map(() => '---').join('|')}|`,
    ...groups.map((turns, i) => `| ${label(players[i])} | ${paceByRound(turns, rounds).map(dash).join(' | ')} |`),
    '',
    '## Engines and upgrades',
    '',
    '| Player | Second engine | Best engine (round) | Upgrades (round) |',
    '|---|---|---|---|',
    ...players.map(
      (p) =>
        `| ${label(p)} | ${p.secondEngineRound === null ? 'never' : `round ${p.secondEngineRound}`} | ` +
        `${p.engines.map((e) => `${e.engine} (${e.round})`).join(', ')} | ${p.upgrades.map((u) => `${u.upgrade} (${u.round})`).join(', ') || '–'} |`
    ),
    '',
    '## Turns',
    '',
    'Turns in which each player did each thing. Two deliveries in a turn usually means both engines delivered in one Run Trains.',
    '',
    '| Player | Turns | Delivered | Delivered twice | Paid for track | Bought an engine | Bought an upgrade | Borrowed | Repaid | Acquired a railroad | Track spent | Borrowed total | Final cash / debt |',
    '|---|---|---|---|---|---|---|---|---|---|---|---|---|',
    ...players.map(
      (p) =>
        `| ${label(p)} | ${p.turns} | ${p.mix.deliveries} | ${p.mix.doubleDeliveries} | ${p.mix.track} | ${p.mix.enginePurchases} | ` +
        `${p.mix.upgrades} | ${p.mix.borrows} | ${p.mix.repays} | ${p.mix.acquisitions} | ${k(p.trackSpent)} | ${k(p.borrowed)} | ` +
        `${k(p.finalCash)} / ${k(p.finalDebt)} |`
    ),
    '',
  ];
  return lines.join('\n');
}
