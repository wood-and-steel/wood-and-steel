/**
 * Track-buying pop-up: while a human player draws track on their turn, lists each Segment they
 * added with its price (parallel surcharge and Hub discount included) and the total. Display only:
 * it charges nothing. Pinned to the map's top-right corner at a fixed size.
 */
import React from 'react';
import type { BoardPlayer } from './boardPlayers';
import { purchaseNote, type TrackPurchase } from './trackPurchases';

/** "$5,000" */
export function formatDollars(amount: number): string {
  return `$${amount.toLocaleString('en-US')}`;
}

/** A printed-price style total: small "$", large thousands, small ",000". */
function Total({ amount }: { amount: number }): React.ReactElement {
  const thousands = Math.floor(amount / 1000);
  const rest = String(amount % 1000).padStart(3, '0');
  return (
    <span className="trackPurchase__total" aria-label={`Total ${formatDollars(amount)}`}>
      <span className="trackPurchase__totalSmall">$</span>
      <span className="trackPurchase__totalLarge">{thousands.toLocaleString('en-US')}</span>
      <span className="trackPurchase__totalSmall">,{rest}</span>
    </span>
  );
}

export function TrackPurchasePopup({
  player,
  purchases,
}: {
  player: BoardPlayer;
  purchases: TrackPurchase[];
}): React.ReactElement {
  const total = purchases.reduce((sum, p) => sum + p.cost, 0);
  return (
    <section className="trackPurchase" aria-label="Buying track">
      <h2 className="trackPurchase__title">{player.name}: Buying track</h2>
      <ul className="trackPurchase__list">
        {purchases.map((p) => {
          const note = purchaseNote(p);
          return (
            <li key={p.routeKey} className="trackPurchase__row">
              <span className="trackPurchase__route">
                {p.label}
                {note && ` ${note}`}
              </span>
              <span className="trackPurchase__price">{formatDollars(p.cost)}</span>
            </li>
          );
        })}
      </ul>
      <div className="trackPurchase__footer">
        <Total amount={total} />
      </div>
    </section>
  );
}
