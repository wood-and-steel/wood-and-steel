import React from "react";
import { miniMapsFor } from "../map/miniMap";
import type { GameState } from "../stores/gameStore";
import { routeName } from "../utils/routeName";
import { MiniMapView } from "./MiniMapView";

/** A railroad at the start of the game, its starting routes highlighted on a mini map. */
function StartingRailroad({ name, G }: { name: string; G: GameState }): React.ReactElement {
  const keys = G.independentRailroads[name]?.routes.map((r) => r.key) ?? [];
  const otherKeys = Object.values(G.independentRailroads)
    .filter((other) => other.name !== name)
    .flatMap((other) => other.routes.map((r) => r.key));
  const maps = miniMapsFor(keys, new Set(keys), otherKeys);
  const names = keys.map(routeName).join(", ");
  const label = `${name}: starting ${keys.length === 1 ? "route" : "routes"} ${names}`;

  return (
    <div className="roundReport__railroad">
      <strong>{name}</strong>
      {maps.map((map, i) => (
        <MiniMapView key={i} map={map} label={label} />
      ))}
      <span className="sheet__label">{names}</span>
    </div>
  );
}

/**
 * Every independent railroad with its starting routes: during setup, so players can choose their
 * starting cities by where the railroads are, and in the start-of-game report.
 */
export function StartingRailroads({ G }: { G: GameState }): React.ReactElement {
  return (
    <div className="roundReport__railroads">
      {Object.keys(G.independentRailroads).map((name) => (
        <StartingRailroad key={name} name={name} G={G} />
      ))}
    </div>
  );
}
