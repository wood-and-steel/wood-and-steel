/** Settling a bankruptcy: what a sale of track does to the game. The rules are in src/rules/bankruptcy.ts. */
import { citiesCutOff, pendingShortfall, type SoldSegment } from '../rules/bankruptcy';
import { networkCities } from '../rules/network';
import { withWestCoastSold } from '../rules/westCoast';
import type { GameState, PlayerProps } from './gameStore';

/** What a bankrupt player sold, and what had to go on their debt instead. */
export interface Sale {
  sold: SoldSegment[];
  total: number;
  borrowed: number;
}

/**
 * `G` with `playerID`'s bankruptcy settled: the Segments gone from their track, the cities that
 * cuts off gone from their active ones, anything raised past the shortfall in their cash, and the
 * sale in the round report.
 */
export function withSaleSettled(G: GameState, playerID: string, { sold, total, borrowed }: Sale): GameState {
  const shortfall = pendingShortfall(G, playerID);
  const report = G.roundReport;
  const player = G.players.find(([id]) => id === playerID)?.[1];
  if (shortfall === null || !report || !player) return G;

  const keys = sold.map(({ key }) => key);
  const track = player.track?.filter((key) => !keys.includes(key));
  const cutOff = citiesCutOff(player.track ?? [], keys);
  const gone = new Set(cutOff.map(({ city }) => city));
  const cities = player.activeCities.filter((city) => !gone.has(city));
  const acquired = player.acquiredTrack?.filter((key) => !keys.includes(key));
  const { acquiredTrack: _acquired, ...rest } = player;
  const after: PlayerProps = {
    ...rest,
    cash: player.cash + total + borrowed - shortfall,
    debt: player.debt + borrowed,
    // Contracts are measured from these, so there's always at least one.
    activeCities: cities.length > 0 || !track ? cities : [...networkCities(track)],
    ...(track && { track }),
    ...(acquired && acquired.length > 0 && { acquiredTrack: acquired }),
  };
  const players = G.players.map(([id, p]) => [id, id === playerID ? after : p] as [string, PlayerProps]);
  const settled = withWestCoastSold(G, { ...G, players }, playerID);
  const westCoastLost = G.westCoastFirst !== null && settled.westCoastFirst === null;
  return {
    ...settled,
    roundReport: {
      ...report,
      debtService: {
        ...report.debtService,
        [playerID]: {
          ...report.debtService![playerID],
          borrowed,
          sold,
          ...(cutOff.length > 0 && { cutOff }),
          ...(westCoastLost && { westCoastLost }),
        },
      },
    },
  };
}
