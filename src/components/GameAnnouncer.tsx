import React from "react";
import ReactDOM from "react-dom";
import type { Contract } from "../Contract";
import { formatCommodity } from "../rules/playerBoard";
import { useGameStore, type GameContext, type GameState } from "../stores/gameStore";
import { pendingShortfall, sellerNames } from "../rules/bankruptcy";
import { formatMoney, formatMoneyChange } from "../utils/money";

export interface GameAnnouncerProps {
  G: GameState;
  ctx: GameContext;
  /** This device's player. */
  playerID: string | null;
}

/** What the announcer compares the next state with. */
interface Seen {
  turnKey: string;
  ledgerLength: number;
  hasMoved: boolean;
  contractIDs: Set<string>;
}

function myLedger(G: GameState, playerID: string | null) {
  return G.turnLedger?.playerID === playerID ? G.turnLedger.entries : [];
}

function myOpenContracts(G: GameState, playerID: string | null): Contract[] {
  return G.contracts.filter((c: Contract) => c.playerID === playerID && !c.fulfilled);
}

function contractName(c: Contract): string {
  return `${formatCommodity(c.commodity)} to ${c.destinationKey}`;
}

/** Whose turn it is, said when a turn starts. */
function turnMessage(G: GameState, ctx: GameContext, playerID: string | null): string {
  if (ctx.phase === "game-end") return "The game has ended.";
  if (ctx.phase === "bankruptcy") {
    return pendingShortfall(G, playerID) !== null
      ? "You're bankrupt. Choose segments to sell."
      : `Waiting for ${sellerNames(G)} to sell track.`;
  }
  if (ctx.currentPlayer === playerID) {
    return ctx.phase === "setup" ? "Your turn. Choose your starting cities." : "Your turn.";
  }
  const name = G.players.find(([id]) => id === ctx.currentPlayer)?.[1].name ?? `Player ${ctx.currentPlayer}`;
  return `${name}'s turn.`;
}

/**
 * Says what changed for a screen reader, in a polite live region: whose turn it is when a turn
 * starts, and on this player's turn what each move did ("Bought Mogul, -$20K. Cash $4K."), a
 * contract they gained, and Undo. Sighted players see these in the toolbar, the money strip and
 * the contract list; nothing here is shown.
 *
 * Rendered into document.body and marked `data-sheet-reachable`, so a sheet's inert background
 * doesn't silence it (see Sheet).
 */
export function GameAnnouncer({ G, ctx, playerID }: GameAnnouncerProps): React.ReactElement {
  const hasMoved = useGameStore((s) => s.hasMovedThisTurn);
  const [message, setMessage] = React.useState<{ text: string; count: number }>({ text: "", count: 0 });
  const seen = React.useRef<Seen | null>(null);

  // While bankrupt players sell track, each sale changes who everyone waits for.
  const turnKey = `${ctx.phase}:${ctx.turn}:${ctx.playOrderPos}:${ctx.phase === "bankruptcy" ? sellerNames(G) : ""}`;
  React.useEffect(() => {
    const ledger = myLedger(G, playerID);
    const contracts = myOpenContracts(G, playerID);
    const before = seen.current;
    seen.current = {
      turnKey,
      ledgerLength: ledger.length,
      hasMoved,
      contractIDs: new Set(contracts.map((c) => c.id)),
    };

    const me = G.players.find(([id]) => id === playerID)?.[1];
    const parts: string[] = [];
    if (!before || before.turnKey !== turnKey) {
      parts.push(turnMessage(G, ctx, playerID));
    } else if (before.hasMoved && !hasMoved) {
      parts.push("Undone: this turn is back to how it started.");
      if (me && ctx.phase === "play") parts.push(`Cash ${formatMoney(me.cash)}.`);
    } else {
      for (const entry of ledger.slice(before.ledgerLength)) {
        parts.push(`${entry.label}, ${formatMoneyChange(entry.amount)}.`);
      }
      for (const c of contracts.filter((c) => !before.contractIDs.has(c.id))) {
        parts.push(c.type === "market" ? `Claimed ${contractName(c)}.` : `New contract: ${contractName(c)}.`);
      }
      if (me && ledger.length > before.ledgerLength) parts.push(`Cash ${formatMoney(me.cash)}.`);
    }
    if (parts.length > 0) setMessage((m: { text: string; count: number }) => ({ text: parts.join(" "), count: m.count + 1 }));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- compares each new state with the last
  }, [G, turnKey, hasMoved, playerID]);

  return ReactDOM.createPortal(
    <div className="visuallyHidden" role="status" data-sheet-reachable>
      {/* A new node each time, so the same words said twice are announced twice. */}
      <span key={message.count}>{message.text}</span>
    </div>,
    document.body
  );
}
