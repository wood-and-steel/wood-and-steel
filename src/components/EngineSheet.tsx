import React from "react";
import type { PlayerProps } from "../stores/gameStore";
import { enginePurchaseOptions } from "../rules/engines";
import { getEngineType, type EngineSlot, type EngineTypeId } from "../rules/playerBoard";
import { EngineSegments, EngineSlotIcon } from "./EngineIcon";
import { EnginesPanel } from "./EnginesPanel";
import { ListRow, Price, Sheet } from "./Sheet";

export interface EnginePurchaseListProps {
  playerID: string;
  player: PlayerProps;
  /** Buys the engine; omit to list them without letting any be pressed (off turn). */
  onBuy?: (slot: EngineSlot, engine: EngineTypeId) => void;
}

/** The engines the player can buy, each with its price; one they're short for can't be pressed. */
export function EnginePurchaseList({ playerID, player, onBuy }: EnginePurchaseListProps): React.ReactElement {
  const options = enginePurchaseOptions(player.engines, player.hubCity !== null);
  return (
    <>
      {options.length === 0 ? (
        <p className="sheet__note">You already have the best engine.</p>
      ) : (
        <div className="sheet__list">
          {options.map((o) => (
            <ListRow
              key={`${o.engine}-${o.slot}`}
              title={<strong>{getEngineType(o.engine).name}</strong>}
              aside={<Price price={o.cost} cash={player.cash} />}
              onSelect={onBuy && o.cost <= player.cash ? () => onBuy(o.slot, o.engine) : undefined}
            >
              <span className="sheet__label engineLabel">
                <EngineSegments count={getEngineType(o.engine).distance} /> ·{" "}
                {o.tradeIn ? "trades in your" : "on your empty"}
                <EngineSlotIcon playerID={playerID} avatarColor={player.avatarColor} slot={o.slot} />
                {o.tradeIn ? getEngineType(o.tradeIn).name : "token"}
                {o.skip ? " · Hub order, +$5K" : ""}
              </span>
            </ListRow>
          ))}
        </div>
      )}
      <p className="sheet__note">
        A new engine goes on any city in your network; a trade-in stays where the old one was, with its cargo.
      </p>
    </>
  );
}

export interface EngineSheetProps {
  playerID: string;
  player: PlayerProps;
  /** Whether it's the player's turn. Off turn the sheet opens too, but engines can't be bought. */
  canAct: boolean;
  /** Whether cargo can be recorded: during play, on the player's turn or not. */
  canSetCargo: boolean;
  onBuyEngine: (slot: EngineSlot, engine: EngineTypeId) => boolean;
  onSetCargo: (slot: EngineSlot, commodity: string | null) => boolean;
  onClose: () => void;
}

/**
 * Opened by tapping one of the player's engines: their engines with the cargo each carries
 * (pressing the cargo picks it), then the engines they can buy. Cargo can be recorded off turn;
 * buying waits for the player's turn.
 */
export function EngineSheet({
  playerID,
  player,
  canAct,
  canSetCargo,
  onBuyEngine,
  onSetCargo,
  onClose,
}: EngineSheetProps): React.ReactElement {
  return (
    <Sheet title="Your engines" onClose={onClose}>
      <section className="infoSection" aria-label="Cargo">
        <h3 className="infoSection__heading">Cargo</h3>
        <EnginesPanel player={player} playerID={playerID} canEdit={canSetCargo} onSetCargo={onSetCargo} />
      </section>
      <section className="infoSection" aria-label="Buy an engine">
        <h3 className="infoSection__heading">Buy an engine</h3>
        <EnginePurchaseList
          playerID={playerID}
          player={player}
          onBuy={
            canAct
              ? (slot, engine) => {
                  if (onBuyEngine(slot, engine)) onClose();
                }
              : undefined
          }
        />
        {!canAct && <p className="sheet__note">You can buy an engine on your turn.</p>}
      </section>
    </Sheet>
  );
}
