import React from "react";
import type { GameContext, GameState } from "../stores/gameStore";
import { STARTING_CITY_PAIRS } from "../data/startingRoutes";
import { startingCash } from "../rules/rulesData";
import { formatMoney } from "../utils/money";
import { ListRow, Sheet } from "./Sheet";
import { StartingRailroads } from "./StartingRailroads";

export interface StartingCitiesSheetProps {
  G: GameState;
  ctx: GameContext;
  playerID: string;
  onSelect: (pair: [string, string]) => void;
}

/**
 * Setup: the player picks one of the starting city pairs. Pairs another player took stay listed
 * but can't be chosen; the others show their starting cash at this player count. It has no
 * Close: only a choice closes it, and the move ends the turn.
 *
 * An older save can hold this player's cities with the turn not yet passed. Then only their own
 * pair can be chosen, and choosing it just passes the turn (the move adds no second contract).
 *
 * The independent railroads are below the pairs, since where they are can decide the choice.
 */
export function StartingCitiesSheet({ G, ctx, playerID, onSelect }: StartingCitiesSheetProps): React.ReactElement {
  const mine = G.players.find(([id]) => id === playerID)?.[1].activeCities ?? [];
  // By player, not name: a name can be blank.
  const ownerOf = (pair: [string, string]) =>
    G.players.find(([, p]) => p.activeCities.includes(pair[0]) || p.activeCities.includes(pair[1]));

  const hasRailroads = Object.keys(G.independentRailroads).length > 0;

  return (
    <Sheet title="Choose your starting cities">
      {hasRailroads && <p className="sheet__note">The independent railroads are below the list. Make sure they’re on the map before you choose.</p>}
      <div className="sheet__list">
        {STARTING_CITY_PAIRS.map((pair) => {
          const owner = ownerOf(pair);
          const isMine = owner?.[0] === playerID;
          const selectable = isMine || (!owner && mine.length === 0);
          return (
            <ListRow key={pair.join("|")} title={pair.join(" & ")} onSelect={selectable ? () => onSelect(pair) : undefined}>
              {isMine ? (
                <span className="sheet__label">Your starting cities</span>
              ) : owner ? (
                <span className="sheet__label">Taken by {owner[1].name.trim() || "another player"}</span>
              ) : (
                <span className="sheet__label">{formatMoney(startingCash(pair, ctx.numPlayers))} starting cash</span>
              )}
            </ListRow>
          );
        })}
      </div>
      {hasRailroads && (
        <section aria-label="Independent railroads">
          <div className="sheet__subhead">Independent railroads</div>
          <StartingRailroads G={G} />
        </section>
      )}
    </Sheet>
  );
}
