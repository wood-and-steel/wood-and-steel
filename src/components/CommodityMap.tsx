import React from "react";
import { commodities } from "../data";
import { BOARD_HEIGHT, BOARD_WIDTH, CITY_POINTS } from "../data/cityPoints";
import mapArtUrl from "../map/assets/map-plain.webp";
import { MapTrack, type MapTrackOwner } from "../map/MapTrack";
import { boardLabels, type MiniMapCity } from "../map/miniMap";
import { networkCities } from "../rules/network";
import { formatCommodity } from "../rules/playerBoard";
import type { PlayerProps } from "../stores/gameStore";
import { getPlayerAvatarColor } from "../utils/playerAvatar";
import { CommodityIcon } from "./CommodityIcon";
import { Sheet } from "./Sheet";

/** City labels in board pixels: about 12px on a phone, 18px on the widest sheet. */
export const LABEL_SIZE = 240;
/** The dot on a supplying city, covering its printed circle, and the dot's white halo, in board pixels. */
const MARKER_GROWTH = 45;
const MARKER_HALO = 24;
/** The black ring left around the white center of a city outside the player's network, in board pixels. */
const MARKER_RING = 28;
/** How wide the player's track is (see MapTrack): thin enough to leave the printed cities showing. */
const TRACK_SCALE = 0.8;
/** How far past its printed circle a supplying city's dot reaches, halo included: labels keep clear of it. */
export const MARKER_CLEARANCE = MARKER_GROWTH + MARKER_HALO / 2;

/** Line art of the continental US: its outline, simplified. Decorative. */
export function MapIcon(): React.ReactElement {
  return (
    <svg className="mapIcon" viewBox="0 0 24 16" aria-hidden="true">
      <path d="M1 2.7L1.6 2.4 12.2 2.4 12.2 2.2 12.4 2.6 13.4 3.5 14.2 3.6 16.3 3.6 17.1 5.3 16.9 5.8 18.4 5.4 18.4 5.1 19.5 5 19.9 4.3 21.3 4.3 21.6 4.1 22.2 3.2 22.7 3.3 23 4.4 21.8 5 21.6 5.5 21.9 5.9 21.3 6 20.3 6.4 20.3 7 19.8 7.4 19.7 8.1 19.8 9 19 9.4 18.4 10 17.7 10.6 17.5 11.3 17.8 12.2 18 13.1 17.9 13.8 17.6 13.8 17.4 13.1 17 12.5 16.9 11.9 16.5 11.5 16 11.6 15.3 11.3 14.6 11.4 14.5 11.9 14 11.9 13.5 11.7 12.7 11.7 12.3 12 11.5 12.6 11.5 13.4 10.7 13.1 9.9 11.6 9.3 12 8.7 11.6 7.9 10.6 7.3 10.6 7.3 10.9 6.2 10.9 4.8 10.3 3.9 10.3 3.4 9.6 2.6 9.3 2.1 8.3 1.8 7.8 1.3 6.8 1.2 5.9 1.1 5.3 1.3 3.7Z" />
    </svg>
  );
}

/** A player's track as the map draws it, or undefined in a game that doesn't record track. */
export function playerTrack(playerID: string, player: PlayerProps): MapTrackOwner | undefined {
  return player.track && { id: playerID, color: getPlayerAvatarColor(playerID, player.avatarColor), segments: player.track };
}

/** A section below the map listing cities. With none, it says `emptyText`, or is left out without one. */
function CitySection({ heading, cities, emptyText }: { heading: string; cities: string[]; emptyText?: string }): React.ReactElement | null {
  const headingId = React.useId();
  if (cities.length === 0 && !emptyText) return null;
  return (
    <div className="infoSection" role="group" aria-labelledby={headingId}>
      <h3 className="infoSection__heading" id={headingId}>
        {heading}
      </h3>
      <p className="sheet__message">{cities.length > 0 ? cities.join(", ") : <em>{emptyText}</em>}</p>
    </div>
  );
}

export interface CommodityMapSheetProps {
  commodity: string;
  /**
   * The player's track (see playerTrack), to draw it and show which cities are in their network: a
   * solid dot in their color for those, a black ring for the others, and a section listing each
   * below the map. Without it every dot is solid red.
   */
  mine?: MapTrackOwner;
  /** Back to the sheet the map was opened from. */
  onBack: () => void;
}

/**
 * The whole board with every city that supplies a commodity marked and named. Opens over the
 * sheet it was opened from (the Commodities Exchange picker, a contract's sources, the private
 * contract offers). Its Close button, a backdrop tap and Escape all go back to that sheet as it
 * was left: the map never closes the sheet underneath.
 */
export function CommodityMapSheet({ commodity, mine, onBack }: CommodityMapSheetProps): React.ReactElement {
  const cities: string[] = React.useMemo(() => (commodities.get(commodity)?.cities ?? ([] as string[])).filter((c: string) => CITY_POINTS[c]), [commodity]);
  const labels: MiniMapCity[] = React.useMemo(() => boardLabels(cities, LABEL_SIZE, MARKER_CLEARANCE), [cities]);
  const name = formatCommodity(commodity);
  const network = React.useMemo(() => (mine ? networkCities(mine.segments) : null), [mine]);
  const reached = network ? cities.filter((city) => network.has(city)) : [];
  const unreached = network ? cities.filter((city) => !network.has(city)) : [];

  return (
    <Sheet
      title={
        <span className="commodityMap__title">
          <CommodityIcon commodity={commodity} />
          <span>{name} · Available in</span>
        </span>
      }
      onClose={onBack}
    >
      <svg
        className="miniMap commodityMap"
        viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
        role="img"
        aria-label={cities.length > 0 ? `Map of ${cities.join(", ")}` : "Map: no city supplies it"}
      >
        <image href={mapArtUrl} width={BOARD_WIDTH} height={BOARD_HEIGHT} preserveAspectRatio="none" />
        {/* No dots on their cities: they'd look like the suppliers'. */}
        {mine && <MapTrack mine={mine} others={[]} planned={[]} scale={TRACK_SCALE} markCities={false} />}
        {cities.map((city) => (
          <circle
            key={city}
            className={`commodityMap__marker${!network ? " commodityMap__marker--plain" : network.has(city) ? "" : " commodityMap__marker--unconnected"}`}
            fill={network?.has(city) ? mine?.color : undefined}
            cx={CITY_POINTS[city].x}
            cy={CITY_POINTS[city].y}
            r={CITY_POINTS[city].r + MARKER_GROWTH}
            strokeWidth={MARKER_HALO}
          />
        ))}
        {unreached.map((city) => (
          <circle
            key={city}
            className="commodityMap__center"
            cx={CITY_POINTS[city].x}
            cy={CITY_POINTS[city].y}
            r={CITY_POINTS[city].r + MARKER_GROWTH - MARKER_HALO / 2 - MARKER_RING}
          />
        ))}
        {labels.map((c) => (
          <text key={c.name} className="miniMap__label" x={c.labelX} y={c.labelY} fontSize={LABEL_SIZE} textAnchor={c.anchor}>
            {c.name}
          </text>
        ))}
      </svg>
      {/* Shown even with none of its cities, except in a game that doesn't record track, where the app can't tell. */}
      {network && cities.length > 0 && <CitySection heading="In your network" cities={reached} emptyText="No cities" />}
      <CitySection heading="Not connected" cities={unreached} />
      {cities.length === 0 && <p className="sheet__note">No city supplies it.</p>}
    </Sheet>
  );
}

export interface CommodityMapButtonProps {
  commodity: string;
  /** The player's track, to show their network (see CommodityMapSheet). */
  mine?: MapTrackOwner;
  /** Extra class for where the button sits. */
  className?: string;
}

/** The map icon, which opens the commodity map over the current sheet. */
export function CommodityMapButton({ commodity, mine, className }: CommodityMapButtonProps): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        className={`plainButton sheet__iconButton commodityMapButton${className ? ` ${className}` : ""}`}
        aria-label={`Map of where ${formatCommodity(commodity)} is available`}
        title="Show on the map"
        onClick={() => setOpen(true)}
      >
        <MapIcon />
      </button>
      {open && <CommodityMapSheet commodity={commodity} mine={mine} onBack={() => setOpen(false)} />}
    </>
  );
}
