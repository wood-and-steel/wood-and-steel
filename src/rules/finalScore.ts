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
  AUTOMATIC_LOAN_TIES,
  CHALLENGER_END_TIES,
  MONOPOLY_TIES,
  REGIONAL_OFFICE_END_TIES,
  WEST_COAST_END_TIES,
} from './rulesData';

type ScoredPlayer = Pick<
  PlayerProps,
  'engines' | 'upgrades' | 'exchangeCommodity' | 'regionalOffice' | 'hubCity' | 'railroadsAcquired' | 'automaticLoans'
>;

export type FinalScoreLineKey =
  | 'contracts'
  | 'acquisitions'
  | 'monopoly'
  | 'regionalOffice'
  | 'challenger'
  | 'westCoast'
  | 'automaticLoans';

export interface FinalScoreLine {
  key: FinalScoreLineKey;
  label: string;
  /** What earned it, e.g. "14 deliveries" or "Coal, 6 cities". */
  detail: string;
  ties: number;
}

export interface FinalScore {
  playerID: string;
  /** Contracts always; each end-of-game bonus (acquired railroads included) or penalty only when there is one. */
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
  const monopoly = player.upgrades.includes('commodities-exchange') ? player.exchangeCommodity : null;
  if (monopoly) {
    const suppliers = commodities.get(monopoly)?.cities.length ?? 0;
    bonus({
      key: 'monopoly',
      label: 'Monopoly',
      detail: `${formatCommodity(monopoly)}, ${suppliers} cities`,
      ties: MONOPOLY_TIES[monopoly] ?? 0,
    });
  }
  if (player.regionalOffice) {
    bonus({ key: 'regionalOffice', label: 'Regional Office', detail: '', ties: REGIONAL_OFFICE_END_TIES });
  }
  const challengers = player.engines.filter((e) => e === 'challenger').length;
  if (challengers > 0) {
    bonus({
      key: 'challenger',
      label: '4-6-6-4 Challenger',
      detail: challengers > 1 ? plural(challengers, 'engine', 'engines') : '',
      ties: challengers * CHALLENGER_END_TIES,
    });
  }
  if (westCoastFirst === playerID) {
    bonus({ key: 'westCoast', label: 'West Coast', detail: 'first to reach it', ties: WEST_COAST_END_TIES });
  }
  if (player.automaticLoans > 0) {
    lines.push({
      key: 'automaticLoans',
      label: 'Automatic loans',
      detail: `${plural(player.automaticLoans, 'loan', 'loans')} to pay debt service`,
      ties: player.automaticLoans * AUTOMATIC_LOAN_TIES,
    });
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
