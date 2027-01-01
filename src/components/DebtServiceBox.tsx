import React from "react";
import { nextDebtServiceRound, serviceOn } from "../rules/finance";
import { AUTOMATIC_LOAN_TIES, DEBT_SERVICE_EVERY_ROUND_FROM } from "../rules/rulesData";
import type { GameState, RoundReport } from "../stores/gameStore";
import { formatMoney } from "../utils/money";
import { displayRound } from "../utils/rounds";

export interface DebtServiceBoxProps {
  report: RoundReport;
  G: GameState;
  /** This device's player, for what they'd pay next. */
  playerID: string | null;
  /** The game is over: only what was paid, not what's next. */
  isFinal?: boolean;
}

const tiesLost = `${-AUTOMATIC_LOAN_TIES} railroad ties`;

/** What every player paid at the round end just past, and any loan the app took for them. */
function Charges({ report, G }: { report: RoundReport; G: GameState }): React.ReactElement | null {
  if (!report.debtService) return null;
  const charges = G.players.flatMap(([id, props]) => {
    const charge = report.debtService?.[id];
    return charge ? [{ id, name: props.name, ...charge }] : [];
  });
  return (
    <>
      <strong>Charged at the end of round {displayRound(report.round)}</strong>
      {charges.map(({ id, name, paid, borrowed }) => (
        <div key={id}>
          <div className="sheet__row">
            <span>{name}</span>
            <span>{formatMoney(paid)}</span>
          </div>
          {borrowed > 0 && (
            <p className="sheet__note debtService__loan">
              The app borrowed {formatMoney(borrowed)}: lose {tiesLost} at the end of the game.
            </p>
          )}
        </div>
      ))}
    </>
  );
}

/** When debt service is next due, and what this device's player would pay now. Stands out when it's due this round. */
function NextCharge({ report, G, playerID }: { report: RoundReport; G: GameState; playerID: string | null }): React.ReactElement {
  const current = report.round + 1;
  const next = nextDebtServiceRound(current);
  const isDue = next === current;
  const me = G.players.find(([id]) => id === playerID)?.[1];
  const owed = me ? serviceOn(me.debt) : 0;
  const short = me ? owed - me.cash : 0;
  const round = `the end of round ${displayRound(next)}`;
  // Said once, when the charges start coming every round.
  const everyRound = next === DEBT_SERVICE_EVERY_ROUND_FROM ? ", and every round after" : "";

  return (
    <>
      <p className={`debtService__next${isDue ? " debtService__next--due" : ""}`}>
        {report.debtService && isDue ? `Due again at ${round}` : isDue ? `Due at ${round}` : `Next due: ${round}`}
        {everyRound}.
      </p>
      {me && (
        <p className="sheet__note">{owed > 0 ? `At your current debt: ${formatMoney(owed)}.` : "You have no debt, so you'd pay nothing."}</p>
      )}
      {isDue && short > 0 && (
        <p className="sheet__warning">
          You're {formatMoney(short)} short. If you can't pay, you will automatically borrow to cover the difference and you lose {tiesLost}{" "}
          at the end of the game.
        </p>
      )}
    </>
  );
}

/**
 * Debt service in the round report: what each player just paid, if the round charged it, and when
 * it's next due. The final scores show the last round's charges with it too.
 */
export function DebtServiceBox({ report, G, playerID, isFinal = false }: DebtServiceBoxProps): React.ReactElement {
  const headingId = React.useId();
  const isDue = !isFinal && nextDebtServiceRound(report.round + 1) === report.round + 1;
  return (
    <section aria-labelledby={headingId}>
      <h3 className="sheet__subhead" id={headingId}>
        Debt service
      </h3>
      <div className={`sheet__box debtService${isDue ? " debtService--due" : ""}`}>
        <Charges report={report} G={G} />
        {!isFinal && <NextCharge report={report} G={G} playerID={playerID} />}
      </div>
    </section>
  );
}
