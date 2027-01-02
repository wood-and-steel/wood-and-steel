import React from "react";
import type { GameState, PlayerProps } from "../stores/gameStore";
import type { Moves } from "../stores/moves";
import type { TrackPlan } from "../hooks/useTrackPlan";
import { upgradeRefusal } from "../stores/gameActions";
import { enginePurchaseOptions, monopolizableCommodities } from "../rules/engines";
import { formatCommodity, getEngineType, type EngineSlot } from "../rules/playerBoard";
import { buildStateFor, suppliersReached, trackPurchase } from "../rules/network";
import { indiePricePerRoute } from "../rules/railroads";
import { TURN_ACTION_LABELS } from "../rules/turnActions";
import { MONOPOLY_TIES, UPGRADE_KEYS, UPGRADE_NAMES, UPGRADE_PRICES, type UpgradeKey } from "../rules/rulesData";
import { cities, commodities } from "../data";
import { CommodityIcon } from "./CommodityIcon";
import { CommodityMapButton, playerTrack } from "./CommodityMap";
import { ContractTies } from "./ContractTies";
import { formatMoney } from "../utils/money";
import { EngineSegments, EngineSlotIcon } from "./EngineIcon";
import { BeforeAfter, ListRow, Price, RadioOption, Sheet, ShortOfCash } from "./Sheet";
import { AcquireRailroadSheet } from "./AcquireRailroadSheet";
import { BuyTrackSheet, segmentCount } from "./BuyTrackSheet";
import { TurnActionsList } from "./TurnActionsList";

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
  /**
   * Opens the private contract offers; picking one replaces the player's private contract. Returns
   * false if the player decided against it, which leaves the Actions menu open.
   */
  onNewPrivateContract: () => boolean | void;
  /** The view to open on; the Actions menu by default. */
  initialView?: ActionsView;
  /** The engine whose name opened Buy engine, which starts on the first purchase for it. */
  engineSlot?: EngineSlot;
  /**
   * Whether it's the player's turn. Off turn only Buy engine opens (from an engine's name), to be
   * looked at, and Build track (from Plan track), to plan. Their Buy buttons are disabled, as with a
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
  engineSlot,
  canAct = true,
  onClose,
}: ActionsSheetProps): React.ReactElement {
  const [view, setView] = React.useState<ActionsView>(initialView);
  const back = () => setView("menu");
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
        slot={initialView === "engine" ? engineSlot : undefined}
        onBack={onBack}
        onClose={onClose}
      />
    );
  }
  if (view === "upgrade") {
    return <BuyUpgradeView G={G} playerID={playerID} player={player} moves={moves} onBack={back} onClose={onClose} />;
  }
  if (view === "railroad") {
    return (
      <AcquireRailroadSheet G={G} player={player} moves={moves} onBack={back} onClose={onClose} />
    );
  }
  if (view === "track") {
    // Plan track opens it straight, off turn.
    const onBack = initialView === "track" ? undefined : back;
    if (!buildState) return <PayForTrackView player={player} moves={moves} onBack={back} onClose={onClose} />;
    return (
      <BuyTrackSheet
        G={G}
        playerID={playerID}
        player={player}
        state={buildState}
        moves={moves}
        plan={trackPlan}
        canAct={canAct}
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

  return (
    <Sheet title="Actions" onClose={onClose}>
      <div className="sheet__list">
        <ListRow title={TURN_ACTION_LABELS.buildTrack} onSelect={() => setView("track")}>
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
        <ListRow title={TURN_ACTION_LABELS.buyEngine} onSelect={() => setView("engine")}>
          <span className="sheet__label">
            {cheapestEngine
              ? `${getEngineType(cheapestEngine.engine).name} from ${formatMoney(cheapestEngine.cost)}`
              : "You have the best engine"}
          </span>
        </ListRow>
        <ListRow title={TURN_ACTION_LABELS.buyUpgrade} onSelect={() => setView("upgrade")}>
          <span className="sheet__label">
            {affordableUpgrades === 1 ? "1 you can afford" : `${affordableUpgrades} you can afford`}
          </span>
        </ListRow>
        <ListRow title={TURN_ACTION_LABELS.acquireRailroad} onSelect={() => setView("railroad")}>
          <span className="sheet__label">{formatMoney(indiePricePerRoute(G.contracts))} for each segment</span>
        </ListRow>
        <ListRow
          title={TURN_ACTION_LABELS.redrawPrivateContract}
          onSelect={() => {
            if (onNewPrivateContract() !== false) onClose();
          }}
        >
          <span className="sheet__label">Replace your private contract</span>
        </ListRow>
        <ListRow
          title={TURN_ACTION_LABELS.goFirstNextRound}
          onSelect={G.goFirstNextRound === undefined ? () => {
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
        <TurnActionsList actions={G.turnActions ?? []} />
        {!G.turnActions?.some((action) => action.kind === "runTrains") && (
          <p className="sheet__note sheet__note--aside">Running trains does not show here if nothing was delivered.</p>
        )}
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
  /** Back to the Actions menu; omit when the sheet was opened on its own. */
  onBack?: () => void;
  onClose: () => void;
}

function BuyEngineView({
  playerID,
  player,
  moves,
  canAct,
  slot,
  onBack,
  onClose,
}: ViewProps & { playerID: string; canAct: boolean; slot?: EngineSlot }): React.ReactElement {
  const options = enginePurchaseOptions(player.engines, player.hubCity !== null);
  const key = (o: (typeof options)[number]) => `${o.engine}-${o.slot}`;
  // Start on the first one for the engine they tapped. Without one, the first they can afford, so
  // Buy is one tap away on their turn.
  const [chosenKey, setChosenKey] = React.useState<string | null>(() => {
    const first = options.find((o) => o.slot === slot) ?? options.find((o) => o.cost <= player.cash) ?? options[0];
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
          <button
            type="button"
            className="button sheet__primary"
            disabled={!canAct || chosen === null || chosen.cost > player.cash}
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
  onBack,
  onClose,
}: ViewProps & { G: GameState; playerID: string }): React.ReactElement {
  const [chosen, setChosen] = React.useState<UpgradeKey | null>(null);
  const [choice, setChoice] = React.useState("");
  const refusalId = React.useId();
  const exchangeNoteId = React.useId();

  if (chosen) {
    const key: UpgradeKey = chosen;
    const price = UPGRADE_PRICES[key];
    const options = choiceOptions(G, playerID, player, key);
    const refusal = upgradeRefusal(G, playerID, player, key, choice || undefined);
    // The Exchange's picker is itself the prompt to choose a commodity, and shows the cities still to reach,
    // so only another player taking the chosen one meanwhile needs saying.
    const showRefusal =
      refusal !== null &&
      (key !== "commodities-exchange" || G.players.some(([id, p]) => id !== playerID && p.exchangeCommodity === choice));
    const describedBy = showRefusal ? refusalId : key === "commodities-exchange" && refusal !== null ? exchangeNoteId : undefined;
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
          <ExchangeCommodityPicker G={G} playerID={playerID} player={player} value={choice} onChange={setChoice} />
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
        <div className="sheet__box">
          <BeforeAfter label="Cash" before={formatMoney(player.cash)} after={formatMoney(player.cash - price)} />
          {/* Here because the picker's selected row shows its map in place of its ties. There before a
              choice too, so choosing one doesn't move the sheet. */}
          {key === "commodities-exchange" && (
            <div className="sheet__row">
              <span className="sheet__label">Ties at game end</span>
              {choice ? <ContractTies base={MONOPOLY_TIES[choice]} bonus={0} /> : <span>–</span>}
            </div>
          )}
        </div>
        {short ? (
          <ShortOfCash>{short}</ShortOfCash>
        ) : (
          <>
            {/* Why Buy is disabled, as text: a disabled button can't take focus, so a tooltip would
                reach only a mouse. Before a choice it's what to do next ("Choose a city for the Hub"). */}
            {showRefusal && (
              <p className={choice ? "sheet__warning" : "sheet__note"} id={refusalId}>
                {refusal}.
              </p>
            )}
            <button
              type="button"
              className="button sheet__primary"
              disabled={refusal !== null}
              aria-describedby={describedBy}
              onClick={() => {
                if (moves.buyUpgrade(key, choice || undefined)) onClose();
              }}
            >
              Buy{" "}
              {(key === "commodities-exchange" && commodities.get(choice)?.exchangeName) || UPGRADE_NAMES[key]} for{" "}
              {formatMoney(price)}
            </button>
          </>
        )}
        {/* Last, so Buy is more often in view without scrolling. */}
        {key === "commodities-exchange" && (
          <p className="sheet__note" id={exchangeNoteId}>
            Available once your network includes every city that supplies the commodity. Awards an extra railroad
            tie for that commodity's contracts. The commodity will appear more often in private contract offers.
          </p>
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
                    ? player.exchangeCommodity ? formatCommodity(player.exchangeCommodity) : "Owned"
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

/** What an upgrade asks for in a select: the Hub's or Railyard's city, or the Regional Office's region. */
function choiceOptions(G: GameState, playerID: string, player: PlayerProps, upgrade: UpgradeKey): ChoiceOptions | null {
  const others = G.players.filter(([id]) => id !== playerID).map(([, p]) => p);
  if (upgrade === "hub" || upgrade === "railyard") {
    const taken = new Set<string | null | undefined>(others.map((p) => (upgrade === "hub" ? p.hubCity : p.railyardCity)));
    const mine = player.activeCities.filter((c) => !taken.has(c)).sort();
    const rest = [...cities.keys()].filter((c) => !taken.has(c) && !mine.includes(c)).sort();
    const item = (c: string) => ({ value: c, label: cities.get(c)?.label ?? c });
    return {
      label: `City for your ${UPGRADE_NAMES[upgrade]}`,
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
 * The Exchange's commodity: each one that can be monopolized, with its icon, grouped by how many
 * cities supply it, with a bullet for each of those cities, filled for the ones in the player's
 * network (no bullets in a game that doesn't record track), and its end-of-game ties at the right,
 * most first in each group. One that another player already has is disabled, with its owner in place
 * of the bullets, and no ties or map, which leaves their width for the owner's name. The selected one, and the one under the mouse, shows the map icon in
 * place of its ties; the map leaves the selection as it was.
 */
function ExchangeCommodityPicker({
  G,
  playerID,
  player,
  value,
  onChange,
}: {
  G: GameState;
  playerID: string;
  player: PlayerProps;
  value: string;
  onChange: (commodity: string) => void;
}): React.ReactElement {
  const id = React.useId();
  const { track } = player;
  const mine = playerTrack(playerID, player);
  const owners = new Map(G.players.filter(([id]) => id !== playerID).map(([, p]) => [p.exchangeCommodity, p.name]));
  const groups: { count: number; items: string[] }[] = [];
  for (const c of monopolizableCommodities()) {
    const count = commodities.get(c)?.cities.length ?? 0;
    const group = groups.find((g) => g.count === count);
    if (group) group.items.push(c);
    else groups.push({ count, items: [c] });
  }
  groups.sort((a, b) => a.count - b.count);
  // Stable, so those with the same ties stay in alphabetical order.
  for (const { items } of groups) items.sort((a, b) => MONOPOLY_TIES[b] - MONOPOLY_TIES[a]);
  return (
    <div className="sheet__field" role="radiogroup" aria-label="Commodity">
      {groups.map((group) => (
        <div
          key={group.count}
          className="exchangePicker__group"
          role="group"
          aria-labelledby={`${id}-${group.count}`}
        >
          <h3 className="infoSection__heading" id={`${id}-${group.count}`}>
            In {group.count} cities
          </h3>
          <div className="exchangePicker__items">
            {group.items.map((c) => {
              const owner = owners.get(c);
              const owned = owner !== undefined;
              const ties = MONOPOLY_TIES[c];
              const reached = owned || !track ? null : suppliersReached(track, c).reached;
              const reachedText = reached === null ? undefined : `${reached} of ${group.count} cities in your network`;
              const aboutId = `${id}-${c.replace(/ /g, "-")}-about`;
              return (
                <div
                  key={c}
                  className={`exchangePicker__item${owned ? " exchangePicker__item--owned" : value === c ? " exchangePicker__item--selected" : ""}`}
                >
                  {/* A native radio, hidden: one choice across every group, arrow keys move it. */}
                  <label className="exchangePicker__choose">
                    <input
                      type="radio"
                      className="visuallyHidden"
                      name={`${id}-commodity`}
                      checked={value === c}
                      disabled={owned}
                      aria-describedby={owned ? undefined : aboutId}
                      onChange={() => onChange(c)}
                    />
                    <CommodityIcon commodity={c} />
                    <span className="exchangePicker__name">
                      {/* The space keeps the name and owner apart for screen readers. */}
                      {formatCommodity(c)}{" "}
                      {owned && (
                        <span className="exchangePicker__owner" title={owner}>
                          Owner: {owner}
                        </span>
                      )}
                      {reached !== null && (
                        <span className="exchangePicker__bullets" title={reachedText} aria-hidden="true">
                          {Array.from({ length: group.count }, (_, index) => (
                            <span key={index} className={`actionBullet${index < reached ? " actionBullet--taken" : ""}`} />
                          ))}
                        </span>
                      )}
                    </span>
                    {/* Hidden here so the radio's name is just the commodity; its description has them. */}
                    {!owned && (
                      <span className="exchangePicker__ties" aria-hidden="true">
                        <ContractTies base={ties} bonus={0} />
                      </span>
                    )}
                  </label>
                  {!owned && (
                    <span className="visuallyHidden" id={aboutId}>
                      {`${ties} ${ties === 1 ? "tie" : "ties"} at game end`}
                      {reachedText && `, ${reachedText}`}
                    </span>
                  )}
                  {!owned && <CommodityMapButton commodity={c} mine={mine} className="exchangePicker__map" />}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

/** Build track in a game that doesn't record track: the player types what it cost. */
function PayForTrackView({ player, moves, onBack, onClose }: ViewProps): React.ReactElement {
  const [thousands, setThousands] = React.useState("");
  const [amountError, setAmountError] = React.useState(false);
  const fieldId = React.useId();
  const amount = Number(thousands) * 1000;
  // Reads the live cash, which Loans can change while the sheet is open.
  const overCash = amount > player.cash;

  const pay = () => {
    if (overCash) return;
    if (!/^[0-9]+$/.test(thousands) || amount <= 0) {
      setAmountError(true);
      return;
    }
    if (moves.payForTrack(amount)) onClose();
  };

  return (
    <Sheet title="Build track" onClose={onClose} onBack={onBack}>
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
      <button type="button" className="button sheet__primary" disabled={overCash} onClick={pay}>
        Pay {thousands ? formatMoney(amount) : ""}
      </button>
    </Sheet>
  );
}
