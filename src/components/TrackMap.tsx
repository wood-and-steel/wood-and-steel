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

/** How long the map takes to pan from one route to the next. */
const PAN_MS = 300;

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
function usePinchZoom(
  boxRef: React.RefObject<HTMLElement>,
  boardRef: React.RefObject<SVGSVGElement>,
  scale: number,
  zoomTo: (scale: number) => void
): void {
  const latest = React.useRef({ scale, zoomTo });
  latest.current = { scale, zoomTo };

  React.useEffect(() => {
    const box = boxRef.current;
    const board = boardRef.current;
    if (!box || !board) return;

    /** Where a point on screen is, from the map's top left corner. */
    const within = (clientX: number, clientY: number) => {
      const rect = box.getBoundingClientRect();
      return { x: clientX - rect.left, y: clientY - rect.top };
    };
    /** The point of the board there, as a share of its width and height. */
    const boardPoint = ({ x, y }: { x: number; y: number }) => {
      // Not the box's scrollWidth, which is its own width when the board is narrower
      const { width, height } = board.getBoundingClientRect();
      return { x: (box.scrollLeft + x) / width, y: (box.scrollTop + y) / height };
    };
    /** Zooms with a point of the board held at a place in the map. */
    const zoom = (next: number, point: { x: number; y: number }, at: { x: number; y: number }) => {
      latest.current.zoomTo(clampScale(next));
      const { width, height } = board.getBoundingClientRect();
      box.scrollLeft = point.x * width - at.x;
      box.scrollTop = point.y * height - at.y;
    };

    let pinch: { ids: string; distance: number; scale: number; point: { x: number; y: number } } | null = null;

    const onTouch = (event: TouchEvent) => {
      // Only fingers on the map: one resting elsewhere on the screen doesn't make a scroll a pinch
      const fingers = event.targetTouches;
      box.classList.toggle("trackMap__scroll--pinching", fingers.length >= 2);
      if (fingers.length < 2) {
        pinch = null;
        return;
      }
      if (event.cancelable) event.preventDefault();
      const [a, b] = [fingers[0], fingers[1]];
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
  }, [boxRef, boardRef]);
}

/**
 * Moves the map to a scroll position. `pan` glides there, easing out, unless it's more than one map
 * view away, a finger is on the map or the device asks for reduced motion; `jump` goes straight
 * there. Either replaces a pan already under way, and so does anything the player does on the map.
 */
function usePan(boxRef: React.RefObject<HTMLElement>): {
  pan: (left: number, top: number) => void;
  jump: (left: number, top: number) => void;
} {
  const frame = React.useRef(0);
  /** Whether a finger is on the map: a pan would fight its scroll or pinch. */
  const touching = React.useRef(false);

  React.useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const stop = () => cancelAnimationFrame(frame.current);
    const events = ["pointerdown", "touchstart", "wheel", "keydown"] as const;
    const onTouch = (event: TouchEvent) => {
      touching.current = event.targetTouches.length > 0;
    };
    const touchEvents = ["touchstart", "touchend", "touchcancel"] as const;
    for (const type of events) box.addEventListener(type, stop, { passive: true });
    for (const type of touchEvents) box.addEventListener(type, onTouch, { passive: true });
    return () => {
      stop();
      for (const type of events) box.removeEventListener(type, stop);
      for (const type of touchEvents) box.removeEventListener(type, onTouch);
    };
  }, [boxRef]);

  return React.useMemo(() => {
    const jump = (left: number, top: number) => {
      cancelAnimationFrame(frame.current);
      const box = boxRef.current;
      if (!box) return;
      box.scrollLeft = left;
      box.scrollTop = top;
    };
    const pan = (toLeft: number, toTop: number) => {
      const box = boxRef.current;
      if (!box) return;
      // As far as the map really scrolls, or a route near the board's edge would stop short of easing
      const left = Math.max(0, Math.min(toLeft, box.scrollWidth - box.clientWidth));
      const top = Math.max(0, Math.min(toTop, box.scrollHeight - box.clientHeight));
      const from = { left: box.scrollLeft, top: box.scrollTop };
      const tooFar = Math.abs(left - from.left) > box.clientWidth || Math.abs(top - from.top) > box.clientHeight;
      if (tooFar || touching.current || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
        jump(left, top);
        return;
      }
      cancelAnimationFrame(frame.current);
      // Timed from the first frame, which shows the new route before the map moves
      let start: number | undefined;
      const step = (now: number) => {
        start ??= now;
        const progress = Math.min(1, (now - start) / PAN_MS);
        const eased = 1 - (1 - progress) ** 3;
        box.scrollLeft = from.left + (left - from.left) * eased;
        box.scrollTop = from.top + (top - from.top) * eased;
        if (progress < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    };
    return { pan, jump };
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
  const boardRef = React.useRef<SVGSVGElement>(null);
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
  usePinchZoom(scrollRef, boardRef, scale, (next) => {
    pinching.current = true;
    flushSync(() => onScale(next));
    pinching.current = false;
  });

  const { pan, jump } = usePan(scrollRef);
  /** The scale last drawn: none before the map opens. */
  const drawnScale = React.useRef<number | null>(null);
  const focusKey = focus.join("|");
  React.useLayoutEffect(() => {
    // Only a change of route pans: opening the map and zooming it go straight there
    const move = drawnScale.current === scale ? pan : jump;
    drawnScale.current = scale;
    if (pinching.current) return;
    const box = scrollRef.current;
    const board = boardRef.current;
    const points = focusKey
      .split("|")
      .flatMap((key) => routes.get(key)?.cities ?? [])
      .map((city) => CITY_POINTS[city])
      .filter(Boolean);
    if (!box || !board || points.length === 0) return;
    const perPixel = BOARD_WIDTH / board.getBoundingClientRect().width;
    const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2 / perPixel;
    move(middle(points.map((p) => p.x)) - box.clientWidth / 2, middle(points.map((p) => p.y)) - box.clientHeight / 2);
  }, [focusKey, scale, pan, jump]);

  return (
    <div className="trackMap">
      <div className="trackMap__scroll" ref={scrollRef} tabIndex={0} role="group" aria-label="Map. Scroll to move around it.">
        <svg
          ref={boardRef}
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
