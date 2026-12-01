import React from "react";
import type { GameContext, GameState } from "../stores/gameStore";
import { WEST_COAST_END_TIES } from "../rules/rulesData";
import { getPlayerAvatarColor } from "../utils/playerAvatar";
import { PlayerAvatar } from "./PlayerAvatar";
import { Sheet } from "./Sheet";

export interface WestCoastSheetProps {
  G: GameState;
  ctx: GameContext;
  /** The current answer, when changing it. */
  current?: string | null;
  onAnswer: (playerID: string | null) => void;
  onClose: () => void;
}

/**
 * The first thing the end of the game asks: who reached the West Coast first. Only the table knows
 * (the app never sees track), and only that player scores the bonus. Any player may answer, for
 * everyone; the final scores follow.
 */
export function WestCoastSheet({ G, ctx, current, onAnswer, onClose }: WestCoastSheetProps): React.ReactElement {
  const seatIds = ctx.playOrder.filter((id) => G.players.some(([pid]) => pid === id));
  const pressed = (id: string | null) => (current === undefined ? undefined : current === id);

  return (
    <Sheet title="Game over" onClose={onClose}>
      <p className="westCoast__question" id="westCoastQuestion">
        Who reached the west coast first?
      </p>
      <p className="sheet__note">
        Only they score the {WEST_COAST_END_TIES} railroad ties. Answer for everyone; then the final scores show.
      </p>
      <div className="westCoast__choices" role="group" aria-labelledby="westCoastQuestion">
        {seatIds.map((id) => {
          const props = G.players.find(([pid]) => pid === id)![1];
          return (
            <button
              key={id}
              type="button"
              className="button westCoast__choice"
              aria-pressed={pressed(id)}
              onClick={() => onAnswer(id)}
            >
              <PlayerAvatar name={props.name} avatarColor={getPlayerAvatarColor(id, props.avatarColor)} />
              {props.name}
            </button>
          );
        })}
        <button
          type="button"
          className="button westCoast__choice"
          aria-pressed={pressed(null)}
          onClick={() => onAnswer(null)}
        >
          Nobody
        </button>
      </div>
    </Sheet>
  );
}
