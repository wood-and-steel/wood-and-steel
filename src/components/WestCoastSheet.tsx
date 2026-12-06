import React from "react";
import type { GameContext, GameState } from "../stores/gameStore";
import { GAME_END_TIES } from "../rules/rulesData";
import { contractTies } from "../utils/ties";
import { getPlayerAvatarColor } from "../utils/playerAvatar";
import { PlayerAvatar } from "./PlayerAvatar";
import { Sheet } from "./Sheet";

export interface WestCoastSheetProps {
  G: GameState;
  ctx: GameContext;
  /** The current answer, when changing it. */
  current?: string | null;
  onAnswer: (playerID: string | null) => void;
}

/** "Ada has 40 or more Railroad Ties, ending the game." or "2 players have 40 or more …": who ended it. */
export function gameEndedBy(G: GameState, seatIds: readonly string[]): string | null {
  const enders = seatIds.filter((id) => contractTies(G.contracts, id) >= GAME_END_TIES);
  if (enders.length === 0) return null;
  const who = enders.length === 1 ? `${G.players.find(([pid]) => pid === enders[0])![1].name} has` : `${enders.length} players have`;
  return `${who} ${GAME_END_TIES} or more Railroad Ties, ending the game.`;
}

/**
 * The first thing the end of the game asks: who reached the West Coast first. Only the table knows
 * (the app never sees track), and only that player scores the bonus. Any player may answer, for
 * everyone; the final scores follow. It has no Close: only an answer closes it.
 */
export function WestCoastSheet({ G, ctx, current, onAnswer }: WestCoastSheetProps): React.ReactElement {
  const seatIds = ctx.playOrder.filter((id) => G.players.some(([pid]) => pid === id));
  const pressed = (id: string | null) => (current === undefined ? undefined : current === id);
  const endedBy = gameEndedBy(G, seatIds);

  return (
    <Sheet title="The game has ended.">
      {endedBy && <p className="westCoast__endedBy">{endedBy}</p>}
      <p className="westCoast__question" id="westCoastQuestion">
        Who reached the west coast first?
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
