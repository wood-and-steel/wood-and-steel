import React from "react";
import { contractTieIcons } from "../shared/assets/icons";
import type { DeliveryTies } from "../rules/deliveryTies";

/**
 * A contract's railroad ties: the number, then the ties picture, which a screen reader reads as the
 * word. A Commodities Exchange's bonus is shown apart from the contract's own ties, like a Service
 * Yard's in an engine's distance: "2 + 1", with a picture of all 3.
 */
export function ContractTies({ base, bonus }: DeliveryTies): React.ReactElement {
  const total = base + bonus;
  return (
    <span className="contractRow__ties" title={bonus > 0 ? `${bonus} extra from a Commodities Exchange` : undefined}>
      {bonus > 0 ? `${base} + ${bonus}` : base}
      <img className="contractRow__tieIcon" src={(contractTieIcons as Record<string, string>)[String(total)]} alt="" />
      <span className="visuallyHidden">{total === 1 ? " tie" : " ties"}</span>
    </span>
  );
}
