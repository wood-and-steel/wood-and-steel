import React from "react";
import type { GameState, PlayerProps } from "../stores/gameStore";
import type { Moves } from "../stores/moves";
import { independentRailroadPrice } from "../stores/gameActions";
import { routes } from "../data";
import { ActionsSpentNote, ListRow, Price, Sheet } from "./Sheet";

export interface AcquireRailroadSheetProps {
  G: GameState;
  player: PlayerProps;
  moves: Moves;
  /** The player has taken the turn's two actions: the list can be looked at, but not bought from. */
  actionsSpent: boolean;
  onBack?: () => void;
  onClose: () => void;
}

/** Every city a railroad's routes touch, in alphabetical order. */
function connectedCities(routeKeys: string[]): string[] {
  const cityKeys = routeKeys.flatMap((key) => routes.get(key)?.cities ?? key.split("-"));
  return [...new Set(cityKeys)].sort((a, b) => a.localeCompare(b));
}

/**
 * The independent railroads with the cities they connect, reached from Actions' "Acquire a
 * railroad".
 */
export function AcquireRailroadSheet({ G, player, moves, actionsSpent, onBack, onClose }: AcquireRailroadSheetProps): React.ReactElement {
  const railroads = Object.values(G.independentRailroads);

  return (
    <Sheet title="Buy railroad" onClose={onClose} onBack={onBack}>
      {actionsSpent && <ActionsSpentNote />}
      {railroads.length === 0 ? (
        <p className="sheet__note">No independent railroads are left.</p>
      ) : (
        <div className="sheet__list">
          {railroads.map((railroad) => {
            const price = independentRailroadPrice(G, railroad.name);
            return (
              <ListRow
                key={railroad.name}
                title={<strong>{railroad.name}</strong>}
                aside={<Price price={price} cash={player.cash} />}
                onSelect={
                  actionsSpent || price > player.cash
                    ? undefined
                    : () => {
                        if (moves.acquireIndependentRailroad(railroad.name)) onClose();
                      }
                }
              >
                <span className="sheet__label">
                  {connectedCities(railroad.routes.map((route) => route.key)).join(", ")}
                </span>
              </ListRow>
            );
          })}
        </div>
      )}
      <p className="sheet__note">
        You can acquire a railroad once your network reaches one of its cities. Each acquisition earns 1 railroad tie at the end of the game.
      </p>
    </Sheet>
  );
}
