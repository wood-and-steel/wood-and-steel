import React from "react";
import { nextDebtServiceRound, serviceOn, serviceShortfall, type DebtServiceCharge } from "../rules/finance";
import { BANKRUPTCY_TIES, DEBT_SERVICE_EVERY_ROUND_FROM } from "../rules/rulesData";
import type { GameState, RoundReport } from "../stores/gameStore";
import { formatMoney } from "../utils/money";
import { displayRound } from "../utils/rounds";
import { segmentName } from "../utils/segmentName";
import { EngineMoves } from "./EngineMoves";

export interface DebtServiceBoxProps {
  report: RoundReport;
  G: GameState;
  /** This device's player, for what they'd pay next. */
  playerID: string | null;
  /** The game is over: only what was paid, not what's next. */
  isFinal?: boolean;
}

/** A bankrupt player's news: that they are, then what they sold once they have. `isFinal`: the map no longer matters. */
function Bankruptcy({ name, charge, isFinal }: { name: string; charge: DebtServiceCharge; isFinal: boolean }): React.ReactElement {
  const { sold, borrowed, cutOff, westCoastLost } = charge;
  return (
    <div className="debtService__bankruptcy">
      <p className="sheet__warning">
        {name} is bankrupt: −{-BANKRUPTCY_TIES} railroad ties.{sold === undefined && " Choosing segments to sell."}
      </p>
      {sold && sold.length > 0 && (
        <ul className="debtService__sold" aria-label={`Segments ${name} sold`}>
          {sold.map(({ key, value }) => (
            <li key={key} className="sheet__row">
              <span>Sold {segmentName(key)}</span>
              <span>{formatMoney(value)}</span>
            </li>
          ))}
        </ul>
      )}
      {sold && sold.length > 0 && !isFinal && (
        <p className="sheet__note">Erase {sold.length === 1 ? "it" : "them"} from the map.</p>
      )}
      {cutOff && !isFinal && <EngineMoves cutOff={cutOff} />}
      {borrowed > 0 && <p className="sheet__note">{formatMoney(borrowed)} went on {name}’s debt.</p>}
      {westCoastLost && <p className="sheet__note">{name} lost the West Coast bonus. Nobody will score it.</p>}
    </div>
  );
}

/** What every player paid at the round end just past, and who went bankrupt. */
function Charges({ report, G, isFinal }: { report: RoundReport; G: GameState; isFinal: boolean }): React.ReactElement | null {
  if (!report.debtService) return null;
  const charges = G.players.flatMap(([id, props]) => {
    const charge = report.debtService?.[id];
    return charge ? [{ id, name: props.name, charge }] : [];
  });
  return (
    <>
      <strong>Charged at the end of round {displayRound(report.round)}</strong>
      {charges.map(({ id, name, charge }) => (
        <div key={id}>
          <div className="sheet__row">
            <span>{name}</span>
            <span>{formatMoney(charge.paid)}</span>
          </div>
          {charge.shortfall !== undefined && <Bankruptcy name={name} charge={charge} isFinal={isFinal} />}
          {/* From before bankruptcies, when the app borrowed for a player who was short */}
          {charge.shortfall === undefined && charge.borrowed > 0 && (
            <p className="sheet__note">Borrowed {formatMoney(charge.borrowed)} to pay it.</p>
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
  const short = me ? serviceShortfall(me) : 0;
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
          You're {formatMoney(short)} short. If you can't pay, you go bankrupt: you lose {-BANKRUPTCY_TIES} railroad ties and must
          sell track to cover the difference.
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
        <Charges report={report} G={G} isFinal={isFinal} />
        {!isFinal && <NextCharge report={report} G={G} playerID={playerID} />}
      </div>
    </section>
  );
}
