import React from "react";
import type { GameState, PlayerProps } from "../stores/gameStore";
import type { Moves } from "../stores/moves";
import type { TrackPlan } from "../hooks/useTrackPlan";
import { upgradeRefusal } from "../stores/gameActions";
import { enginePurchaseOptions, monopolizableCommodities } from "../rules/engines";
import { formatCommodity, getEngineType, type EngineSlot } from "../rules/playerBoard";
import { buildStateFor, trackPurchase } from "../rules/network";
import { indiePricePerRoute } from "../rules/railroads";
import { hasActionFor } from "../rules/turnActions";
import { MONOPOLY_TIES, UPGRADE_KEYS, UPGRADE_NAMES, UPGRADE_PRICES, type UpgradeKey } from "../rules/rulesData";
import { cities, commodities } from "../data";
import { CommodityIcon } from "./CommodityIcon";
import { CommodityMapButton } from "./CommodityMap";
import { contractTieIcons } from "../shared/assets/icons";
import { formatMoney, formatMoneyChange } from "../utils/money";
import { EngineSegments, EngineSlotIcon } from "./EngineIcon";
import { ActionsSpentNote, BeforeAfter, ListRow, Price, RadioOption, Sheet, ShortOfCash } from "./Sheet";
import { AcquireRailroadSheet } from "./AcquireRailroadSheet";
import { BuyTrackSheet, segmentCount } from "./BuyTrackSheet";

export type ActionsView = "menu" | "engine" | "upgrade" | "railroad" | "track";


const REGION_NAMES: Record<string, string> = {
  NW: "Northwest",
  NC: "North Central",
  NE: "Northeast",
  SW: "Southwest",
  SC: "South Central",
  SE: "Southeast",
};

/** One-line effects for the upgrades list, from the rulebook (docs/rulebook/). */
const UPGRADE_EFFECTS: Record<UpgradeKey, string> = {
  "service-yard": "Consolidation and better engines move 1 farther",
  "upgraded-stations": "+$3K on every delivery",
  roundhouse: "Hand cargo between engines",
  "employment-office": "Build 3 segments, not 2",
  timetable: "Keep moving after a delivery",
  "commodities-exchange": "Monopolize a commodity",
  hub: "Cheaper track and 3 contract choices",
  railyard: "A city supplies goods within 2",
  "regional-office": "+2 ties at game end",
};

export interface ActionsSheetProps {
  G: GameState;
  playerID: string;
  player: PlayerProps;
  moves: Moves;
  /** The track the player plans to buy. */
  trackPlan: TrackPlan;
  /** Opens the private contract offers; picking one replaces the player's private contract. */
  onNewPrivateContract: () => void;
  /** The view to open on; the Actions menu by default. */
  initialView?: ActionsView;
  /**
   * Whether it's the player's turn. Off turn only Buy engine opens (from an engine's name), to be
   * looked at, and Buy track (from Plan track), to plan. Their Buy buttons are disabled, as with a
   * contract off turn. True by default.
   */
  canAct?: boolean;
  onClose: () => void;
}

function shortfall(cost: number, cash: number): string | null {
  return cost > cash ? `${formatMoney(cost - cash)} short` : null;
}

/** The turn actions that involve the app, each with its price, plus this turn's money log. */
export function ActionsSheet({
  G,
  playerID,
  player,
  moves,
  trackPlan,
  onNewPrivateContract,
  initialView = "menu",
  canAct = true,
  onClose,
}: ActionsSheetProps): React.ReactElement {
  const [view, setView] = React.useState<ActionsView>(initialView);
  const back = () => setView("menu");
  // Two actions taken: everything can still be looked at, but nothing that takes another commits.
  const actionsSpent = canAct && !hasActionFor(G.turnActions, "buyEngine");
  // Null in a game started before the app recorded track: those type what they spent.
  const buildState = React.useMemo(
    () => buildStateFor(G.players, G.independentRailroads, playerID),
    [G.players, G.independentRailroads, playerID]
  );

  const planned = trackPlan.segments.map((s) => s.key);
  const plannedPurchase = buildState && planned.length > 0 ? trackPurchase(buildState, planned) : null;

  if (view === "engine") {
    // Opened straight from an engine's name, it's its own sheet, with no Actions menu to go back to.
    const onBack = initialView === "engine" ? undefined : back;
    return (
      <BuyEngineView
        playerID={playerID}
        player={player}
        moves={moves}
        canAct={canAct}
        actionsSpent={actionsSpent}
        onBack={onBack}
        onClose={onClose}
      />
    );
  }
  if (view === "upgrade") {
    return (
      <BuyUpgradeView
        G={G}
        playerID={playerID}
        player={player}
        moves={moves}
        actionsSpent={actionsSpent}
        onBack={back}
        onClose={onClose}
      />
    );
  }
  if (view === "railroad") {
    return (
      <AcquireRailroadSheet G={G} player={player} moves={moves} actionsSpent={actionsSpent} onBack={back} onClose={onClose} />
    );
  }
  if (view === "track") {
    // Plan track opens it straight, off turn.
    const onBack = initialView === "track" ? undefined : back;
    if (!buildState) {
      return (
        <PayForTrackView player={player} moves={moves} actionsSpent={actionsSpent} onBack={back} onClose={onClose} />
      );
    }
    return (
      <BuyTrackSheet
        G={G}
        playerID={playerID}
        player={player}
        state={buildState}
        moves={moves}
        plan={trackPlan}
        canAct={canAct}
        actionsSpent={actionsSpent}
        onBack={onBack}
        onClose={onClose}
      />
    );
  }

  const engineOptions = enginePurchaseOptions(player.engines, player.hubCity !== null);
  const cheapestEngine = engineOptions.reduce<(typeof engineOptions)[number] | null>(
    (best, o) => (best === null || o.cost < best.cost ? o : best),
    null
  );
  const affordableUpgrades = UPGRADE_KEYS.filter(
    (key) => UPGRADE_PRICES[key] <= player.cash && !isOwnedOrLocked(G, playerID, player, key)
  ).length;
  const entries = G.turnLedger?.playerID === playerID ? G.turnLedger.entries : [];

  return (
    <Sheet title="Actions" onClose={onClose}>
      {actionsSpent && <ActionsSpentNote />}
      <div className="sheet__list">
        <ListRow title="Buy engine" onSelect={() => setView("engine")}>
          <span className="sheet__label">
            {cheapestEngine
              ? `${getEngineType(cheapestEngine.engine).name} from ${formatMoney(cheapestEngine.cost)}`
              : "You have the best engine"}
          </span>
        </ListRow>
        <ListRow title="Buy track" onSelect={() => setView("track")}>
          <span className="sheet__label">
            {!buildState
              ? "Enter what you spent"
              : !plannedPurchase
                ? `Up to ${segmentCount(buildState.limit)}`
                : plannedPurchase.ok
                  ? `Your plan: ${segmentCount(planned.length)}, ${formatMoney(plannedPurchase.total)}`
                  : "Your plan needs a change"}
          </span>
        </ListRow>
        <ListRow title="Buy upgrade" onSelect={() => setView("upgrade")}>
          <span className="sheet__label">
            {affordableUpgrades === 1 ? "1 you can afford" : `${affordableUpgrades} you can afford`}
          </span>
        </ListRow>
        <ListRow title="Buy railroad" onSelect={() => setView("railroad")}>
          <span className="sheet__label">{formatMoney(indiePricePerRoute(G.contracts))} per route</span>
        </ListRow>
        <ListRow
          title="Discard and draw new contract"
          dimmed={actionsSpent}
          // Opening the offers already commits: the player must take one.
          onSelect={actionsSpent ? undefined : () => {
            onNewPrivateContract();
            onClose();
          }}
        >
          <span className="sheet__label">Replace your private contract</span>
        </ListRow>
        <ListRow
          title="Go first next round"
          dimmed={actionsSpent}
          onSelect={G.goFirstNextRound === undefined && !actionsSpent ? () => {
            if (moves.goFirstNextRound()) onClose();
          } : undefined}
        >
          <span className="sheet__label">
            {G.goFirstNextRound === undefined
              ? "Start next round; order otherwise stays the same"
              : G.goFirstNextRound === playerID
                ? "You go first next round"
                : `Locked: ${G.players.find(([id]) => id === G.goFirstNextRound)?.[1].name ?? "another player"} took it`}
          </span>
        </ListRow>
      </div>
      <div className="sheet__box">
        <h3 className="sheet__subhead">Money this turn</h3>
        {entries.length === 0 ? (
          <p className="sheet__note">No money has changed hands yet.</p>
        ) : (
          entries.map((entry, index) => (
            <div key={index} className="sheet__row">
              <span>{entry.label}</span>
              <span>{formatMoneyChange(entry.amount)}</span>
            </div>
          ))
        )}
        <p className="sheet__note">Undo reverses everything this turn.</p>
      </div>
    </Sheet>
  );
}

/** Upgrades from cheapest to dearest; equal prices keep player-board order. */
const UPGRADES_BY_PRICE = [...UPGRADE_KEYS].sort((a, b) => UPGRADE_PRICES[a] - UPGRADE_PRICES[b]);

function isOwnedOrLocked(G: GameState, playerID: string, player: PlayerProps, key: UpgradeKey): boolean {
  if (key === "hub") return player.hubCity !== null;
  if (key === "regional-office") return player.regionalOffice !== null;
  if (player.upgrades.includes(key)) return true;
  return key === "service-yard" && upgradeRefusal(G, playerID, player, key) !== null;
}

interface ViewProps {
  player: PlayerProps;
  moves: Moves;
  /** The player has taken the turn's two actions: the view can be looked at, but not bought from. */
  actionsSpent: boolean;
  /** Back to the Actions menu; omit when the sheet was opened on its own. */
  onBack?: () => void;
  onClose: () => void;
}

function BuyEngineView({
  playerID,
  player,
  moves,
  canAct,
  actionsSpent,
  onBack,
  onClose,
}: ViewProps & { playerID: string; canAct: boolean }): React.ReactElement {
  const options = enginePurchaseOptions(player.engines, player.hubCity !== null);
  const key = (o: (typeof options)[number]) => `${o.engine}-${o.slot}`;
  // Start on the first one the player can afford, so Buy is one tap away on their turn.
  const [chosenKey, setChosenKey] = React.useState<string | null>(() => {
    const first = options.find((o) => o.cost <= player.cash) ?? options[0];
    return first ? key(first) : null;
  });
  const chosen = options.find((o) => key(o) === chosenKey) ?? null;
  return (
    <Sheet title="Buy engine" onClose={onClose} onBack={onBack}>
      {options.length === 0 ? (
        <p className="sheet__note">You already have the best engine.</p>
      ) : (
        <>
          <div className="sheet__options" role="radiogroup" aria-label="Engine to buy">
            {options.map((o) => (
              <RadioOption key={key(o)} name="buyEngine" checked={chosenKey === key(o)} onSelect={() => setChosenKey(key(o))}>
                <span className="sheet__row">
                  <strong>{getEngineType(o.engine).name}</strong>
                  <Price price={o.cost} cash={player.cash} />
                </span>
                <span className="sheet__label engineLabel">
                  <EngineSegments count={getEngineType(o.engine).distance} /> ·{" "}
                  {o.tradeIn ? "trades in your" : "on your empty"}
                  <EngineSlotIcon playerID={playerID} avatarColor={player.avatarColor} slot={o.slot} />
                  {o.tradeIn ? getEngineType(o.tradeIn).name : "token"}
                  {o.skip ? " · Hub order, +$5K" : ""}
                </span>
              </RadioOption>
            ))}
          </div>
          {actionsSpent && <ActionsSpentNote />}
          <button
            type="button"
            className="button sheet__primary"
            disabled={!canAct || actionsSpent || chosen === null || chosen.cost > player.cash}
            onClick={() => {
              if (chosen && moves.buyEngine(chosen.slot, chosen.engine)) onClose();
            }}
          >
            {chosen ? `Buy ${getEngineType(chosen.engine).name}` : "Buy engine"}
          </button>
        </>
      )}
      <p className="sheet__note">
        A new engine goes on any city in your network; a trade-in stays where the old one was, with its cargo.
      </p>
    </Sheet>
  );
}

function BuyUpgradeView({
  G,
  playerID,
  player,
  moves,
  actionsSpent,
  onBack,
  onClose,
}: ViewProps & { G: GameState; playerID: string }): React.ReactElement {
  const [chosen, setChosen] = React.useState<UpgradeKey | null>(null);
  const [choice, setChoice] = React.useState("");
  const refusalId = React.useId();

  if (chosen) {
    const key: UpgradeKey = chosen;
    const price = UPGRADE_PRICES[key];
    const options = choiceOptions(G, playerID, player, key);
    const refusal = upgradeRefusal(G, playerID, player, key, choice || undefined);
    const short = shortfall(price, player.cash);
    return (
      <Sheet
        title={`Buy ${UPGRADE_NAMES[key]}`}
        onClose={onClose}
        onBack={() => {
          setChosen(null);
          setChoice("");
        }}
      >
        {key !== "commodities-exchange" && <p className="sheet__note">{UPGRADE_EFFECTS[key]}.</p>}
        {key === "commodities-exchange" && (
          <ExchangeCommodityPicker G={G} playerID={playerID} value={choice} onChange={setChoice} />
        )}
        {options && (
          <label className="sheet__field">
            <span className="sheet__label">{options.label}</span>
            <select className="sheet__select" value={choice} onChange={(e) => setChoice(e.target.value)}>
              <option value="">Choose…</option>
              {options.groups.map((group) => (
                <optgroup key={group.label} label={group.label}>
                  {group.items.map((item) => (
                    <option key={item.value} value={item.value}>
                      {item.label}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        {key === "regional-office" && (
          <p className="sheet__note">Buy it once you connect to 5 cities in a region where no one else has routes.</p>
        )}
        {key === "commodities-exchange" && (
          <p className="sheet__note">
            Buy it once your track reaches every city that supplies the commodity. Awards railroad ties and offers 
            the commodity more often in private contracts.
          </p>
        )}
        <div className="sheet__box">
          <BeforeAfter label="Cash" before={formatMoney(player.cash)} after={formatMoney(player.cash - price)} />
        </div>
        {short ? (
          <ShortOfCash>{short}</ShortOfCash>
        ) : (
          <>
            {/* Why Buy is disabled, as text: a disabled button can't take focus, so a tooltip would
                reach only a mouse. Before a choice it's what to do next ("Choose a city for the Hub"). */}
            {refusal !== null && (
              <p className={choice ? "sheet__warning" : "sheet__note"} id={refusalId}>
                {refusal}.
              </p>
            )}
            {actionsSpent && <ActionsSpentNote />}
            <button
              type="button"
              className="button sheet__primary"
              disabled={actionsSpent || refusal !== null}
              aria-describedby={refusal !== null ? refusalId : undefined}
              onClick={() => {
                if (moves.buyUpgrade(key, choice || undefined)) onClose();
              }}
            >
              Buy {UPGRADE_NAMES[key]} for {formatMoney(price)}
            </button>
          </>
        )}
      </Sheet>
    );
  }

  return (
    <Sheet title="Upgrades" onClose={onClose} onBack={onBack}>
      <div className="sheet__list">
        {UPGRADES_BY_PRICE.map((key) => {
          const price = UPGRADE_PRICES[key];
          const owned =
            key === "hub"
              ? player.hubCity
              : key === "regional-office"
                ? player.regionalOffice && REGION_NAMES[player.regionalOffice]
                : player.upgrades.includes(key)
                  ? key === "commodities-exchange"
                    ? player.exchangeCommodity ?? "Owned"
                    : "Owned"
                  : null;
          const locked = !owned && key === "service-yard" ? upgradeRefusal(G, playerID, player, key) : null;
          return (
            <ListRow
              key={key}
              title={UPGRADE_NAMES[key]}
              aside={
                owned ? (
                  <span className="upgrades__owned">{owned}</span>
                ) : locked ? (
                  <span className="sheet__label">Locked</span>
                ) : (
                  <Price price={price} cash={player.cash} />
                )
              }
              onSelect={owned || locked || price > player.cash ? undefined : () => setChosen(key)}
            >
              <span className="sheet__label">{locked ?? UPGRADE_EFFECTS[key]}</span>
            </ListRow>
          );
        })}
      </div>
    </Sheet>
  );
}

interface ChoiceOptions {
  label: string;
  groups: { label: string; items: { value: string; label: string }[] }[];
}

/** What an upgrade asks for in a select: the Hub's city or the Regional Office's region. */
function choiceOptions(G: GameState, playerID: string, player: PlayerProps, upgrade: UpgradeKey): ChoiceOptions | null {
  const others = G.players.filter(([id]) => id !== playerID).map(([, p]) => p);
  if (upgrade === "hub") {
    const taken = new Set(others.map((p) => p.hubCity));
    const mine = player.activeCities.filter((c) => !taken.has(c)).sort();
    const rest = [...cities.keys()].filter((c) => !taken.has(c) && !mine.includes(c)).sort();
    const item = (c: string) => ({ value: c, label: cities.get(c)?.label ?? c });
    return {
      label: "City for your Hub",
      groups: [
        { label: "Your cities", items: mine.map(item) },
        { label: "Other cities", items: rest.map(item) },
      ],
    };
  }
  if (upgrade === "regional-office") {
    const taken = new Set(others.map((p) => p.regionalOffice));
    return {
      label: "Region",
      groups: [
        {
          label: "Regions",
          items: Object.keys(REGION_NAMES)
            .filter((r) => !taken.has(r as PlayerProps["regionalOffice"]))
            .map((r) => ({ value: r, label: REGION_NAMES[r] })),
        },
      ],
    };
  }
  return null;
}

/**
 * The Exchange's commodity: each one free to monopolize, with its icon, grouped by how many
 * cities supply it. The selected one, and the one under the mouse, shows the map icon at the
 * right of its highlight; the map leaves the selection as it was.
 */
function ExchangeCommodityPicker({
  G,
  playerID,
  value,
  onChange,
}: {
  G: GameState;
  playerID: string;
  value: string;
  onChange: (commodity: string) => void;
}): React.ReactElement {
  const id = React.useId();
  const taken = new Set(G.players.filter(([id]) => id !== playerID).map(([, p]) => p.exchangeCommodity));
  const free = monopolizableCommodities().filter((c) => !taken.has(c));
  const groups = Object.keys(MONOPOLY_TIES)
    .map(Number)
    .sort((a, b) => a - b)
    .map((count) => ({ count, items: free.filter((c) => commodities.get(c)?.cities.length === count) }))
    .filter((group) => group.items.length > 0);
  return (
    <div className="sheet__field" role="radiogroup" aria-labelledby={`${id}-label`}>
      <span className="sheet__label" id={`${id}-label`}>
        Choose a commodity to monopolize:
      </span>
      {groups.map((group) => (
        <div
          key={group.count}
          className="exchangePicker__group"
          role="group"
          aria-labelledby={`${id}-${group.count}`}
        >
          <h3 className="infoSection__heading" id={`${id}-${group.count}`}>
            In {group.count} cities · {MONOPOLY_TIES[group.count]}
            <img
              className="contractRow__tieIcon exchangePicker__tieIcon"
              src={(contractTieIcons as Record<string, string>)[String(MONOPOLY_TIES[group.count])]}
              alt=""
            />
            <span className="visuallyHidden"> ties</span>
          </h3>
          <div className="exchangePicker__items">
            {group.items.map((c) => (
              <div key={c} className={`exchangePicker__item${value === c ? " exchangePicker__item--selected" : ""}`}>
                {/* A native radio, hidden: one choice across every group, arrow keys move it. */}
                <label className="exchangePicker__choose">
                  <input
                    type="radio"
                    className="visuallyHidden"
                    name={`${id}-commodity`}
                    checked={value === c}
                    onChange={() => onChange(c)}
                  />
                  <CommodityIcon commodity={c} />
                  <span>{formatCommodity(c)}</span>
                </label>
                <CommodityMapButton commodity={c} className="exchangePicker__map" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Buy track in a game that doesn't record track: the player types what it cost. */
function PayForTrackView({ player, moves, actionsSpent, onBack, onClose }: ViewProps): React.ReactElement {
  const [thousands, setThousands] = React.useState("");
  const [amountError, setAmountError] = React.useState(false);
  const fieldId = React.useId();
  const amount = Number(thousands) * 1000;
  // Reads the live cash, which Loans can change while the sheet is open.
  const overCash = amount > player.cash;

  const pay = () => {
    if (actionsSpent || overCash) return;
    if (!/^[0-9]+$/.test(thousands) || amount <= 0) {
      setAmountError(true);
      return;
    }
    if (moves.payForTrack(amount)) onClose();
  };

  return (
    <Sheet title="Buy track" onClose={onClose} onBack={onBack}>
      <label className="sheet__field">
        <span className="sheet__label">What did this turn's track cost?</span>
        <span className={`track__field${amountError || overCash ? " track__field--error" : ""}`}>
          <span className="track__affix" aria-hidden="true">
            $
          </span>
          <input
            className="track__input"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-invalid={amountError || overCash}
            aria-describedby={`${fieldId}-units${amountError ? ` ${fieldId}-error` : ""}`}
            data-autofocus
            value={thousands}
            onChange={(e) => {
              setThousands(e.target.value.replace(/[^0-9]/g, ""));
              setAmountError(false);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                pay();
              }
            }}
          />
          <span className="track__affix track__affix--thousands" aria-hidden="true">
            ,000
          </span>
        </span>
      </label>
      <span className="visuallyHidden" id={`${fieldId}-units`}>
        In thousands of dollars.
      </span>
      {amountError && (
        <p className="sheet__warning" role="alert" id={`${fieldId}-error`}>
          Enter what the track cost, in thousands.
        </p>
      )}
      {/* The cash line below turns into a warning as the amount passes the cash; this says so. */}
      <p className="visuallyHidden" role="status">
        {overCash ? "More than your cash." : ""}
      </p>
      <div className="sheet__box">
        <BeforeAfter
          label={overCash ? "Not enough cash" : "Cash"}
          warning={overCash}
          before={formatMoney(player.cash)}
          after={formatMoney(amount > 0 && !overCash ? player.cash - amount : player.cash)}
        />
      </div>
      {actionsSpent && <ActionsSpentNote />}
      <button type="button" className="button sheet__primary" disabled={actionsSpent || overCash} onClick={pay}>
        Pay {thousands ? formatMoney(amount) : ""}
      </button>
    </Sheet>
  );
}
