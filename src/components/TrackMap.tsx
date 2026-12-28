import React from "react";
import { flushSync } from "react-dom";
import type { GameState } from "../stores/gameStore";
import { BOARD_HEIGHT, BOARD_WIDTH, CITY_POINTS } from "../data/cityPoints";
import { routes } from "../data/routes";
import mapArtUrl from "../map/assets/map-plain.webp";
import { getIndieRouteOwners, MapRoutes } from "../map/MapRoutes";
import { MapTrack, type MapTrackOwner } from "../map/MapTrack";
import { boardLabels, type MiniMapCity } from "../map/miniMap";
import { getPlayerAvatarColor } from "../utils/playerAvatar";

/** City labels in board pixels at scale 1: about 14px on screen. */
const LABEL_SIZE = 82;
/** The board's width on screen at scale 1: 6 board pixels to one. */
const BOARD_REM = 69.375;
/**
 * A map's scale is how much more of the board it shows than at the closer of the button's two
 * zooms, so 2 is twice as far out. Pinching goes anywhere from CLOSEST_SCALE to FAR_SCALE.
 */
export const NEAR_SCALE = 1;
export const FAR_SCALE = 11 / 6;
const CLOSEST_SCALE = 0.5;
/** Past this, the button zooms in rather than out: halfway between its two zooms. */
const HALFWAY_SCALE = Math.sqrt(NEAR_SCALE * FAR_SCALE);
/** How fast Ctrl + wheel zooms, which is also how browsers report a trackpad pinch. */
const WHEEL_SENSITIVITY = 0.005;

const clampScale = (scale: number): number => Math.min(FAR_SCALE, Math.max(CLOSEST_SCALE, scale));

export interface TrackMapProps {
  G: GameState;
  playerID: string;
  /** Segments to draw as planned. */
  planned: readonly string[];
  /** Segments to center on, when they change or the button zooms. */
  focus: readonly string[];
  scale: number;
  onScale: (scale: number) => void;
}

/**
 * Pinching the map zooms it, around the point between the fingers, instead of the page. So does
 * Ctrl + wheel. One finger is left to the browser, to scroll. `zoomTo` gets the new scale, and must
 * have drawn it by the time it returns.
 *
 * Native listeners, because React's touchmove and wheel are passive and can't stop the page zooming.
 */
function usePinchZoom(boxRef: React.RefObject<HTMLElement>, scale: number, zoomTo: (scale: number) => void): void {
  const latest = React.useRef({ scale, zoomTo });
  latest.current = { scale, zoomTo };

  React.useEffect(() => {
    const box = boxRef.current;
    if (!box) return;

    /** Where a point on screen is, from the map's top left corner. */
    const within = (clientX: number, clientY: number) => {
      const rect = box.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };
    /** The point of the board there, as a share of its width and height. */
    const boardPoint = ({ x, y }: { x: number; y: number }) => ({
      x: (box.scrollLeft + x) / box.scrollWidth,
      y: (box.scrollTop + y) / box.scrollHeight,
    });
    /** Zooms with a point of the board held at a place in the map. */
    const zoom = (next: number, point: { x: number; y: number }, at: { x: number; y: number }) => {
      latest.current.zoomTo(clampScale(next));
      box.scrollLeft = point.x * box.scrollWidth - at.x;
      box.scrollTop = point.y * box.scrollHeight - at.y;
    };

    let pinch: { ids: string; distance: number; scale: number; point: { x: number; y: number } } | null = null;

    const onTouch = (event: TouchEvent) => {
      if (event.touches.length < 2) {
        pinch = null;
        return;
      }
      if (event.cancelable) event.preventDefault();
      const [a, b] = [event.touches[0], event.touches[1]];
      const ids = `${a.identifier} ${b.identifier}`;
      const at = within((a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
      const distance = Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
      // A different pair of fingers is a new pinch
      if (pinch?.ids !== ids) pinch = { ids, distance, scale: latest.current.scale, point: boardPoint(at) };
      else zoom((pinch.scale * pinch.distance) / distance, pinch.point, at);
    };

    const onWheel = (event: WheelEvent) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      const at = within(event.clientX, event.clientY);
      zoom(latest.current.scale * Math.exp(event.deltaY * WHEEL_SENSITIVITY), boardPoint(at), at);
    };

    const touchEvents = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;
    for (const type of touchEvents) box.addEventListener(type, onTouch, { passive: false });
    box.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      for (const type of touchEvents) box.removeEventListener(type, onTouch);
      box.removeEventListener("wheel", onWheel);
    };
  }, [boxRef]);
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
  scale,
  onScale,
}: TrackMapProps): React.ReactElement {
  const scrollRef = React.useRef<HTMLDivElement>(null);
  const zoomedOut = scale > HALFWAY_SCALE;
  const labels: MiniMapCity[] = React.useMemo(
    () => boardLabels(Object.keys(CITY_POINTS), LABEL_SIZE * scale, 10 * scale),
    [scale]
  );

  const owners: MapTrackOwner[] = G.players.map(([id, p]) => ({
    id,
    color: getPlayerAvatarColor(id, p.avatarColor),
    segments: p.track ?? [],
  }));
  const mine = owners.find((o) => o.id === playerID) ?? { id: playerID, color: getPlayerAvatarColor(playerID), segments: [] };
  const indieKeys = [...getIndieRouteOwners(G).keys()];

  /** Whether a pinch is setting the scale, which keeps its own place rather than centering. */
  const pinching = React.useRef(false);
  usePinchZoom(scrollRef, scale, (next) => {
    pinching.current = true;
    flushSync(() => onScale(next));
    pinching.current = false;
  });

  const focusKey = focus.join("|");
  React.useLayoutEffect(() => {
    if (pinching.current) return;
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
  }, [focusKey, scale]);

  return (
    <div className="trackMap">
      <div className="trackMap__scroll" ref={scrollRef} tabIndex={0} role="group" aria-label="Map. Scroll to move around it.">
        <svg
          className="trackMap__board"
          width={`${BOARD_REM / scale}rem`}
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
        </svg>
      </div>
      <button
        type="button"
        className="button button--icon trackMap__zoom"
        aria-label={zoomedOut ? "Zoom in" : "Zoom out"}
        onClick={() => onScale(zoomedOut ? NEAR_SCALE : FAR_SCALE)}
      >
        <svg className="sheet__icon" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="6.75" cy="6.75" r="5.25" />
          <path d={`M10.5 10.5 14.5 14.5M4.5 6.75h4.5${zoomedOut ? "M6.75 4.5v4.5" : ""}`} />
        </svg>
      </button>
    </div>
  );
}
