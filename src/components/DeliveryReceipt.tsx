import React from "react";
import type { Contract } from "../Contract";
import type { PlayerProps } from "../stores/gameStore";
import { defaultDeliveringEngine, deliveringEngineMatters, deliveryBreakdown } from "../rules/finance";
import { getEngineType, type EngineSlot } from "../rules/playerBoard";
import { CommoditySources } from "./CommoditySources";
import { DeliverySummary } from "./DeliverySummary";
import { EngineSlotIcon } from "./EngineIcon";
import { ActionsSpentNote, RadioOption, Sheet, ShortOfCash } from "./Sheet";

export interface DeliveryReceiptProps {
  contract: Contract;
  player: PlayerProps;
  /** The player's seat, for their engine token colors. */
  playerID: string;
  /** Earned so far from contracts, for the before/after line. */
  ties: number;
  /** Whether it's the player's turn. Off turn the receipt can be looked at, but Deliver is disabled. */
  canAct: boolean;
  /** The player has taken two other actions this turn, so can't Run Trains: Deliver is disabled. */
  actionsSpent?: boolean;
  onDeliver: (engineSlot: EngineSlot | undefined) => boolean;
  onClose: () => void;
}

/**
 * What a delivery pays, line by line, before the player confirms. Bonus and debt-service
 * lines appear only when they change the total; the engine is asked for only when the two
 * engines would pay differently.
 */
export function DeliveryReceipt({ contract, player, playerID, ties, canAct, actionsSpent = false, onDeliver, onClose }: DeliveryReceiptProps): React.ReactElement {
  const slots = ([0, 1] as EngineSlot[]).filter((slot) => player.engines[slot] !== null);
  const askEngine = deliveringEngineMatters(player.engines);
  const [slot, setSlot] = React.useState<EngineSlot | undefined>(askEngine ? slots[0] : undefined);
  const engine = slot !== undefined ? player.engines[slot] : defaultDeliveringEngine(player.engines);
  const receipt = deliveryBreakdown(player, contract, engine);
  const commodity = contract.commodity;

  return (
    <Sheet title={`Deliver ${commodity} to ${contract.destinationKey}`} onClose={onClose}>
      {askEngine && (
        <div className="sheet__field">
          <span className="sheet__label">Which engine made the delivery?</span>
          <div className="sheet__options" role="radiogroup" aria-label="Delivering engine">
            {slots.map((s) => (
              <RadioOption key={s} name="deliveringEngine" checked={slot === s} onSelect={() => setSlot(s)}>
                <span className="engineLabel">
                  <EngineSlotIcon playerID={playerID} avatarColor={player.avatarColor} slot={s} />
                  {getEngineType(player.engines[s]!).name}
                </span>
              </RadioOption>
            ))}
          </div>
        </div>
      )}
      <DeliverySummary contract={contract} player={player} receipt={receipt} engine={engine} ties={ties} />
      <CommoditySources commodity={contract.commodity} />
      {receipt.affordable ? (
        <>
          {actionsSpent && <ActionsSpentNote />}
          <button
            type="button"
            className="button sheet__primary"
            disabled={!canAct || actionsSpent}
            onClick={() => {
              if (onDeliver(slot)) onClose();
            }}
          >
            {contract.type === "private" ? "Deliver and choose a new contract" : "Deliver"}
          </button>
        </>
      ) : (
        <ShortOfCash alert>
          Debt service is more than this delivery pays plus your cash. Borrow first using Loans, then deliver.
        </ShortOfCash>
      )}
    </Sheet>
  );
}
