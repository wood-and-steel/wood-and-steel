import React from "react";
import { railroadTieValue, type Contract } from "../Contract";
import type { PlayerProps } from "../stores/gameStore";
import { serviceOn, type DeliveryBreakdown } from "../rules/finance";
import { getEngineType, type EngineTypeId } from "../rules/playerBoard";
import { formatMoney, formatMoneyChange } from "../utils/money";
import { BeforeAfter } from "./Sheet";

export interface DeliverySummaryProps {
  contract: Contract;
  player: PlayerProps;
  /** What the delivery pays, from `deliveryBreakdown`. */
  receipt: DeliveryBreakdown;
  /** The engine whose bonus the receipt counts, for the bonus line's label. */
  engine: EngineTypeId | null;
  /** Earned so far from contracts, for the before/after line. */
  ties: number;
}

/**
 * What delivering a contract pays, line by line (bonus and debt-service lines only when they
 * change the total), then cash and railroad ties before and after. Shared by the delivery
 * receipt and the market claim sheet.
 */
export function DeliverySummary({ contract, player, receipt, engine, ties }: DeliverySummaryProps): React.ReactElement {
  return (
    <>
      <div className="sheet__box receipt">
        <div className="sheet__row">
          <span>Contract value</span>
          <span>{formatMoney(receipt.value)}</span>
        </div>
        {receipt.engineBonus > 0 && engine && (
          <div className="sheet__row">
            <span>{getEngineType(engine).name} ×1⅓</span>
            <span className="sheet__amount">{formatMoneyChange(receipt.engineBonus)}</span>
          </div>
        )}
        {receipt.stationsBonus > 0 && (
          <div className="sheet__row">
            <span>Upgraded Stations</span>
            <span className="sheet__amount">{formatMoneyChange(receipt.stationsBonus)}</span>
          </div>
        )}
        {receipt.debtService > 0 && (
          <>
            <div className="sheet__row receipt__charge">
              <span>Debt service</span>
              <span className="sheet__amount">{formatMoneyChange(-receipt.debtService)}</span>
            </div>
            <p className="sheet__note">
              {receipt.debtServiceReason === "firstCentral" ? "First Central delivery: one-time" : "Due on every delivery now:"}{" "}
              {formatMoney(serviceOn(5000))} for every $5K of your {formatMoney(player.debt)} debt.
            </p>
          </>
        )}
        <div className="sheet__row receipt__total">
          <span>To your cash</span>
          <span className="sheet__amount">{formatMoneyChange(receipt.net)}</span>
        </div>
      </div>
      <div className="sheet__box">
        <BeforeAfter label="Cash" before={formatMoney(player.cash)} after={formatMoney(player.cash + receipt.net)} />
        <BeforeAfter label="Railroad ties" before={String(ties)} after={String(ties + railroadTieValue(contract))} />
      </div>
    </>
  );
}
