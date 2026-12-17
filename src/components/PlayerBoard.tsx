import React from "react";
import { fulfilledContractsNewestFirst, type Contract } from "../Contract";
import { ContractRows } from "./ContractRows";
import { EnginesPanel } from "./EnginesPanel";
import type { EngineSlot } from "../rules/playerBoard";
import { MARKET_CONTRACT_MIN_ENGINE } from "../rules/rulesData";
import { upgradeLabels } from "../rules/upgradeLabels";
import { bestEngineLevel, engineLevel } from "../rules/engines";
import type { GameState, GameContext, PlayerProps } from "../stores/gameStore";

export type GamePhase = "setup" | "play" | "game-end";

export interface PlayerBoardProps {
  G: GameState;
  ctx: GameContext;
  playerID: string | null;
  startingContractExists: boolean;
  currentPhase: GamePhase;
  onOpenPrivateContractModal?: () => void;
  /** Opens the delivery receipt for one of the player's contracts, when they tap it (on their turn or not). */
  onToggleFulfilled: (contractID: string) => void;
  /** Opens the claim sheet for an open market contract, when they tap it (on their turn or not). */
  onClaimContract?: (contractID: string) => void;
  onSetCargo?: (slot: EngineSlot, commodity: string | null) => boolean;
  /** Opens the Buy engine sheet, when the player taps one of their engines' names (on their turn or not). */
  onOpenBuyEngine?: () => void;
}

/**
 * Home: during setup, whose turn it is to choose starting cities (nothing while it's this
 * player's); in play, a card with the player's engines and
 * contracts, then the market as rows valued for them (high enough to be seen without scrolling
 * on a small phone), then their upgrades and fulfilled contracts. Until they have either, those
 * two fold into one "Your railroad" line, so an early game isn't a column of empty sections.
 */
export function PlayerBoard({
  G,
  ctx,
  playerID,
  currentPhase,
  onToggleFulfilled,
  onClaimContract,
  onSetCargo,
  onOpenBuyEngine,
}: PlayerBoardProps): React.ReactElement | null {
  const effectivePlayerID = playerID ?? ctx.currentPlayer;
  const activePlayer = G.players.find(([key]) => key === effectivePlayerID);
  // At game end nobody has a turn, so Home is read-only.
  const isPlayerTurn = currentPhase !== "game-end" && playerID === ctx.currentPlayer;
  /** Each section is named by its heading. */
  const headingId = React.useId();

  if (!activePlayer) return null;

  const [key, playerProps] = activePlayer;
  const canAct = isPlayerTurn && playerID === key;

  // The choice itself is in the starting cities sheet (Board), which opens on the player's turn.
  const setupStatus = (): string | null => {
    if (playerProps.activeCities.length > 0) {
      return `Your starting cities are ${playerProps.activeCities.join(" & ")}.`;
    }
    if (isPlayerTurn) return null;
    const current = G.players.find(([id]) => id === ctx.currentPlayer)?.[1];
    return current ? `Waiting for ${current.name} to choose starting cities.` : "Waiting to choose starting cities.";
  };

  const mine = G.contracts.filter((c: Contract) => c.playerID === key && !c.fulfilled);
  // Expiring contracts first, soonest to leave the tableau at the top; then oldest first.
  const market = G.contracts
    .filter((c: Contract) => c.type === "market" && c.playerID === null && !c.fulfilled)
    .sort(
      (a: Contract, b: Contract) =>
        (a.roundsLeft ?? Infinity) - (b.roundsLeft ?? Infinity) || a.creationTime - b.creationTime
    );
  const fulfilled = fulfilledContractsNewestFirst(G.contracts, key);
  const upgrades = upgradeLabels(playerProps);
  // The first Mogul anyone buys opens the market; after that an empty tableau just means none are open.
  const marketOpened = G.players.some(
    ([, p]) => bestEngineLevel(p.engines) >= engineLevel(MARKET_CONTRACT_MIN_ENGINE)
  );

  return (
    <div className="playerBoard">
      <div className="playerBoard__player">
        {currentPhase === "setup" && setupStatus() && (
          <p className="playerBoard__setupStatus">{setupStatus()}</p>
        )}
        {(currentPhase === "play" || currentPhase === "game-end") && (
          <div className="home">
            {/* What the player acts on each turn, set apart from the market and their history. */}
            <div className="infoCard">
              <section className="infoSection" aria-labelledby={`${headingId}-trains`}>
                <h2 className="infoSection__heading" id={`${headingId}-trains`}>Your trains</h2>
                <EnginesPanel
                  player={playerProps}
                  playerID={key}
                  canEdit={canAct}
                  onSetCargo={(slot, commodity) => onSetCargo?.(slot, commodity) ?? false}
                  // Off turn too, to look at what they could buy; the sheet's Buy button waits for their turn.
                  onBuyEngine={currentPhase === "play" && playerID === key ? onOpenBuyEngine : undefined}
                />
              </section>
              <section className="infoSection" aria-labelledby={`${headingId}-contracts`}>
                <h2 className="infoSection__heading" id={`${headingId}-contracts`}>Your contracts</h2>
                <ContractRows
                  contracts={mine}
                  player={playerProps}
                  onSelect={(c) => onToggleFulfilled(c.id)}
                  emptyText="No contracts right now."
                />
              </section>
            </div>
            <section className="infoSection" aria-labelledby={`${headingId}-market`}>
              <h2 className="infoSection__heading" id={`${headingId}-market`}>Market</h2>
              <ContractRows
                contracts={market}
                player={playerProps}
                onSelect={onClaimContract ? (c) => onClaimContract(c.id) : undefined}
                emptyText={marketOpened ? "No open market contracts." : "The market opens when someone buys a 2-6-0 Mogul."}
                keepOrder
              />
            </section>
            {upgrades.length === 0 && fulfilled.length === 0 ? (
              // Early on, one line instead of two empty sections; they split once either has something.
              <section className="infoSection" aria-labelledby={`${headingId}-railroad`}>
                <h2 className="infoSection__heading" id={`${headingId}-railroad`}>Your railroad</h2>
                <p className="infoSection__summary">No upgrades yet · No deliveries yet</p>
              </section>
            ) : (
              <>
                <section className="infoSection" aria-labelledby={`${headingId}-upgrades`}>
                  <h2 className="infoSection__heading" id={`${headingId}-upgrades`}>Upgrades</h2>
                  {upgrades.length > 0 ? (
                    <div className="upgradeChips">
                      {upgrades.map((u) => (
                        <span key={u} className="upgradeChips__chip">
                          {u}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <p className="contractRows__empty">{currentPhase === "game-end" ? "None." : "None yet. Buy them from Actions."}</p>
                  )}
                </section>
                <section className="infoSection" aria-labelledby={`${headingId}-fulfilled`}>
                  <h2 className="infoSection__heading" id={`${headingId}-fulfilled`}>Fulfilled</h2>
                  <ContractRows contracts={fulfilled} emptyText="None yet." keepOrder />
                </section>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
