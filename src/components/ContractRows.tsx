import React from "react";
import { moneyValue, railroadTieValue, type Contract } from "../Contract";
import type { PlayerProps } from "../stores/gameStore";
import { deliveryRange } from "../rules/finance";
import { contractTieIcons } from "../shared/assets/icons";
import type { MapTrackOwner } from "../map/MapTrack";
import { CommodityIcon } from "./CommodityIcon";
import { CommodityMapButton } from "./CommodityMap";
import { formatMoney } from "../utils/money";
export interface ContractRowsProps {
  contracts: Contract[];
  /** The viewing player, for values net of their debt service; omit to show base values. */
  player?: PlayerProps;
  /** What tapping an unfulfilled contract does; omit to make the rows not clickable. */
  onSelect?: (contract: Contract) => void;
  /** Shown when there are no contracts. */
  emptyText: string;
  /** Keep the given order instead of sorting oldest first (e.g. the market, soonest to expire first). */
  keepOrder?: boolean;
  /**
   * Rows pick one contract (the private contract offers): the selected one's id, or null for
   * none. The selected row shows the map icon in place of its value.
   */
  selectedID?: string | null;
  /** The player's track, for the selected row's map. */
  mine?: MapTrackOwner;
  /** The list's accessible name, where the heading above it doesn't give one (the offers). */
  label?: string;
}

function commodityLabel(commodity: string): string {
  return commodity.charAt(0).toUpperCase() + commodity.slice(1);
}

function moneyText(low: number, high: number): string {
  return low === high ? formatMoney(low) : `${formatMoney(low)}–${formatMoney(high)}`;
}

/**
 * What a contract pays the player: the net, and the amount before debt service when that
 * lowers it. A range when their engines would pay differently (a Mountain or Challenger with
 * another engine); `byEngine` says so.
 */
export function payoutFor(contract: Contract, player: PlayerProps | undefined): { net: string; gross: string | null; byEngine: boolean } {
  if (!player) return { net: formatMoney(moneyValue(contract)), gross: null, byEngine: false };
  const { low, high } = deliveryRange(player, contract);
  const gross = (r: typeof low) => r.value + r.engineBonus + r.stationsBonus;
  return {
    net: moneyText(low.net, high.net),
    gross: low.debtService > 0 ? moneyText(gross(low), gross(high)) : null,
    byEngine: low.net !== high.net,
  };
}

/**
 * Contracts as compact rows: commodity and destination, badges (claimed market contract,
 * rounds left before an open one expires), railroad ties, and the value to the viewing
 * player, struck through to the net when debt service lowers it. Pressing a row calls
 * `onSelect` (the delivery receipt or the claim sheet); without it the rows are plain text.
 * A list, so a screen reader says how many there are; rows that pick one contract are a radio
 * group instead.
 */
export function ContractRows({ contracts, player, onSelect, emptyText, keepOrder, selectedID, mine, label }: ContractRowsProps): React.ReactElement {
  const groupName = React.useId();
  if (contracts.length === 0) return <p className="contractRows__empty">{emptyText}</p>;
  const selectable = selectedID !== undefined;
  const sorted = keepOrder ? contracts : [...contracts].sort((a, b) => a.creationTime - b.creationTime);

  if (selectable) {
    return (
      <div className="contractRows" role="radiogroup" aria-label={label}>
        {sorted.map((contract) => (
          // The map button can't sit inside the row's label, so a row and its map share a slot.
          <div key={contract.id} className="contractRow__slot">
            <ContractRow
              contract={contract}
              player={player}
              selected={contract.id === selectedID}
              radioName={groupName}
              onSelect={onSelect ? () => onSelect(contract) : undefined}
            />
            {contract.id === selectedID && (
              <CommodityMapButton commodity={contract.commodity} mine={mine} className="contractRow__map" />
            )}
          </div>
        ))}
      </div>
    );
  }

  return (
    <ul className="contractRows" aria-label={label}>
      {sorted.map((contract) => (
        <li key={contract.id} className="contractRow__slot">
          <ContractRow
            contract={contract}
            player={player}
            onSelect={onSelect && !contract.fulfilled ? () => onSelect(contract) : undefined}
          />
        </li>
      ))}
    </ul>
  );
}

interface ContractRowProps {
  contract: Contract;
  player?: PlayerProps;
  /** In rows that pick one contract: whether this is the one. Undefined elsewhere. */
  selected?: boolean;
  /** In rows that pick one contract: the radio group's name. */
  radioName?: string;
  onSelect?: () => void;
}

/** A contract's railroad ties: the number, then the ties picture, which a screen reader reads as the word. */
function ContractTies({ contract }: { contract: Contract }): React.ReactElement {
  const ties = railroadTieValue(contract);
  return (
    <span className="contractRow__ties">
      {ties}
      <img className="contractRow__tieIcon" src={(contractTieIcons as Record<string, string>)[String(ties)]} alt="" />
      <span className="visuallyHidden">{ties === 1 ? " tie" : " ties"}</span>
    </span>
  );
}

function ContractRow({ contract, player, selected, radioName, onSelect }: ContractRowProps): React.ReactElement {
  const claimed = contract.type === "market" && contract.playerID !== null;
  const { net, gross, byEngine } = payoutFor(contract, contract.fulfilled ? undefined : player);
  const pickable = selected !== undefined;
  const classes = [
    onSelect || pickable ? "plainButton" : "",
    "contractRow",
    contract.type === "market" ? "contractRow--market" : "contractRow--private",
    contract.fulfilled ? "contractRow--fulfilled" : "",
    selected ? "contractRow--selected" : "",
  ]
    .filter(Boolean)
    .join(" ");

  const content = (
    <>
      <span className="contractRow__main">
        <CommodityIcon commodity={contract.commodity} />
        <span className="contractRow__name">
          {commodityLabel(contract.commodity)} to {contract.destinationKey}
        </span>
        {claimed && <span className="contractRow__chip">Market</span>}
        {contract.roundsLeft !== undefined && contract.playerID === null && (
          <span className={`contractRow__chip contractRow__chip--expiring${contract.roundsLeft <= 1 ? " contractRow__chip--last" : ""}`}>
            {contract.roundsLeft <= 1 ? (
              <>
                Last round<span className="visuallyHidden"> before it expires</span>
              </>
            ) : (
              <>
                <span className="visuallyHidden">Expires in </span>
                {contract.roundsLeft} rounds
              </>
            )}
          </span>
        )}
      </span>
      {selected ? (
        // Room for the map button, which sits over the row's right end.
        <span className="contractRow__mapSpace" aria-hidden="true" />
      ) : (
        <span className="contractRow__value">
          {!contract.fulfilled && (
            <>
              {gross !== null && (
                <>
                  <s className="contractRow__gross">
                    <span className="visuallyHidden">Before debt service </span>
                    {gross}
                  </s>
                  <span className="visuallyHidden">, after </span>
                </>
              )}
              <strong title={byEngine ? "Depends on which engine delivers" : undefined}>{net}</strong>
              {/* The tooltip reaches only a mouse; this reaches a screen reader. */}
              {byEngine && <span className="visuallyHidden">, depends on which engine delivers</span>}
              <span className="contractRow__dot" aria-hidden="true">
                ·
              </span>
            </>
          )}
          <ContractTies contract={contract} />
        </span>
      )}
    </>
  );

  if (pickable) {
    // A native radio, hidden: arrow keys move the choice, and a screen reader says "1 of 3, selected".
    return (
      <label className={classes}>
        <input
          type="radio"
          className="visuallyHidden"
          name={radioName}
          checked={selected}
          disabled={!onSelect}
          onChange={() => onSelect?.()}
        />
        {content}
      </label>
    );
  }
  return onSelect ? (
    <button type="button" className={classes} onClick={onSelect}>
      {content}
    </button>
  ) : (
    // Nothing to do with it (a fulfilled contract, another player's): text, not a disabled button.
    <div className={classes}>{content}</div>
  );
}
