/**
 * A player's upgrades as short labels, shared by the player app (Home, the player card) and the
 * board app's player trays. Pure: no stores or React.
 */
import type { PlayerProps, RegionCode } from '../stores/gameStore';
import { formatCommodity } from './playerBoard';
import { UPGRADE_NAMES, type UpgradeKey } from './rulesData';

const REGION_NAMES: Record<RegionCode, string> = {
  NW: 'Northwest',
  NC: 'North Central',
  NE: 'Northeast',
  SW: 'Southwest',
  SC: 'South Central',
  SE: 'Southeast',
};

type UpgradeFields = Pick<PlayerProps, 'upgrades' | 'hubCity' | 'railyardCity' | 'exchangeCommodity' | 'regionalOffice'>;

/** The Hub (with its city), the bought upgrades in order (Exchange with its commodity, Railyard with its city), then the Regional Office (with its region). */
export function upgradeLabels(player: UpgradeFields): string[] {
  return [
    ...(player.hubCity ? [`Hub · ${player.hubCity}`] : []),
    ...player.upgrades.map((u) =>
      u === 'commodities-exchange' && player.exchangeCommodity
        ? `${UPGRADE_NAMES[u]} · ${formatCommodity(player.exchangeCommodity)}`
        : u === 'railyard' && player.railyardCity
          ? `${UPGRADE_NAMES[u]} · ${player.railyardCity}`
          : UPGRADE_NAMES[u as UpgradeKey]
    ),
    ...(player.regionalOffice ? [`Regional Office · ${REGION_NAMES[player.regionalOffice]}`] : []),
  ];
}
