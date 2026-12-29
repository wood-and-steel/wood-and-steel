import React from "react";
import { ACTIONS_PER_TURN } from "../rules/rulesData";
import { LEDGER_LABELS } from "../rules/finance";
import { formatCommodity } from "../rules/playerBoard";
import { TURN_ACTION_LABELS, isCounted, type TurnAction, type TurnActionLine } from "../rules/turnActions";
import { formatMoneyChange } from "../utils/money";
import { CommodityIcon } from "./CommodityIcon";

/**
 * The bullet for a turn's action number `index` (from 0): hollow until taken, then filled, in the
 * warning color past the two a turn allows. Decorative; say the count in text as well.
 */
export function ActionBullet({ index, taken = true }: { index: number; taken?: boolean }): React.ReactElement {
  const modifier = !taken ? "" : index < ACTIONS_PER_TURN ? " actionBullet--taken" : " actionBullet--extra";
  return <span className={`actionBullet${modifier}`} aria-hidden="true" />;
}

/** One line of the list: what happened and its cash change, if any. */
function Line({ children, amount }: { children: React.ReactNode; amount?: number }): React.ReactElement {
  return (
    <div className="sheet__row">
      <span>{children}</span>
      {amount !== undefined && <span className="sheet__amount">{formatMoneyChange(amount)}</span>}
    </div>
  );
}

/** "Draw Steel to Tampa", with the commodity's icon before its name. */
function contractText(verb: string, contract: { commodity: string; destinationKey: string }): React.ReactNode {
  return (
    <>
      {verb} <CommodityIcon commodity={contract.commodity} /> {formatCommodity(contract.commodity)} to {contract.destinationKey}
    </>
  );
}

/** What an action's own line says: its name and what was bought, or the contract claimed or drawn. */
function actionText({ kind, detail, contract }: TurnAction): React.ReactNode {
  if (contract) return contractText(kind === "claimMarketContract" ? "Claim" : "Discard and draw", contract);
  return detail ? `${TURN_ACTION_LABELS[kind]}: ${detail}` : TURN_ACTION_LABELS[kind];
}

/** What a line under Run trains says: "Deliver Tobacco to Atlanta", "Draw Steel to Tampa" for the contract after. */
function lineText(line: TurnActionLine): React.ReactNode {
  switch (line.kind) {
    case "delivery":
      return contractText("Deliver", line);
    case "newContract":
      return contractText("Draw", line);
    case "debtService":
      return LEDGER_LABELS.debtService;
  }
}

/**
 * What the player has done this turn, under its heading, in order, each with its cash change. Counted actions have a
 * bullet, colored as in the Actions button; Free Actions and what happened within an action don't.
 */
export function TurnActionsList({ actions }: { actions: readonly TurnAction[] }): React.ReactElement {
  if (actions.length === 0) return <h3 className="sheet__subhead sheet__subhead--empty">No actions yet</h3>;
  return (
    <>
      <h3 className="sheet__subhead">Actions this turn</h3>
      <ul className="turnActions">
        {actions.map((action, index) => (
          <li key={index} className="turnActions__item">
            {isCounted(action) && <ActionBullet index={actions.slice(0, index).filter(isCounted).length} />}
            <Line amount={action.amount}>{actionText(action)}</Line>
            {action.lines && action.lines.length > 0 && (
              <ul className="turnActions turnActions--nested">
                {action.lines.map((line, lineIndex) => (
                  <li key={lineIndex}>
                    <Line amount={"amount" in line ? line.amount : undefined}>{lineText(line)}</Line>
                  </li>
                ))}
              </ul>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}
