import React from "react";
import { BOARD_HEIGHT, BOARD_WIDTH } from "../data/cityPoints";
import mapArtUrl from "../map/assets/map-plain.webp";
import { MapRoutes } from "../map/MapRoutes";
import type { MiniMap } from "../map/miniMap";

/** One mini map: the board art cropped to a railroad, with its routes and city names. */
export function MiniMapView({ map, label }: { map: MiniMap; label: string }): React.ReactElement {
  return (
    <svg className="miniMap" viewBox={map.viewBox} role="img" aria-label={label}>
      <image href={mapArtUrl} width={BOARD_WIDTH} height={BOARD_HEIGHT} preserveAspectRatio="none" />
      <MapRoutes routes={map.routes} scale={map.routeScale} />
      {map.cities.map((c) => (
        <text key={c.name} className="miniMap__label" x={c.labelX} y={c.labelY} fontSize={map.fontSize} textAnchor={c.anchor}>
          {c.name}
        </text>
      ))}
    </svg>
  );
}
