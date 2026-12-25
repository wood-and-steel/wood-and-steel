import React from "react";
import type { GameState } from "../stores/gameStore";
import { BOARD_HEIGHT, BOARD_WIDTH, CITY_POINTS } from "../data/cityPoints";
import { routes } from "../data/routes";
import mapArtUrl from "../map/assets/map-plain.webp";
import { getIndieRouteOwners, MapRoutes } from "../map/MapRoutes";
import { MapTrack, type MapTrackOwner } from "../map/MapTrack";
import { boardLabels, type MiniMapCity } from "../map/miniMap";
import { getPlayerAvatarColor } from "../utils/playerAvatar";

/** City labels in board pixels at the closer zoom: about 14px on screen. */
const LABEL_SIZE = 82;
/** How much more of the board the farther zoom shows. Matches .trackMap__board--far in map.css. */
const FAR_SCALE = 11 / 6;
/** Rough average width of a character, relative to the font size. */
const CHAR_WIDTH = 0.5;

const labelCache = new Map<number, MiniMapCity[]>();

/** Every city's label at a zoom: the same for every map, so worked out once. */
function labelsAt(scale: number): MiniMapCity[] {
  let labels = labelCache.get(scale);
  if (!labels) {
    labels = boardLabels(Object.keys(CITY_POINTS), LABEL_SIZE * scale, 10 * scale);
    labelCache.set(scale, labels);
  }
  return labels;
}

/** A contract's destination: "Deliver coal" on a dark tag, on the side of the city away from its name. */
function ContractTag({ city, text, scale }: { city: MiniMapCity; text: string; scale: number }): React.ReactElement {
  const size = LABEL_SIZE * scale;
  const width = (text.length * CHAR_WIDTH + 0.8) * size;
  const height = size * 1.35;
  const gap = CITY_POINTS[city.name].r + size * 0.3;
  const top = city.labelY > city.y + size * 0.5 ? city.y - gap - height : city.y + gap;
  return (
    <g>
      <rect className="trackMap__tag" x={city.x - width / 2} y={top} width={width} height={height} rx={size * 0.2} />
      <text className="trackMap__tagText" x={city.x} y={top + size} fontSize={size} textAnchor="middle">
        {text}
      </text>
    </g>
  );
}

export interface TrackMapProps {
  G: GameState;
  playerID: string;
  /** Segments to draw as planned. */
  planned: readonly string[];
  /** Segments to center on, when they change or the zoom does. */
  focus: readonly string[];
  /** Contracts whose destinations to tag. */
  contracts: { commodity: string; destinationKey: string }[];
  zoomedOut: boolean;
  onToggleZoom: () => void;
}

/**
 * The board with everyone's track, scrolled to a route or plan. The sheet's text says everything
 * it shows, so the drawing itself is hidden from screen readers.
 */
export function TrackMap({
  G,
  playerID,
  planned,
  focus,
  contracts,
  zoomedOut,
  onToggleZoom,
}: TrackMapProps): React.ReactElement {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const scale = zoomedOut ? FAR_SCALE : 1;
  const labels = labelsAt(scale);

  const owners: MapTrackOwner[] = G.players.map(([id, p]) => ({
    id,
    color: getPlayerAvatarColor(id, p.avatarColor),
    segments: p.track ?? [],
  }));
  const mine = owners.find((o) => o.id === playerID) ?? { id: playerID, color: getPlayerAvatarColor(playerID), segments: [] };
  const indieKeys = [...getIndieRouteOwners(G).keys()];

  const commoditiesByCity = new Map<string, string[]>();
  for (const { commodity, destinationKey } of contracts) {
    commoditiesByCity.set(destinationKey, [...(commoditiesByCity.get(destinationKey) ?? []), commodity]);
  }

  const focusKey = focus.join("|");
  React.useLayoutEffect(() => {
    const box = scrollRef.current;
    const points = focusKey
      .split("|")
      .flatMap((key) => routes.get(key)?.cities ?? [])
      .map((city) => CITY_POINTS[city])
      .filter(Boolean);
    if (!box || points.length === 0) return;
    const perPixel = BOARD_WIDTH / box.scrollWidth;
    const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2 / perPixel;
    box.scrollLeft = middle(points.map((p) => p.x)) - box.clientWidth / 2;
    box.scrollTop = middle(points.map((p) => p.y)) - box.clientHeight / 2;
  }, [focusKey, zoomedOut]);

  return (
    <div className="trackMap">
      <div className="trackMap__scroll" ref={scrollRef} tabIndex={0} role="group" aria-label="Map. Scroll to move around it.">
        <svg
          className={`trackMap__board${zoomedOut ? " trackMap__board--far" : ""}`}
          viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
          aria-hidden="true"
        >
          <image href={mapArtUrl} width={BOARD_WIDTH} height={BOARD_HEIGHT} preserveAspectRatio="none" />
          <MapRoutes routes={indieKeys.map((key) => ({ key, kind: "indie" }))} scale={scale} />
          <MapTrack mine={mine} others={owners.filter((o) => o.id !== playerID)} planned={planned} scale={scale} />
          {labels.map((c) => (
            <text key={c.name} className="miniMap__label" x={c.labelX} y={c.labelY} fontSize={LABEL_SIZE * scale} textAnchor={c.anchor}>
              {c.name}
            </text>
          ))}
          {labels
            .filter((c) => commoditiesByCity.has(c.name))
            .map((c) => (
              <ContractTag key={c.name} city={c} text={`Deliver ${commoditiesByCity.get(c.name)!.join(", ")}`} scale={scale} />
            ))}
        </svg>
      </div>
      <button type="button" className="button trackMap__zoom" onClick={onToggleZoom}>
        {zoomedOut ? "Zoom in" : "Zoom out"}
      </button>
    </div>
  );
}
