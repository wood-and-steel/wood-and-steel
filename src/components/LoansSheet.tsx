import React from "react";
import type { PlayerProps } from "../stores/gameStore";
import { repayOptions, serviceOn } from "../rules/finance";
import { BORROW_STEP, DEBT_FLOOR, LOAN_ACTION_MAX } from "../rules/rulesData";
import { formatMoney } from "../utils/money";
import { ActionsSpentNote, BeforeAfter, Sheet } from "./Sheet";

export interface LoansSheetProps {
  player: PlayerProps;
  /** Borrowing and repaying are turn actions: only on the player's own turn. */
  isMyTurn: boolean;
  /** The player has taken the turn's two actions: loans can be looked at, but not taken or repaid. */
  actionsSpent?: boolean;
  onBorrow: (amount: number) => boolean;
  onRepay: (amount: number) => boolean;
  onClose: () => void;
}

type Tab = "borrow" | "repay";
const TABS: Tab[] = ["borrow", "repay"];

/** When debt service is due, given where the player has delivered so far. */
function DebtServiceProgress({ player }: { player: PlayerProps }): React.ReactElement {
  return (
    <div className="loans__progress">
      <h3 className="sheet__subhead">When debt service is due</h3>
      <div className="sheet__row">
        <span>East</span>
        <span className="sheet__label">never</span>
      </div>
      <div className="sheet__row">
        <span className={player.centralDebtServicePaid ? "" : "loans__next"}>Central</span>
        <span className="sheet__label">
          {player.centralDebtServicePaid ? "paid" : "once, on your first delivery there"}
        </span>
      </div>
      <div className="sheet__row">
        <span className={player.westernDeliveryMade ? "loans__next" : ""}>West</span>
        <span className="sheet__label">
          {player.westernDeliveryMade ? "on every delivery now" : "every delivery after your first there"}
        </span>
      </div>
    </div>
  );
}

/** − and + around an amount, in $5,000 steps up to `max`. At either end the button stays focusable (aria-disabled). */
function AmountStepper({
  verb,
  amount,
  max,
  onChange,
}: {
  verb: string;
  amount: number;
  max: number;
  onChange: (amount: number) => void;
}): React.ReactElement {
  const step = (by: number) => onChange(Math.min(max, Math.max(BORROW_STEP, amount + by)));
  return (
    <div className="loans__stepper">
      <button
        type="button"
        className="button button--icon"
        aria-label={`${verb} $5K less`}
        aria-disabled={amount <= BORROW_STEP || undefined}
        onClick={() => step(-BORROW_STEP)}
      >
        <svg className="sheet__icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M3 8h10" />
        </svg>
      </button>
      {/* Said when − or + changes it. */}
      <output className="loans__amount" aria-live="polite">
        {formatMoney(amount)}
      </output>
      <button
        type="button"
        className="button button--icon"
        aria-label={`${verb} $5K more`}
        aria-disabled={amount >= max || undefined}
        onClick={() => step(BORROW_STEP)}
      >
        <svg className="sheet__icon" viewBox="0 0 16 16" aria-hidden="true">
          <path d="M8 3v10M3 8h10" />
        </svg>
      </button>
    </div>
  );
}

/** Cash, debt and debt service before and after a loan (`change` above 0) or a repayment (below 0). */
function LoanSummary({ player, change }: { player: PlayerProps; change: number }): React.ReactElement {
  return (
    <div className="sheet__box">
      <BeforeAfter label="Cash" before={formatMoney(player.cash)} after={formatMoney(player.cash + change)} />
      <BeforeAfter label="Debt" before={formatMoney(player.debt)} after={formatMoney(player.debt + change)} />
      <BeforeAfter
        label="Debt service"
        before={formatMoney(serviceOn(player.debt))}
        after={formatMoney(serviceOn(player.debt + change))}
      />
    </div>
  );
}

/** Borrow or repay in $5,000 steps, as far as the rules allow. Opened and closed by tapping the money strip. */
export function LoansSheet({ player, isMyTurn, actionsSpent = false, onBorrow, onRepay, onClose }: LoansSheetProps): React.ReactElement {
  const [tab, setTab] = React.useState<Tab>("borrow");
  const panelId = React.useId();
  const [amount, setAmount] = React.useState(BORROW_STEP);
  // The most the rules allow now (undefined: none). Cash and debt can change while the sheet is open.
  const repayMax = repayOptions(player).pop();
  const [repayChoice, setRepayChoice] = React.useState(BORROW_STEP);
  const repayAmount = Math.min(repayChoice, repayMax ?? BORROW_STEP);

  /** A tab's panel. The hidden one keeps its space but can't be reached (inert: React 18 has no prop for it). */
  const panelProps = (t: Tab) => ({
    className: `loans__panel${tab === t ? "" : " loans__panel--hidden"}`,
    role: "tabpanel",
    id: `${panelId}-${t}`,
    "aria-labelledby": `${panelId}-${t}-tab`,
    ...(tab === t ? {} : { "aria-hidden": true, inert: "" }),
  });

  const onTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = TABS.indexOf(tab);
    const next =
      event.key === "ArrowRight"
        ? TABS[(index + 1) % TABS.length]
        : event.key === "ArrowLeft"
          ? TABS[(index - 1 + TABS.length) % TABS.length]
          : event.key === "Home"
            ? TABS[0]
            : event.key === "End"
              ? TABS[TABS.length - 1]
              : null;
    if (!next) return;
    event.preventDefault();
    setTab(next);
    document.getElementById(`${panelId}-${next}-tab`)?.focus();
  };

  const act = (done: boolean) => {
    if (done) onClose();
  };

  return (
    <Sheet title="Loans" edge="top" onClose={onClose}>
      {/* Tabs as a screen reader expects them: one Tab stop, the arrow keys (and Home, End) move between them. */}
      <div className="sheet__tabs" role="tablist" aria-label="Borrow or repay" onKeyDown={onTabKeyDown}>
        {TABS.map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`${panelId}-${t}-tab`}
            aria-controls={`${panelId}-${t}`}
            aria-selected={tab === t}
            tabIndex={tab === t ? 0 : -1}
            className={`plainButton sheet__tab${tab === t ? " sheet__tab--active" : ""}`}
            onClick={() => setTab(t)}
          >
            {t === "borrow" ? "Borrow" : "Repay"}
          </button>
        ))}
      </div>

      {/* Both panels share one grid cell, so the sheet keeps the taller one's height and the tabs stay put. */}
      <div className="loans__panels">
        <div {...panelProps("borrow")}>
          <AmountStepper verb="Borrow" amount={amount} max={LOAN_ACTION_MAX} onChange={setAmount} />
          <p className="sheet__note">In $5K steps, up to {formatMoney(LOAN_ACTION_MAX)} per action.</p>
          <LoanSummary player={player} change={amount} />
          <DebtServiceProgress player={player} />
          {isMyTurn ? (
            <>
              {actionsSpent && <ActionsSpentNote />}
              <button
                type="button"
                className="button sheet__primary"
                disabled={actionsSpent}
                onClick={() => act(onBorrow(amount))}
              >
                Borrow {formatMoney(amount)}
              </button>
            </>
          ) : (
            <p className="sheet__note">You can borrow on your turn.</p>
          )}
        </div>
        <div {...panelProps("repay")}>
          {repayMax === undefined ? (
            <p className="sheet__note">
              {player.debt < DEBT_FLOOR + BORROW_STEP
                ? `Repaying opens once your debt reaches ${formatMoney(DEBT_FLOOR + BORROW_STEP)}.`
                : `You need at least ${formatMoney(BORROW_STEP)} in cash to repay.`}
            </p>
          ) : (
            <>
              <AmountStepper verb="Repay" amount={repayAmount} max={repayMax} onChange={setRepayChoice} />
              <p className="sheet__note">
                In $5K steps, up to {formatMoney(LOAN_ACTION_MAX)} per action. Your debt can't go below{" "}
                {formatMoney(DEBT_FLOOR)}.
              </p>
              <LoanSummary player={player} change={-repayAmount} />
              <DebtServiceProgress player={player} />
              {isMyTurn ? (
                <>
                  {actionsSpent && <ActionsSpentNote />}
                  <button
                    type="button"
                    className="button sheet__primary"
                    disabled={actionsSpent}
                    onClick={() => act(onRepay(repayAmount))}
                  >
                    Repay {formatMoney(repayAmount)}
                  </button>
                </>
              ) : (
                <p className="sheet__note">You can repay on your turn.</p>
              )}
            </>
          )}
        </div>
      </div>
    </Sheet>
  );
}
