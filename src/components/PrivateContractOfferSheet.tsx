import React from "react";
import { generatePrivateContractOffers, type Contract } from "../Contract";
import { formatCommodity } from "../rules/playerBoard";
import type { GameState, GameContext } from "../stores/gameStore";
import { CommodityIcon } from "./CommodityIcon";
import { ContractRows, ContractTies, payoutFor } from "./ContractRows";
import { Sheet } from "./Sheet";

export interface PrivateContractOfferSheetProps {
  G: GameState;
  ctx: GameContext;
  onSelect: (commodity: string, destinationKey: string) => void;
  /** Closes the sheet when there are no offers. With offers, the player must take one: no Close. */
  onClose: () => void;
}

/**
 * The private contract offers to choose from: 2, 3, or 4 (3 with a Hub, one more with a
 * Regional Office; both are bought from the Actions sheet before offers are drawn). The offers
 * are drawn once, when the sheet opens. Tapping one selects it, and shows the map icon in place
 * of its value; the Take button at the foot takes it, with its value below. The player must
 * take one: there's no Close, and neither the backdrop nor Escape closes it, unless there are
 * no offers to take.
 */
export function PrivateContractOfferSheet({ G, ctx, onSelect, onClose }: PrivateContractOfferSheetProps): React.ReactElement {
  const [offers] = React.useState<Contract[]>(() =>
    generatePrivateContractOffers(G, ctx).map((spec, index) => ({
      ...spec,
      id: `offer-${index}`,
      type: "private",
      fulfilled: false,
      playerID: null,
      creationTime: index,
      turnsHeld: null,
    }))
  );
  const [selectedID, setSelectedID] = React.useState<string | null>(null);
  const selected = offers.find((offer: Contract) => offer.id === selectedID) ?? null;
  // Offers go to the current player, so their values are what that player would be paid.
  const player = G.players.find(([id]) => id === ctx.currentPlayer)?.[1];
  const payout = selected ? payoutFor(selected, player) : null;

  return (
    <Sheet title="Choose a new contract" onClose={offers.length === 0 ? onClose : undefined}>
      <ContractRows
        contracts={offers}
        player={player}
        keepOrder
        emptyText="No contracts can be offered right now."
        selectedID={selectedID}
        onSelect={(contract) => setSelectedID(contract.id)}
      />
      {offers.length > 0 && (
        <div className="contractOffers__take">
          <button
            type="button"
            className="button sheet__primary contractOffers__takeButton"
            disabled={!selected}
            onClick={() => selected && onSelect(selected.commodity, selected.destinationKey)}
          >
            {selected ? (
              <>
                Take <CommodityIcon commodity={selected.commodity} /> {formatCommodity(selected.commodity)} to{" "}
                {selected.destinationKey}
              </>
            ) : (
              "Take a contract"
            )}
          </button>
          {selected && payout && (
            <p className="contractOffers__value">
              {payout.gross !== null && <s className="contractRow__gross">{payout.gross}</s>}
              <strong title={payout.byEngine ? "Depends on which engine delivers" : undefined}>{payout.net}</strong>
              <span className="contractRow__dot" aria-hidden="true">
                ·
              </span>
              <ContractTies contract={selected} />
            </p>
          )}
        </div>
      )}
    </Sheet>
  );
}
