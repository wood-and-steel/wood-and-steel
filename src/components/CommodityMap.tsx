import React from "react";
import { commodities } from "../data";
import { BOARD_HEIGHT, BOARD_WIDTH, CITY_POINTS } from "../data/cityPoints";
import mapArtUrl from "../map/assets/map-plain.webp";
import { boardLabels, type MiniMapCity } from "../map/miniMap";
import { formatCommodity } from "../rules/playerBoard";
import { CommodityIcon } from "./CommodityIcon";
import { Sheet } from "./Sheet";

/** City labels in board pixels: about 12px on a phone, 18px on the widest sheet. */
const LABEL_SIZE = 240;
/** The dot on a supplying city, covering its printed circle, and the dot's white halo, in board pixels. */
const MARKER_GROWTH = 45;
const MARKER_HALO = 24;

/** Line art of the board: its frame, the Pacific coast, the Gulf and Atlantic coasts around Florida, and the Great Lakes. Decorative. */
export function MapIcon(): React.ReactElement {
  return (
    <svg className="mapIcon" viewBox="0 0 24 16" aria-hidden="true">
      <rect x="1" y="1" width="22" height="14" rx="1.5" />
      <path d="M3 1C3.4 1.8 3.4 2.6 2.9 3.6 2.3 4.8 1.6 6.4 1.7 7.6 1.8 8.8 2.6 9.6 3.4 10.7 4.1 11.7 4.6 13.2 4.9 15" />
      <path d="M11.6 15C11.8 14.1 12 13.6 12.6 13.4 13.6 13.1 15.6 13.4 16.6 12.9 17.3 12.6 17.8 12.9 18 13.4L18.7 14.4C19 14.6 19.4 14.3 19.3 13.8 19.1 13 18.5 12.2 18.6 11.6 18.8 10.6 19.9 10 19.9 9 19.9 8.2 20.2 7.3 20.6 6.8 21.1 6.2 21.6 6 21.5 5.2 21.6 4.4 22.3 4 23 3.6" />
      <path d="M12.6 3.5C13.6 3.1 14.6 3.2 15.2 3.6M15.3 4.4C15.1 5 15.2 5.6 15.4 6.1M16.1 4.4C16.5 4.8 16.6 5.4 17 5.8 17.5 6.1 18 5.9 18.4 5.7" />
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
  const labels: MiniMapCity[] = React.useMemo(() => boardLabels(cities, LABEL_SIZE), [cities]);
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
