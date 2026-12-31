import React from "react";
import type { Contract } from "../Contract";
import type { PlayerProps } from "../stores/gameStore";
import { defaultDeliveringEngine, deliveringEngineMatters, deliveryBreakdown } from "../rules/finance";
import { formatCommodity, getEngineType, type EngineSlot } from "../rules/playerBoard";
import { CommodityIcon } from "./CommodityIcon";
import { playerTrack } from "./CommodityMap";
import { CommoditySources } from "./CommoditySources";
import { DeliverySummary } from "./DeliverySummary";
import { EngineSlotIcon } from "./EngineIcon";
import { RadioOption, Sheet } from "./Sheet";

export interface ClaimSheetProps {
  contract: Contract;
  player: PlayerProps;
  /** The player's seat, for their engine token colors. */
  playerID: string;
  /** Earned so far from contracts, for the before/after line. */
  ties: number;
  /** Why the player can't claim it (no Mogul, already holds a claim), or null if they can. */
  refusal: string | null;
  /** Whether it's the player's turn. Off turn the sheet can be looked at, but Claim is disabled. */
  canAct: boolean;
  /** `cargoSlot` records the commodity on that engine; undefined claims without recording cargo. */
  onClaim: (cargoSlot: EngineSlot | undefined) => boolean;
  onClose: () => void;
}

/** "Contract will expire and be removed from the market in 2 rounds.", or nothing before its timer starts. */
function expiryText(contract: Contract): string | null {
  if (contract.roundsLeft === undefined) return null;
  const rounds = Math.max(1, contract.roundsLeft);
  return `Contract will expire and be removed from the market in ${rounds} ${rounds === 1 ? "round" : "rounds"}.`;
}

/**
 * Claim an open market contract, optionally recording its commodity on one of the player's
 * engines (cargo is optional; contracts can be fulfilled without it). Shows what delivering it
 * would pay, counting the bonus of the engine picked for the cargo.
 */
export function ClaimSheet({ contract, player, playerID, ties, refusal, canAct, onClaim, onClose }: ClaimSheetProps): React.ReactElement {
  const slots = ([0, 1] as EngineSlot[]).filter((slot) => player.engines[slot] !== null);
  // An engine already carrying this commodity comes first, then an empty one.
  const carryingSlot = slots.find((slot) => player.cargo[slot] === contract.commodity);
  const emptySlot = slots.find((slot) => player.cargo[slot] === null);
  const [cargoSlot, setCargoSlot] = React.useState<EngineSlot | null>(carryingSlot ?? emptySlot ?? null);
  const engine = cargoSlot !== null ? player.engines[cargoSlot] : defaultDeliveringEngine(player.engines);
  const receipt = deliveryBreakdown(player, contract, engine);
  const expiry = expiryText(contract);
  const commodity = formatCommodity(contract.commodity);

  return (
    <Sheet title={`Claim ${contract.commodity} to ${contract.destinationKey}`} onClose={onClose}>
      <DeliverySummary contract={contract} player={player} receipt={receipt} engine={engine} ties={ties} />
      {deliveringEngineMatters(player.engines) && <p className="sheet__note">Depends on which engine delivers.</p>}
      {refusal ? (
        <>
          <CommoditySources commodity={contract.commodity} mine={playerTrack(playerID, player)} />
          <p className="sheet__message" role="alert">
            {refusal}
            {expiry && ` ${expiry}`}
          </p>
        </>
      ) : (
        <>
          <div className="sheet__options" role="radiogroup" aria-label="Record cargo">
            {slots.map((slot) => {
              const current = player.cargo[slot];
              return (
                <RadioOption key={slot} name="claimCargo" checked={cargoSlot === slot} onSelect={() => setCargoSlot(slot)}>
                  <span className="claimSheet__engine">
                    <span className="engineLabel">
                      <EngineSlotIcon playerID={playerID} avatarColor={player.avatarColor} slot={slot} />
                      {getEngineType(player.engines[slot]!).name}
                    </span>
                    <span className={`engines__cargo${current ? "" : " engines__cargo--none"}`}>
                      {current && <CommodityIcon commodity={current} />}
                      <span>{current ? formatCommodity(current) : "No cargo"}</span>
                    </span>
                  </span>
                </RadioOption>
              );
            })}
            <RadioOption name="claimCargo" checked={cargoSlot === null} onSelect={() => setCargoSlot(null)}>
              <span>Don't record cargo</span>
            </RadioOption>
          </div>
          <CommoditySources commodity={contract.commodity} mine={playerTrack(playerID, player)} />
          <button
            type="button"
            className="button sheet__primary"
            disabled={!canAct}
            onClick={() => {
              if (onClaim(cargoSlot ?? undefined)) onClose();
            }}
          >
            Claim contract
          </button>
          <p className="sheet__note">
            A new market contract replaces this one for everyone. {commodity} still has to reach{" "}
            {contract.destinationKey} to fulfill it.{expiry && ` ${expiry}`}
          </p>
        </>
      )}
    </Sheet>
  );
}
