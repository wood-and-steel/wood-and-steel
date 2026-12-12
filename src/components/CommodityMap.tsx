import React from "react";
import { commodities } from "../data";
import { BOARD_HEIGHT, BOARD_WIDTH, CITY_POINTS } from "../data/cityPoints";
import mapArtUrl from "../map/assets/map-plain.webp";
import { boardLabels, type MiniMapCity } from "../map/miniMap";
import { formatCommodity } from "../rules/playerBoard";
import { CommodityIcon } from "./CommodityIcon";
import { Sheet } from "./Sheet";

/** City labels in board pixels: about 12px on a phone, 18px on the widest sheet. */
export const LABEL_SIZE = 240;
/** The dot on a supplying city, covering its printed circle, and the dot's white halo, in board pixels. */
const MARKER_GROWTH = 45;
const MARKER_HALO = 24;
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

export interface CommodityMapSheetProps {
  commodity: string;
  /** Back to the sheet the map was opened from. */
  onBack: () => void;
  /** Closes the map and the sheet it was opened from. */
  onClose: () => void;
}

/**
 * The whole board with every city that supplies a commodity marked and named. Opens over the
 * sheet it was opened from (the Commodities Exchange picker, a contract's sources, the private
 * contract offers), which Back returns to as it was left.
 */
export function CommodityMapSheet({ commodity, onBack, onClose }: CommodityMapSheetProps): React.ReactElement {
  const cities: string[] = React.useMemo(() => (commodities.get(commodity)?.cities ?? ([] as string[])).filter((c: string) => CITY_POINTS[c]), [commodity]);
  const labels: MiniMapCity[] = React.useMemo(() => boardLabels(cities, LABEL_SIZE, MARKER_CLEARANCE), [cities]);
  const name = formatCommodity(commodity);

  return (
    <Sheet
      title={
        <span className="commodityMap__title">
          <CommodityIcon commodity={commodity} />
          <span>{name} · Available in</span>
        </span>
      }
      onBack={onBack}
      onClose={onClose}
    >
      <svg
        className="miniMap commodityMap"
        viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
        role="img"
        aria-label={cities.length > 0 ? `Map of ${cities.join(", ")}` : "Map: no city supplies it"}
      >
        <image href={mapArtUrl} width={BOARD_WIDTH} height={BOARD_HEIGHT} preserveAspectRatio="none" />
        {cities.map((city) => (
          <circle
            key={city}
            className="commodityMap__marker"
            cx={CITY_POINTS[city].x}
            cy={CITY_POINTS[city].y}
            r={CITY_POINTS[city].r + MARKER_GROWTH}
            strokeWidth={MARKER_HALO}
          />
        ))}
        {labels.map((c) => (
          <text key={c.name} className="miniMap__label" x={c.labelX} y={c.labelY} fontSize={LABEL_SIZE} textAnchor={c.anchor}>
            {c.name}
          </text>
        ))}
      </svg>
      {cities.length === 0 && <p className="sheet__note">No city supplies it.</p>}
    </Sheet>
  );
}

export interface CommodityMapButtonProps {
  commodity: string;
  /** Closes the sheet the button is in; the map's Close button closes both. Omit to close only the map. */
  onClose?: () => void;
  /** Extra class for where the button sits. */
  className?: string;
}

/** The map icon, which opens the commodity map over the current sheet. */
export function CommodityMapButton({ commodity, onClose, className }: CommodityMapButtonProps): React.ReactElement {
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
      {open && <CommodityMapSheet commodity={commodity} onBack={() => setOpen(false)} onClose={onClose ?? (() => setOpen(false))} />}
    </>
  );
}
