import React from "react";
import {
  citiesCutOff,
  pendingShortfall,
  saleCheck,
  saleTally,
  sellableSegments,
  withoutSegment,
  type SaleTally,
  type SoldSegment,
} from "../rules/bankruptcy";
import { BANKRUPTCY_TIES } from "../rules/rulesData";
import type { GameState, PlayerProps } from "../stores/gameStore";
import { formatMoney } from "../utils/money";
import { segmentName } from "../utils/segmentName";
import { segmentCount } from "./BuyTrackSheet";
import { EngineMoves } from "./EngineMoves";
import { Sheet } from "./Sheet";

export interface BankruptcySheetProps {
  player: PlayerProps;
  /** The debt service charged. */
  owed: number;
  /** What the player's cash didn't cover of it. */
  shortfall: number;
  /** The Segments chosen so far, in the order chosen. */
  chosen: readonly string[];
  onChoose: (chosen: string[]) => void;
  onSell: (segments: string[]) => void;
}

/**
 * A bankrupt player chooses Segments to sell: what they've chosen so far, the button that sells
 * them, then everything else they may sell. It can't be closed, only answered.
 */
export function BankruptcySheet({ player, owed, shortfall, chosen, onChoose, onSell }: BankruptcySheetProps): React.ReactElement {
  const tallyRef = React.useRef<HTMLUListElement>(null);
  const listRef = React.useRef<HTMLUListElement>(null);
  const tally: SaleTally = React.useMemo(() => saleTally(player, shortfall, chosen), [player, shortfall, chosen]);
  const sellable: SoldSegment[] = React.useMemo(() => sellableSegments(player, chosen), [player, chosen]);
  const soldKeys = tally.sold.map((s) => s.key);
  const cutOff = citiesCutOff(player.track ?? [], soldKeys);
  const sale = soldKeys.length > 0 ? `Sell ${segmentCount(soldKeys.length)} for ${formatMoney(tally.total)}` : "";
  const loan = tally.borrowed > 0 ? `orrow ${formatMoney(tally.borrowed)}` : "";
  const label = loan ? (sale ? `${sale} and b${loan}` : `B${loan}`) : sale || "Sell segments";

  return (
    <Sheet title="You're bankrupt">
      <div className="bankruptcy">
        <p className="sheet__message">
          Debt service was {formatMoney(owed)} and you had {formatMoney(owed - shortfall)}. You lose {-BANKRUPTCY_TIES}{" "}
          railroad ties. Sell segments to cover the other {formatMoney(shortfall)}.
        </p>

        {tally.lines.length > 0 && (
          <ul className="bankruptcy__tally" ref={tallyRef} tabIndex={-1} aria-label="Segments to sell">
            {tally.lines.map(({ key, value, needed }) => (
              <li key={key} className="bankruptcy__row">
                {needed ? (
                  <span className="bankruptcy__name">{segmentName(key)}</span>
                ) : (
                  <s className="bankruptcy__name bankruptcy__name--unneeded">
                    <span className="visuallyHidden">Not needed: </span>
                    {segmentName(key)}
                  </s>
                )}
                {needed ? <span>{formatMoney(value)}</span> : <s className="bankruptcy__name--unneeded">{formatMoney(value)}</s>}
                <button
                  type="button"
                  className="plainButton sheet__iconButton buyTrack__remove"
                  aria-label={`Remove ${segmentName(key)}`}
                  onClick={() => {
                    tallyRef.current?.focus(); // The button pressed is about to go
                    onChoose(withoutSegment(player, chosen, key));
                  }}
                >
                  <svg className="sheet__icon" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M3 3l10 10M13 3 3 13" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        )}

        {tally.borrowed > 0 && (
          <p className="sheet__note">
            You have nothing else you can sell, so {formatMoney(tally.borrowed)} goes on your debt.
          </p>
        )}
        <button type="button" className="button sheet__primary" disabled={!tally.ready} onClick={() => onSell(soldKeys)}>
          {label}
        </button>
        {cutOff.length > 0 && (
          <div className="bankruptcy__engines">
            <EngineMoves cutOff={cutOff} />
          </div>
        )}

        {sellable.length > 0 && (
          <ul
            className={`bankruptcy__list${tally.ready ? " bankruptcy__list--off" : ""}`}
            ref={listRef}
            tabIndex={-1}
            aria-label="Segments you can sell"
          >
            {sellable.map(({ key, value }) => (
              <li key={key}>
                <button
                  type="button"
                  className="plainButton bankruptcy__row bankruptcy__row--button"
                  disabled={tally.ready}
                  onClick={() => {
                    listRef.current?.focus(); // The row pressed is about to go
                    onChoose([...chosen, key]);
                  }}
                >
                  <span className="bankruptcy__name">{segmentName(key)}</span>
                  <span>{formatMoney(value)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
        <span className="visuallyHidden" role="status">
          {chosen.length > 0 && label}
        </span>
      </div>
    </Sheet>
  );
}

export interface BankruptcySaleProps {
  G: GameState;
  playerID: string | null;
  onSell: (playerID: string, segments: string[]) => boolean;
}

/**
 * This player's sale, whenever they have one to make. Keep it mounted: two players can sell at
 * once, and the server takes one save and refuses the other. The refused device then gets a game
 * in which its player hasn't sold, and this makes the same sale again. What's chosen so far is only
 * here, so reloading starts over.
 */
export function BankruptcySale({ G, playerID, onSell }: BankruptcySaleProps): React.ReactElement | null {
  const shortfall = pendingShortfall(G, playerID);
  const round = G.roundReport?.round ?? null;
  const player = G.players.find(([id]) => id === playerID)?.[1];
  const [choice, setChoice] = React.useState<{ round: number | null; keys: readonly string[] }>({ round: null, keys: [] });
  /** The sale this player confirmed, and the round it's for. */
  const confirmed = React.useRef<{ round: number | null; keys: string[] } | null>(null);

  const sell = (keys: string[]) => {
    if (!playerID) return;
    confirmed.current = onSell(playerID, keys) ? { round, keys } : null;
  };

  // Before the sheet paints, so it doesn't flash up again over a sale that's already made.
  React.useLayoutEffect(() => {
    if (shortfall !== null && confirmed.current && confirmed.current.round === round) sell(confirmed.current.keys);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- each new game state is checked once
  }, [G]);

  if (shortfall === null || !player) return null;
  // A playtest edit can change the track under what's chosen.
  const chosen = choice.round === round && (choice.keys.length === 0 || saleCheck(player)(choice.keys)) ? choice.keys : [];
  return (
    <BankruptcySheet
      player={player}
      owed={G.roundReport!.debtService![playerID!].paid}
      shortfall={shortfall}
      chosen={chosen}
      onChoose={(keys) => setChoice({ round, keys })}
      onSell={sell}
    />
  );
}
