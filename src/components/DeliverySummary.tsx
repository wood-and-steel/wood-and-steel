import React from "react";
import type { Contract } from "../Contract";
import type { PlayerProps } from "../stores/gameStore";
import { deliveryTies } from "../rules/deliveryTies";
import type { DeliveryBreakdown } from "../rules/finance";
import { getEngineType, type EngineTypeId } from "../rules/playerBoard";
import { formatMoney, formatMoneyChange } from "../utils/money";
import { ContractTies } from "./ContractTies";
import { BeforeAfter } from "./Sheet";
import { formatTies } from "../utils/ties";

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
 * What delivering a contract pays, line by line (bonus lines only when there is one, the
 * Commodities Exchange's extra tie included), then cash and railroad ties before and after. Shared by the delivery
 * receipt and the market claim sheet.
 */
export function DeliverySummary({ contract, player, receipt, engine, ties }: DeliverySummaryProps): React.ReactElement {
  const { base, bonus } = deliveryTies(contract, player);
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
        <div className="sheet__row receipt__total">
          <span>To your cash</span>
          <span className="sheet__amount">{formatMoneyChange(receipt.total)}</span>
        </div>
      </div>
      <div className="sheet__box">
        <BeforeAfter label="Cash" before={formatMoney(player.cash)} after={formatMoney(player.cash + receipt.total)} />
        {bonus > 0 && (
          <div className="sheet__row">
            <span className="sheet__label">Ties with your Exchange</span>
            <ContractTies base={base} bonus={bonus} />
          </div>
        )}
        <BeforeAfter label="Railroad ties" before={formatTies(ties)} after={formatTies(ties + base + bonus)} />
      </div>
    </>
  );
}
