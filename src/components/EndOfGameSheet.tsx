import React from "react";
import type { GameState } from "../stores/gameStore";
import { finalScore, rankFinalScores, type RankedScore } from "../rules/finalScore";
import { getPlayerAvatarColor } from "../utils/playerAvatar";
import { DebtServiceBox } from "./DebtServiceBox";
import { PlayerAvatar } from "./PlayerAvatar";
import { Sheet } from "./Sheet";

export interface EndOfGameSheetProps {
  G: GameState;
  /** This device's player; their scoring comes first after the standings. */
  playerID: string | null;
  /** Reopens the West Coast question to change the answer. */
  onChangeWestCoast: () => void;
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

/** "Ada", "Ada and Ben", "Ada, Ben and Cy". */
function namesList(names: string[]): string {
  return names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/**
 * The end of the game, once the table has said who reached the West Coast first: the winner, every
 * player's final railroad ties, highest first, then this player's scoring line by line, then
 * everyone else's in rank order. Tiebreakers need the table (most routes first).
 */
export function EndOfGameSheet({ G, playerID, onChangeWestCoast, onClose }: EndOfGameSheetProps): React.ReactElement {
  const ranked = rankFinalScores(
    G.players.map(([id, props]) => finalScore(G.contracts, id, props, G.westCoastFirst))
  );
  const player = (id: string) => G.players.find(([pid]) => pid === id)?.[1];
  const nameOf = (id: string) => player(id)?.name ?? `Player ${id}`;
  const mine = ranked.find((s) => s.playerID === playerID);
  const others = ranked.filter((s) => s.playerID !== playerID);
  const winners = ranked.filter((s) => s.rank === 1);
  const winnerNames = namesList(winners.map((s) => (s.playerID === playerID ? "You" : nameOf(s.playerID))));
  const top = winners[0]?.total ?? 0;
  const topTies = `${top} railroad ${top === 1 ? "tie" : "ties"}`;
  const youWin = winners.length === 1 && winners[0].playerID === playerID;
  const westCoast = G.westCoastFirst == null ? "Nobody" : nameOf(G.westCoastFirst);

  const avatar = (id: string) => (
    <PlayerAvatar name={nameOf(id)} avatarColor={getPlayerAvatarColor(id, player(id)?.avatarColor)} />
  );

  return (
    <Sheet title="Final scores" onClose={onClose}>
      <div className="endOfGame__winner" role="status">
        {winners.length === 1 ? (
          <>
            {avatar(winners[0].playerID)}
            <span>
              <strong>{winnerNames}</strong> {youWin ? "win" : "wins"} with {topTies}.
            </span>
          </>
        ) : (
          <span>
            <strong>{winnerNames}</strong> tie for the win with {topTies}. Break the tie at the table: most routes,
            then most upgrades.
          </span>
        )}
      </div>

      <ol className="sheet__box endOfGame__standings" aria-label="Standings">
        {ranked.map((s) => (
          <li
            key={s.playerID}
            className={`endOfGame__standing${s.rank === 1 ? " endOfGame__standing--winner" : ""}`}
          >
            <span className="endOfGame__rank">
              <span aria-hidden="true">{s.tied ? `=${s.rank}` : s.rank}</span>
              <span className="visuallyHidden">{`${s.tied ? "Tied for place" : "Place"} ${s.rank}:`}</span>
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
      <div className="sheet__row">
        <span className="sheet__label">First to reach the west coast: {westCoast}</span>
        <button type="button" className="plainButton endOfGame__change" onClick={onChangeWestCoast}>
          Change
        </button>
      </div>

      {mine && (
        <div>
          <h3 className="sheet__subhead">Your scoring</h3>
          <ScoreBreakdown score={mine} label="Your scoring" />
        </div>
      )}

      {others.map((s) => (
        <div key={s.playerID}>
          <h3 className="sheet__subhead endOfGame__playerHead">
            {avatar(s.playerID)}
            {nameOf(s.playerID)}
          </h3>
          <ScoreBreakdown score={s} label={`${nameOf(s.playerID)}'s scoring`} />
        </div>
      ))}

      {/* The round report doesn't open once the game has ended, so the last round's charges are here. */}
      {G.roundReport?.debtService && <DebtServiceBox report={G.roundReport} G={G} playerID={playerID} isFinal />}

      <button type="button" className="button sheet__primary" onClick={onClose}>
        Done
      </button>
    </Sheet>
  );
}
