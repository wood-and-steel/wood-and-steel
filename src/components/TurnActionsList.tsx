import React from "react";
import { ACTIONS_PER_TURN } from "../rules/rulesData";
import { TURN_ACTION_LABELS, isCounted, type TurnAction } from "../rules/turnActions";
import { formatMoneyChange } from "../utils/money";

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

/**
 * What the player has done this turn, in order, each with its cash change. Counted actions have a
 * bullet, colored as in the Actions button; Free Actions and what happened within an action don't.
 */
export function TurnActionsList({ actions }: { actions: readonly TurnAction[] }): React.ReactElement {
  if (actions.length === 0) return <p className="sheet__note">No actions yet.</p>;
  return (
    <ul className="turnActions">
      {actions.map((action, index) => (
        <li key={index} className="turnActions__item">
          {isCounted(action) && <ActionBullet index={actions.slice(0, index).filter(isCounted).length} />}
          <Line amount={action.amount}>
            {TURN_ACTION_LABELS[action.kind]}
            {action.detail && `: ${action.detail}`}
          </Line>
          {action.lines && action.lines.length > 0 && (
            <ul className="turnActions turnActions--nested">
              {action.lines.map((line, lineIndex) => (
                <li key={lineIndex}>
                  <Line amount={line.amount}>{line.label}</Line>
                </li>
              ))}
            </ul>
          )}
        </li>
      ))}
    </ul>
  );
}
