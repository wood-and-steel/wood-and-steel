import React from "react";
import type { PlayerProps } from "../stores/gameStore";
import { formatMoney } from "../utils/money";

export interface MoneyStripProps {
  player: PlayerProps;
  /** Cash, debt and Loans show in play; in setup, before there's money, the player's name instead. */
  showMoney: boolean;
  /** Loans can't be opened: a bankrupt player sells track first. */
  isLoansBlocked?: boolean;
  isLoansOpen: boolean;
  onToggleLoans: () => void;
}

/**
 * The player's money, always in view: fixed to the top of the screen on phones and tablets, and
 * at the right end of the nav row on desktop. Tapping anywhere on it opens Loans, or closes it. It
 * sits above sheet scrims, and sheets open below it, so cash and debt stay visible while a sheet
 * changes them.
 */
export function MoneyStrip({
  player,
  showMoney,
  isLoansBlocked = false,
  isLoansOpen,
  onToggleLoans,
}: MoneyStripProps): React.ReactElement {
  const { name, cash, debt } = player;
  return (
    // Stays live, and reachable by Tab, while a sheet is open (see Sheet).
    <div className="moneyStrip" role="group" aria-label="Your money" data-sheet-reachable>
      {showMoney ? (
        <button
          type="button"
          className="plainButton moneyStrip__content"
          aria-haspopup="dialog"
          aria-expanded={isLoansOpen}
          disabled={isLoansBlocked}
          onClick={onToggleLoans}
        >
          <span className="moneyStrip__cash">
            <span className="visuallyHidden">Cash </span>
            {formatMoney(cash)}
          </span>{" "}
          <span className="moneyStrip__loans">
            Loans
            <svg className="moneyStrip__chevron" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 5.5 8 10.5l5-5" />
            </svg>
          </span>{" "}
          <span className={`moneyStrip__debt${debt > 0 ? "" : " moneyStrip__debt--none"}`}>{formatMoney(debt)} debt</span>
        </button>
      ) : (
        <div className="moneyStrip__content">
          <span className="moneyStrip__name">{name}</span>
        </div>
      )}
    </div>
  );
}
