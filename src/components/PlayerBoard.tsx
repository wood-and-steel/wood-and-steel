import React from "react";
import { fulfilledContractsInOrder, type Contract } from "../Contract";
import { ContractRows } from "./ContractRows";
import { EnginesPanel } from "./EnginesPanel";
import { StartingRailroads } from "./StartingRailroads";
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
 * Home: during setup, whose turn it is to choose starting cities and where the independent
 * railroads are; in play, a card with the player's engines and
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

  if (!activePlayer) return null;

  const [key, playerProps] = activePlayer;
  const canAct = isPlayerTurn && playerID === key;

  // The choice itself is in the starting cities sheet (Board), which opens on the player's turn.
  const setupStatus = (): string => {
    if (playerProps.activeCities.length > 0) {
      return `Your starting cities are ${playerProps.activeCities.join(" & ")}.`;
    }
    if (isPlayerTurn) return "Choose your starting cities.";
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
  const fulfilled = fulfilledContractsInOrder(G.contracts, key);
  const upgrades = upgradeLabels(playerProps);
  // The first Mogul anyone buys opens the market; after that an empty tableau just means none are open.
  const marketOpened = G.players.some(
    ([, p]) => bestEngineLevel(p.engines) >= engineLevel(MARKET_CONTRACT_MIN_ENGINE)
  );

  return (
    <div className="playerBoard">
      <div className="playerBoard__player">
        {currentPhase === "setup" && (
          <div className="home">
            <p className="playerBoard__setupStatus">{setupStatus()}</p>
            {Object.keys(G.independentRailroads).length > 0 && (
              <section className="infoSection" aria-label="Independent railroads">
                <h3 className="infoSection__heading">Independent railroads</h3>
                <p className="infoSection__summary">Draw their starting routes on the map.</p>
                <StartingRailroads G={G} />
              </section>
            )}
          </div>
        )}
        {(currentPhase === "play" || currentPhase === "game-end") && (
          <div className="home">
            {/* What the player acts on each turn, set apart from the market and their history. */}
            <div className="infoCard">
              <section className="infoSection" aria-label="Your trains">
                <h3 className="infoSection__heading">Your trains</h3>
                <EnginesPanel
                  player={playerProps}
                  playerID={key}
                  canEdit={canAct}
                  onSetCargo={(slot, commodity) => onSetCargo?.(slot, commodity) ?? false}
                  // Off turn too, to look at what they could buy; the sheet's Buy button waits for their turn.
                  onBuyEngine={currentPhase === "play" && playerID === key ? onOpenBuyEngine : undefined}
                />
              </section>
              <section className="infoSection" aria-label="Your contracts">
                <h3 className="infoSection__heading">Your contracts</h3>
                <ContractRows
                  contracts={mine}
                  player={playerProps}
                  onSelect={(c) => onToggleFulfilled(c.id)}
                  emptyText="No contracts right now."
                />
              </section>
            </div>
            <section className="infoSection" aria-label="Market contracts">
              <h3 className="infoSection__heading">Market</h3>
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
              <section className="infoSection" aria-label="Your railroad">
                <h3 className="infoSection__heading">Your railroad</h3>
                <p className="infoSection__summary">No upgrades yet · No deliveries yet</p>
              </section>
            ) : (
              <>
                <section className="infoSection" aria-label="Your upgrades">
                  <h3 className="infoSection__heading">Upgrades</h3>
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
                <section className="infoSection" aria-label="Fulfilled contracts">
                  <h3 className="infoSection__heading">Fulfilled</h3>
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
