/**
 * End-of-game scoring (the rulebook, End of the Game), from what the app knows: fulfilled
 * contracts, acquired independent railroads, and each player's engines and upgrades. The West Coast bonus goes to the
 * first player to build there, which only the table knows, so the players say who that was. Pure: no stores or React.
 */
import { railroadTieValue, type Contract } from '../Contract';
import { commodities } from '../data';
import type { PlayerProps } from '../stores/gameStore';
import { formatCommodity } from './playerBoard';
import {
  ACQUISITION_TIES,
  CHALLENGER_END_TIES,
  MONOPOLY_TIES,
  REGIONAL_OFFICE_END_TIES,
  WEST_COAST_END_TIES,
  breadthBonus,
  depthBonus,
} from './rulesData';

type ScoredPlayer = Pick<
  PlayerProps,
  'engines' | 'upgrades' | 'exchangeCommodity' | 'regionalOffice' | 'hubCity' | 'railroadsAcquired'
>;

export type FinalScoreLineKey =
  | 'contracts'
  | 'acquisitions'
  | 'breadth'
  | 'depth'
  | 'monopoly'
  | 'regionalOffice'
  | 'challenger'
  | 'westCoast';

export interface FinalScoreLine {
  key: FinalScoreLineKey;
  label: string;
  /** What earned it, e.g. "14 deliveries" or "Coal, delivered 4 times". */
  detail: string;
  ties: number;
}

export interface FinalScore {
  playerID: string;
  /** Contracts always; each end-of-game bonus (acquired railroads included) only when earned. */
  lines: FinalScoreLine[];
  total: number;
  /** Upgrades owned (the Hub and Regional Office included), the rulebook's second tiebreaker. */
  upgradeCount: number;
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * A player's railroad ties at the end of the game, line by line. `westCoastFirst` is the player who
 * reached the West Coast first, as the table answered (null or absent: nobody).
 */
export function finalScore(
  contracts: readonly Contract[],
  playerID: string,
  player: ScoredPlayer,
  westCoastFirst?: string | null
): FinalScore {
  const delivered = contracts.filter((c) => c.playerID === playerID && c.fulfilled);
  const counts = new Map<string, number>();
  for (const c of delivered) counts.set(c.commodity, (counts.get(c.commodity) ?? 0) + 1);
  // The most-delivered commodity; on a tie, the one delivered first.
  let most: [string, number] | null = null;
  for (const entry of counts) if (!most || entry[1] > most[1]) most = entry;

  const lines: FinalScoreLine[] = [
    {
      key: 'contracts',
      label: 'Contracts fulfilled',
      detail: plural(delivered.length, 'delivery', 'deliveries'),
      ties: delivered.reduce((sum, c) => sum + railroadTieValue(c), 0),
    },
  ];
  const bonus = (line: FinalScoreLine) => {
    if (line.ties > 0) lines.push(line);
  };
  bonus({
    key: 'acquisitions',
    label: 'Railroads acquired',
    detail: plural(player.railroadsAcquired, 'railroad', 'railroads'),
    ties: player.railroadsAcquired * ACQUISITION_TIES,
  });
  bonus({
    key: 'breadth',
    label: 'Breadth',
    detail: plural(counts.size, 'commodity', 'different commodities'),
    ties: breadthBonus(counts.size),
  });
  if (most) {
    bonus({
      key: 'depth',
      label: 'Depth',
      detail: `${formatCommodity(most[0])}, delivered ${plural(most[1], 'time', 'times')}`,
      ties: depthBonus(most[1]),
    });
  }
  const monopoly = player.upgrades.includes('commodities-exchange') ? player.exchangeCommodity : null;
  if (monopoly) {
    const suppliers = commodities.get(monopoly)?.cities.length ?? 0;
    bonus({
      key: 'monopoly',
      label: 'Monopoly',
      detail: `${formatCommodity(monopoly)}, ${suppliers} cities`,
      ties: MONOPOLY_TIES[suppliers] ?? 0,
    });
  }
  if (player.regionalOffice) {
    bonus({ key: 'regionalOffice', label: 'Regional Office', detail: '', ties: REGIONAL_OFFICE_END_TIES });
  }
  if (player.engines.includes('challenger')) {
    bonus({ key: 'challenger', label: '4-6-6-4 Challenger', detail: '', ties: CHALLENGER_END_TIES });
  }
  if (westCoastFirst === playerID) {
    bonus({ key: 'westCoast', label: 'West Coast', detail: 'first to reach it', ties: WEST_COAST_END_TIES });
  }

  return {
    playerID,
    lines,
    total: lines.reduce((sum, l) => sum + l.ties, 0),
    upgradeCount: player.upgrades.length + (player.hubCity ? 1 : 0) + (player.regionalOffice ? 1 : 0),
  };
}

export interface RankedScore extends FinalScore {
  /** 1 for the leader; players with the same total share a rank. */
  rank: number;
  /** Another player has the same total. */
  tied: boolean;
}

/**
 * Final scores, highest first. Equal totals share a rank: the rulebook breaks ties by most routes,
 * which only the table knows, so the app leaves them for the table.
 */
export function rankFinalScores(scores: readonly FinalScore[]): RankedScore[] {
  const sorted = [...scores].sort((a, b) => b.total - a.total);
  return sorted.map((s) => ({
    ...s,
    rank: sorted.findIndex((o) => o.total === s.total) + 1,
    tied: sorted.filter((o) => o.total === s.total).length > 1,
  }));
}
