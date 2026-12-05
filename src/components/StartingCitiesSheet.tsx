import React from "react";
import type { GameContext, GameState } from "../stores/gameStore";
import { STARTING_CITY_PAIRS } from "../data/startingRoutes";
import { startingCashBonus } from "../rules/rulesData";
import { ListRow, Sheet } from "./Sheet";

export interface StartingCitiesSheetProps {
  G: GameState;
  ctx: GameContext;
  onSelect: (pair: [string, string]) => void;
}

/** 4000 -> "$4,000": the bonus as the rulebook writes it. */
function dollars(amount: number): string {
  return `$${amount.toLocaleString("en-US")}`;
}

/**
 * Setup: the player picks one of the starting city pairs. Pairs another player took stay listed
 * but can't be chosen; pairs with a starting cash bonus at this player count say so. It has no
 * Close: only a choice closes it, and the move ends the turn.
 */
export function StartingCitiesSheet({ G, ctx, onSelect }: StartingCitiesSheetProps): React.ReactElement {
  const takenBy = (pair: [string, string]): string | null => {
    const owner = G.players.find(([, p]) => p.activeCities.includes(pair[0]) || p.activeCities.includes(pair[1]));
    return owner ? owner[1].name : null;
  };

  return (
    <Sheet title="Choose your starting cities">
      <div className="sheet__list">
        {STARTING_CITY_PAIRS.map((pair) => {
          const owner = takenBy(pair);
          const bonus = startingCashBonus(pair, ctx.numPlayers);
          return (
            <ListRow key={pair.join("|")} title={pair.join(" & ")} onSelect={owner ? undefined : () => onSelect(pair)}>
              {owner ? (
                <span className="sheet__label">Taken by {owner}</span>
              ) : bonus > 0 ? (
                <span className="sheet__label">With a {dollars(bonus)} starting cash bonus</span>
              ) : null}
            </ListRow>
          );
        })}
      </div>
    </Sheet>
  );
}
