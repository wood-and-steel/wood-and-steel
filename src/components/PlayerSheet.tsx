import React from "react";
import { fulfilledContractsNewestFirst } from "../Contract";
import { getPlayerAvatarColor } from "../utils/playerAvatar";
import { formatTies, tiesSoFar } from "../utils/ties";
import type { GameState } from "../stores/gameStore";
import { formatMoney } from "../utils/money";
import { ContractRows } from "./ContractRows";
import { EnginesPanel } from "./EnginesPanel";
import { PlayerAvatar } from "./PlayerAvatar";
import { upgradeLabels } from "../rules/upgradeLabels";
import { Sheet } from "./Sheet";

export interface PlayerSheetProps {
  G: GameState;
  playerID: string;
  /** Cash and debt show from round 1; in setup everyone still holds the $10,000 placeholder. */
  showMoney?: boolean;
  onClose: () => void;
}

/**
 * Another player's board, as a glance across the table would show it, laid out like Home: a card
 * with where they stand (ties, cash, debt, deliveries), then their engines and any cargo they recorded, their contracts (private and
 * claimed market, valued for them), their upgrades, and the contracts they've fulfilled, newest first.
 */
export function PlayerSheet({ G, playerID, showMoney = true, onClose }: PlayerSheetProps): React.ReactElement | null {
  /** Each section is named by its heading. */
  const headingId = React.useId();
  const props = G.players.find(([id]) => id === playerID)?.[1];
  if (!props) return null;
  const contracts = G.contracts.filter((c) => c.playerID === playerID && !c.fulfilled);
  const fulfilled = fulfilledContractsNewestFirst(G.contracts, playerID);
  const deliveries = fulfilled.length;
  const upgrades = upgradeLabels(props);
  const stats: { label: string; value: React.ReactNode; className?: string }[] = [
    { label: "Ties", value: formatTies(tiesSoFar(G, playerID)) },
    ...(showMoney
      ? [
          { label: "Cash", value: formatMoney(props.cash) },
          { label: "Debt", value: formatMoney(props.debt), className: props.debt > 0 ? "playerSheet__value--debt" : undefined },
        ]
      : []),
    { label: "Delivered", value: deliveries },
  ];

  return (
    <Sheet
      title={
        <span className="playerSheet__title">
          <PlayerAvatar name={props.name} avatarColor={getPlayerAvatarColor(playerID, props.avatarColor)} />
          {props.name}
        </span>
      }
      onClose={onClose}
    >
      <div className="playerSheet">
        {/* Where they stand */}
        <div className="infoCard playerSheet__standing" role="group" aria-label="Standing">
          <dl className="playerSheet__stats">
            {stats.map((s) => (
              <div key={s.label} className="playerSheet__stat">
                <dt className="playerSheet__label">{s.label}</dt>
                <dd className={`playerSheet__value${s.className ? ` ${s.className}` : ""}`}>{s.value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="infoSection" role="group" aria-labelledby={`${headingId}-trains`}>
          <h3 className="infoSection__heading" id={`${headingId}-trains`}>Trains</h3>
          <EnginesPanel
            player={props}
            playerID={playerID}
            canEdit={false}
            onSetCargo={() => false}
            label={`${props.name}'s engines`}
          />
        </div>

        <div className="infoSection" role="group" aria-labelledby={`${headingId}-contracts`}>
          <h3 className="infoSection__heading" id={`${headingId}-contracts`}>Contracts</h3>
          <ContractRows contracts={contracts} player={props} emptyText="None right now." />
        </div>

        <div className="infoSection" role="group" aria-labelledby={`${headingId}-upgrades`}>
          <h3 className="infoSection__heading" id={`${headingId}-upgrades`}>Upgrades</h3>
          {upgrades.length > 0 ? (
            <div className="upgradeChips">
              {upgrades.map((u) => (
                <span key={u} className="upgradeChips__chip">
                  {u}
                </span>
              ))}
            </div>
          ) : (
            <p className="contractRows__empty">None yet.</p>
          )}
        </div>

        <div className="infoSection" role="group" aria-labelledby={`${headingId}-fulfilled`}>
          <h3 className="infoSection__heading" id={`${headingId}-fulfilled`}>Delivered</h3>
          <ContractRows contracts={fulfilled} emptyText="None yet." keepOrder />
        </div>
      </div>
    </Sheet>
  );
}
