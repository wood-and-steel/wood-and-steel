import React from "react";
import type { GameState } from "../stores/gameStore";
import { finalScore, rankFinalScores, type RankedScore } from "../rules/finalScore";
import { WEST_COAST_END_TIES } from "../rules/rulesData";
import { getPlayerAvatarColor } from "../utils/playerAvatar";
import { PlayerAvatar } from "./PlayerAvatar";
import { Sheet } from "./Sheet";

export interface EndOfGameSheetProps {
  G: GameState;
  /** This device's player; their scoring comes first after the standings. */
  playerID: string | null;
  onClose: () => void;
}

const tiesLabel = (ties: number) => `${ties} ${ties === 1 ? "tie" : "ties"}`;

function ScoreBreakdown({ score, label }: { score: RankedScore; label: string }): React.ReactElement {
  return (
    <div className="sheet__box" role="group" aria-label={label}>
      {score.lines.map((line) => (
        <div key={line.key} className="sheet__row">
          <span>
            {line.label}
            {line.detail && <span className="sheet__label"> · {line.detail}</span>}
          </span>
          <span>{line.ties}</span>
        </div>
      ))}
      <div className="sheet__row receipt__total">
        <span>Total</span>
        <span>{tiesLabel(score.total)}</span>
      </div>
    </div>
  );
}

/**
 * The end of the game: every player's final railroad ties, highest first, then this player's
 * scoring line by line, then everyone else's in rank order. Scores what the app knows; the West
 * Coast bonus and tiebreakers need the table.
 */
export function EndOfGameSheet({ G, playerID, onClose }: EndOfGameSheetProps): React.ReactElement {
  const ranked = rankFinalScores(G.players.map(([id, props]) => finalScore(G.contracts, id, props)));
  const player = (id: string) => G.players.find(([pid]) => pid === id)?.[1];
  const nameOf = (id: string) => player(id)?.name ?? `Player ${id}`;
  const mine = ranked.find((s) => s.playerID === playerID);
  const others = ranked.filter((s) => s.playerID !== playerID);
  const anyTied = ranked.some((s) => s.tied);

  const avatar = (id: string) => (
    <PlayerAvatar name={nameOf(id)} avatarColor={getPlayerAvatarColor(id, player(id)?.avatarColor)} />
  );

  return (
    <Sheet title="Final scores" onClose={onClose}>
      <ol className="sheet__box endOfGame__standings" aria-label="Standings">
        {ranked.map((s) => (
          <li
            key={s.playerID}
            className={`endOfGame__standing${s.rank === 1 ? " endOfGame__standing--winner" : ""}`}
          >
            <span className="endOfGame__rank" aria-label={`${s.tied ? "Tied for " : ""}place ${s.rank}`}>
              {s.tied ? `=${s.rank}` : s.rank}
            </span>
            {avatar(s.playerID)}
            <span className="endOfGame__name">
              {nameOf(s.playerID)}
              {s.playerID === playerID && <span className="sheet__label"> (you)</span>}
            </span>
            <strong>{tiesLabel(s.total)}</strong>
          </li>
        ))}
      </ol>
      <p className="sheet__note">
        Add {WEST_COAST_END_TIES} railroad ties to the first player to reach the west coast.
        {anyTied && " Break ties at the table: most routes, then most upgrades."}
      </p>

      {mine && (
        <div>
          <div className="sheet__subhead">Your scoring</div>
          <ScoreBreakdown score={mine} label="Your scoring" />
        </div>
      )}

      {others.map((s) => (
        <div key={s.playerID}>
          <div className="sheet__subhead endOfGame__playerHead">
            {avatar(s.playerID)}
            {nameOf(s.playerID)}
          </div>
          <ScoreBreakdown score={s} label={`${nameOf(s.playerID)}'s scoring`} />
        </div>
      ))}

      <button type="button" className="button sheet__primary" onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}
