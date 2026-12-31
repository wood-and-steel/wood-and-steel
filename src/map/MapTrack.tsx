/**
 * Players' track and one player's planned Segments drawn over the map art, for the player app's
 * Build track and commodity maps. Board pixels throughout (src/data/cityPoints.ts); the SVG's viewBox does the
 * zooming.
 */
import React from 'react';
import { CITY_POINTS } from '../data/cityPoints';
import { routes } from '../data/routes';
import { ownerSlots, trackPathD } from './trackPaths';

export interface MapTrackOwner {
  id: string;
  color: string;
  segments: readonly string[];
}

export interface MapTrackProps {
  /** The player whose map it is: their track is wider, on the route's own line, with their cities marked. */
  mine: MapTrackOwner;
  others: MapTrackOwner[];
  /** Segments `mine` plans to build, dashed. */
  planned: readonly string[];
  /** Multiplies every width, so track is as thick on screen however far the map is zoomed out. */
  scale: number;
  /** Whether to mark `mine`'s cities in their color. True by default. */
  markCities?: boolean;
}

/** Widths in board pixels at scale 1. */
const OTHER_WIDTH = 19;
const MINE_WIDTH = 28;
const CASING_WIDTH = 44;
const DASH = [30, 42];
const CITY_GROWTH = 8;
const CITY_RING = 12;

export function MapTrack({ mine, others, planned, scale, markCities = true }: MapTrackProps): React.ReactElement {
  const own = [...new Set([...mine.segments, ...planned])];
  const isOwn = new Set(own);
  const isPlanned = new Set(planned);
  const ownersByKey = new Map<string, MapTrackOwner[]>();
  for (const owner of others) {
    for (const key of owner.segments) ownersByKey.set(key, [...(ownersByKey.get(key) ?? []), owner]);
  }
  const ownCities = new Set(markCities ? own.flatMap((key) => routes.get(key)?.cities ?? []) : []);

  return (
    <g className="mapTrack">
      {[...ownersByKey].flatMap(([key, owners]) => {
        // This player's own line keeps the center, so everyone else's sits beside it. The gap grows
        // with the widths, or the casing under the player's line would cover theirs.
        const slots = ownerSlots(owners.length + (isOwn.has(key) ? 1 : 0), false).slice(isOwn.has(key) ? 1 : 0);
        return owners.map((owner, i) => (
          <path
            key={`${owner.id}|${key}`}
            className="mapTrack__line"
            d={trackPathD(key, slots[i] * scale) ?? undefined}
            stroke={owner.color}
            strokeWidth={OTHER_WIDTH * scale}
            data-owner={owner.id}
          />
        ));
      })}
      {own.map((key) => (
        <path
          key={`casing|${key}`}
          className="mapTrack__line mapTrack__line--casing"
          d={trackPathD(key, 0) ?? undefined}
          strokeWidth={CASING_WIDTH * scale}
        />
      ))}
      {own.map((key) => (
        <path
          key={key}
          className="mapTrack__line"
          d={trackPathD(key, 0) ?? undefined}
          stroke={mine.color}
          strokeWidth={MINE_WIDTH * scale}
          strokeDasharray={isPlanned.has(key) ? DASH.map((n) => n * scale).join(' ') : undefined}
          data-owner={mine.id}
          data-planned={isPlanned.has(key) ? key : undefined}
        />
      ))}
      {[...ownCities].filter((city) => CITY_POINTS[city]).map((city) => (
        <circle
          key={city}
          className="mapTrack__city"
          cx={CITY_POINTS[city].x}
          cy={CITY_POINTS[city].y}
          r={CITY_POINTS[city].r + CITY_GROWTH * scale}
          fill={mine.color}
          strokeWidth={CITY_RING * scale}
        />
      ))}
    </g>
  );
}
