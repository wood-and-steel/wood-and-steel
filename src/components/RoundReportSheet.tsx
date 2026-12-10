import React from "react";
import { moneyValue, type Contract } from "../Contract";
import { routes as ROUTES } from "../data/routes";
import type { GameContext, GameState, ReportedContract, RoundReport } from "../stores/gameStore";
import { independentRailroadPrice } from "../stores/gameActions";
import { isOpenMarketContract } from "../stores/marketExpiration";
import { formatMoney } from "../utils/money";
import { BOARD_HEIGHT, BOARD_WIDTH } from "../data/cityPoints";
import mapArtUrl from "../map/assets/map-plain.webp";
import { MapRoutes } from "../map/MapRoutes";
import { miniMapsFor, type MiniMap } from "../map/miniMap";
import { displayRound } from "../utils/rounds";
import { Sheet } from "./Sheet";

export interface RoundReportSheetProps {
  report: RoundReport;
  G: GameState;
  ctx: GameContext;
  autoOpen: boolean;
  onAutoOpenChange: (on: boolean) => void;
  onClose: () => void;
}

function routeName(key: string): string {
  return ROUTES.get(key)?.cities.join(" – ") ?? key;
}

function contractName(c: Pick<Contract, "commodity" | "destinationKey">): string {
  return `${c.commodity.charAt(0).toUpperCase()}${c.commodity.slice(1)} to ${c.destinationKey}`;
}

function MiniMapView({ map, label }: { map: MiniMap; label: string }): React.ReactElement {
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

function RailroadGrowth({ name, added, G }: { name: string; added: string[]; G: GameState }): React.ReactElement {
  const railroad = G.independentRailroads[name];
  const newKeys = new Set(added);
  // A railroad acquired since the report is gone from G; its new routes are all there is to draw.
  const allKeys = railroad ? [...railroad.routes.map((r) => r.key), ...added] : added;
  const otherKeys = Object.values(G.independentRailroads)
    .filter((other) => other.name !== name)
    .flatMap((other) => other.routes.map((r) => r.key));
  const maps = miniMapsFor(allKeys, newKeys, otherKeys);
  const existing = railroad ? railroad.routes.filter((r) => !newKeys.has(r.key)).map((r) => routeName(r.key)) : [];
  const label = `${name}: ${existing.length > 0 ? `existing routes ${existing.join(", ")}; ` : ""}new ${
    added.length === 1 ? "route" : "routes"
  } ${added.map(routeName).join(", ")}`;
  const routeCount = railroad?.routes.length ?? 0;

  return (
    <div className="sheet__box roundReport__railroad">
      <div className="sheet__row">
        <strong>{name}</strong>
        <span className="sheet__label">
          {railroad
            ? `${routeCount} ${routeCount === 1 ? "route" : "routes"} · ${formatMoney(independentRailroadPrice(G, name))}`
            : "Acquired since"}
        </span>
      </div>
      {maps.map((map, i) => (
        <MiniMapView key={i} map={map} label={label} />
      ))}
      <span className="sheet__label">New: {added.map(routeName).join(", ")}</span>
    </div>
  );
}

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
    <div className="sheet__box roundReport__railroad">
      <div className="sheet__row">
        <strong>{name}</strong>
        <span className="sheet__label">
          {`${keys.length} ${keys.length === 1 ? "route" : "routes"} · ${formatMoney(independentRailroadPrice(G, name))}`}
        </span>
      </div>
      {maps.map((map, i) => (
        <MiniMapView key={i} map={map} label={label} />
      ))}
      <span className="sheet__label">{names}</span>
    </div>
  );
}

/**
 * The report of round 0 (the setup round) is the start-of-game report: every independent
 * railroad with its starting routes, and who goes first. It has no switch: it always opens.
 *
 * Any other report is what changed at the end of a round: the independent railroads that grew, each on a mini
 * map of the board art cropped to it (new routes highlighted, its other routes as on the
 * board, other railroads' faint), the market contracts that expired and replaced them, and who
 * starts the next round. A switch at the foot turns off opening it after every round, on this
 * device.
 */
export function RoundReportSheet({
  report,
  G,
  ctx,
  autoOpen,
  onAutoOpenChange,
  onClose,
}: RoundReportSheetProps): React.ReactElement {
  const grew = Object.entries(report.routesAdded);
  const lastRound = G.contracts.filter((c) => isOpenMarketContract(c) && c.roundsLeft !== undefined && c.roundsLeft <= 1);
  const hasMarketNews = report.marketExpired.length > 0 || report.marketAdded.length > 0 || lastRound.length > 0;
  const firstID = ctx.playOrder[0];
  const firstName = G.players.find(([id]) => id === firstID)?.[1].name ?? `Player ${firstID}`;
  const switchId = React.useId();
  const isStart = report.round === 0;
  // Railroads acquired during round 1 are gone from G, so the report lists only those still there.
  const startingRailroads = Object.keys(G.independentRailroads);
  // A new contract's face value, which depends only on its commodity and destination.
  const value = (c: ReportedContract) => formatMoney(moneyValue(c));

  return (
    <Sheet title={isStart ? "Start of game" : `End of round ${displayRound(report.round)}`} onClose={onClose}>
      {isStart ? (
        <>
          <p className="sheet__note">
            {startingRailroads.length > 0
              ? "The independent railroads and their starting routes. Draw them on the map."
              : "No independent railroads are left."}
          </p>
          {startingRailroads.map((name) => (
            <StartingRailroad key={name} name={name} G={G} />
          ))}
          {startingRailroads.length > 0 && (
            <div className="roundReport__legend" aria-hidden="true">
              <span>
                <i className="roundReport__swatch roundReport__swatch--new" />
                This railroad
              </span>
              <span>
                <i className="roundReport__swatch roundReport__swatch--faint" />
                Other railroads
              </span>
            </div>
          )}
        </>
      ) : grew.length > 0 ? (
        <>
          <p className="sheet__note">Independent railroads grew. Draw the new routes on the map.</p>
          {grew.map(([name, added]) => (
            <RailroadGrowth key={name} name={name} added={added} G={G} />
          ))}
          <div className="roundReport__legend" aria-hidden="true">
            <span>
              <i className="roundReport__swatch roundReport__swatch--new" />
              New
            </span>
            <span>
              <i className="roundReport__swatch" />
              Existing
            </span>
            <span>
              <i className="roundReport__swatch roundReport__swatch--faint" />
              Other railroads
            </span>
          </div>
        </>
      ) : (
        <p className="sheet__note">No independent railroads grew.</p>
      )}

      {hasMarketNews && (
        <div>
          <div className="sheet__subhead">Market</div>
          <div className="sheet__box">
            {report.marketExpired.map((c) => (
              <div key={c.id} className="sheet__row">
                <span>{contractName(c)}</span>
                <span className="contractRow__chip">Expired</span>
              </div>
            ))}
            {report.marketAdded.map((c) => (
              <div key={c.id} className="sheet__row">
                <span>New: {contractName(c)}</span>
                <span>{value(c)}</span>
              </div>
            ))}
            {lastRound.map((c) => (
              <div key={c.id} className="sheet__row">
                <span>{contractName(c)}</span>
                <span className="contractRow__chip contractRow__chip--expiring contractRow__chip--last">Last round</span>
              </div>
            ))}
          </div>
        </div>
      )}

      <div className="sheet__box">
        <div className="sheet__row">
          <span className="sheet__label">
            {isStart ? "Going first" : `Round ${displayRound(report.round + 1)} starts with`}
          </span>
          <strong>{firstName}</strong>
        </div>
        {report.goFirst !== undefined && report.goFirst === firstID && (
          <p className="sheet__note">{firstName} chose Go first next round.</p>
        )}
      </div>

      {!isStart && (
        <label className="roundReport__switch" htmlFor={switchId}>
          <span>Open this after every round</span>
          <input
            id={switchId}
            type="checkbox"
            role="switch"
            className="roundReport__switchInput"
            checked={autoOpen}
            onChange={(e: React.ChangeEvent<HTMLInputElement>) => onAutoOpenChange(e.target.checked)}
          />
        </label>
      )}

      <button type="button" className="button sheet__primary" onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}
