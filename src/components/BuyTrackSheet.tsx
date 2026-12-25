import React from "react";
import type { GameState, PlayerProps } from "../stores/gameStore";
import type { Moves } from "../stores/moves";
import type { TrackPlan } from "../hooks/useTrackPlan";
import type { Contract } from "../Contract";
import { cities, routes } from "../data";
import {
  buildOrder,
  destinations,
  networkCities,
  priceSegment,
  routesTo,
  trackPurchase,
  type BuildState,
  type Destination,
  type RouteOption,
} from "../rules/network";
import { formatCommodity } from "../rules/playerBoard";
import { HUB_DISCOUNT } from "../rules/rulesData";
import { formatMoney } from "../utils/money";
import { BeforeAfter, ListRow, Price, RadioOption, Sheet, ShortOfCash } from "./Sheet";
import { TrackMap } from "./TrackMap";

/** Routes listed before "Show all": with an Employment Office a city can have a dozen. */
const ROUTES_SHOWN = 5;

export const segmentCount = (count: number): string => `${count} ${count === 1 ? "segment" : "segments"}`;
const routeCount = (count: number): string => `${count} ${count === 1 ? "route" : "routes"}`;
const cityName = (city: string): string => cities.get(city)?.label ?? city;
const keysOf = (route: RouteOption): string[] => route.segments.map((s) => s.key);

export interface BuyTrackSheetProps {
  G: GameState;
  playerID: string;
  player: PlayerProps;
  /** What the player can build (buildStateFor); only games that record track have it. */
  state: BuildState;
  moves: Moves;
  plan: TrackPlan;
  onBack?: () => void;
  onClose: () => void;
}

type Step = { name: "destination" } | { name: "route"; city: string } | { name: "plan" };

/**
 * Buy track, destination first (docs/TRACK_BUYING_PLAN.md): choose a city, choose a route to it,
 * then review the plan and buy it. The plan outlives the sheet; it opens on the plan if there is
 * one.
 */
export function BuyTrackSheet({
  G,
  playerID,
  player,
  state,
  moves,
  plan,
  onBack,
  onClose,
}: BuyTrackSheetProps): React.ReactElement {
  const planned = plan.segments;
  const [step, setStep] = React.useState<Step>({ name: planned.length > 0 ? "plan" : "destination" });
  const [zoomedOut, setZoomedOut] = React.useState(false);
  const contracts = G.contracts.filter((c) => c.playerID === playerID && !c.fulfilled);
  const plannedCost = planned.reduce((sum, key) => sum + priceSegment(state, key).cost, 0);

  const addRoute = (route: RouteOption) => {
    plan.setSegments([...planned, ...keysOf(route)]);
    setStep({ name: "plan" });
  };
  const map = (extra: readonly string[]) => (
    <TrackMap
      G={G}
      playerID={playerID}
      planned={[...planned, ...extra]}
      focus={extra.length > 0 ? extra : planned}
      contracts={contracts}
      zoomedOut={zoomedOut}
      onToggleZoom={() => setZoomedOut((out: boolean) => !out)}
    />
  );
  const shared = { state, planned, cash: player.cash - plannedCost, onClose };

  // Each step has its own key, so it opens as a new sheet and takes focus.
  if (step.name === "route") {
    return (
      <RouteStep
        key={`route-${step.city}`}
        {...shared}
        city={step.city}
        map={map}
        onAdd={addRoute}
        onBack={() => setStep({ name: "destination" })}
      />
    );
  }
  if (step.name === "plan" && planned.length > 0) {
    return (
      <PlanStep
        key="plan"
        G={G}
        playerID={playerID}
        player={player}
        state={state}
        moves={moves}
        plan={plan}
        map={map([])}
        onAddDestination={() => setStep({ name: "destination" })}
        onBack={onBack}
        onClose={onClose}
      />
    );
  }
  return (
    <DestinationStep
      key="destination"
      {...shared}
      contracts={contracts}
      onChoose={(city) => {
        const options = routesTo(state, city, planned);
        // One way there: nothing to choose.
        if (options.length === 1) addRoute(options[0]);
        else setStep({ name: "route", city });
      }}
      onBack={planned.length > 0 ? () => setStep({ name: "plan" }) : onBack}
    />
  );
}

interface StepProps {
  state: BuildState;
  planned: readonly string[];
  /** Cash left once the plan so far is paid for. */
  cash: number;
  onBack?: () => void;
  onClose: () => void;
}

function DestinationStep({
  state,
  planned,
  cash,
  contracts,
  onChoose,
  onBack,
  onClose,
}: StepProps & { contracts: Contract[]; onChoose: (city: string) => void }): React.ReactElement {
  const all: Destination[] = React.useMemo(() => destinations(state, planned), [state, planned]);
  const headingId = React.useId();
  const commoditiesTo = (city: string) => contracts.filter((c) => c.destinationKey === city).map((c) => formatCommodity(c.commodity));
  const fresh = all.filter((d) => !d.inNetwork);
  const underContract = fresh.filter((d) => commoditiesTo(d.city).length > 0);
  const rest = fresh.filter((d) => !underContract.includes(d));
  const left = state.limit - planned.length;

  const groups: { title: string; items: Destination[] }[] = [
    { title: "Your contracts", items: underContract },
    ...Array.from({ length: left }, (_, i) => ({
      title: `${segmentCount(i + 1)} away`,
      items: rest.filter((d) => d.distance === i + 1),
    })),
    { title: "Already in your network", items: all.filter((d) => d.inNetwork) },
  ].filter((group) => group.items.length > 0);

  return (
    <Sheet title={planned.length > 0 ? "Add another destination" : "Where to?"} onBack={onBack} onClose={onClose}>
      {planned.length > 0 && <p className="sheet__note">{segmentCount(left)} left in this purchase.</p>}
      {groups.length === 0 && <p className="sheet__note">There’s nowhere you can build to.</p>}
      {groups.map(({ title, items }, i) => (
        <section key={title} aria-labelledby={`${headingId}-${i}`}>
          <h3 className="infoSection__heading" id={`${headingId}-${i}`}>
            {title}
          </h3>
          <div className="sheet__list">
            {items.map((d) => (
              <ListRow
                key={d.city}
                title={cityName(d.city)}
                aside={
                  <span className="buyTrack__price">
                    {d.routeCount > 1 && "from "}
                    <Price price={d.lowestCost} cash={cash} />
                  </span>
                }
                onSelect={() => onChoose(d.city)}
              >
                <span className="sheet__label">
                  {underContract.includes(d) && `Deliver ${commoditiesTo(d.city).join(", ")} · ${segmentCount(d.distance)} away · `}
                  {routeCount(d.routeCount)}
                </span>
              </ListRow>
            ))}
          </div>
        </section>
      ))}
    </Sheet>
  );
}

function RouteStep({
  state,
  planned,
  cash,
  city,
  map,
  onAdd,
  onBack,
  onClose,
}: StepProps & {
  city: string;
  map: (route: readonly string[]) => React.ReactElement;
  onAdd: (route: RouteOption) => void;
}): React.ReactElement {
  const options: RouteOption[] = React.useMemo(() => routesTo(state, city, planned), [state, city, planned]);
  const [chosenKey, setChosenKey] = React.useState<string | null>(null);
  const [showAll, setShowAll] = React.useState(false);
  const idOf = (route: RouteOption) => keysOf(route).join("|");
  // By its Segments, not its place in the list, which can change while others play.
  const chosen = options.find((o) => idOf(o) === chosenKey) ?? options[0];
  const shown = showAll ? options : options.filter((o, i) => i < ROUTES_SHOWN || o === chosen);
  const isShortcut = networkCities([...state.track, ...planned]).has(city);

  return (
    <Sheet title={`${isShortcut ? "New routes" : "Routes"} to ${cityName(city)}`} onBack={onBack} onClose={onClose}>
      {!chosen ? (
        <p className="sheet__note">There’s no longer a route you can build to {cityName(city)}.</p>
      ) : (
        <>
          {map(keysOf(chosen))}
          <div className="sheet__options" role="radiogroup" aria-label={`Route to ${cityName(city)}`}>
            {shown.map((o) => (
              <RadioOption key={idOf(o)} name="buyTrackRoute" checked={o === chosen} onSelect={() => setChosenKey(idOf(o))}>
                <span className="sheet__row">
                  <span>
                    From {cityName(o.from)}
                    {o.via.length > 0 && `, via ${o.via.map(cityName).join(" and ")}`}
                  </span>
                  <span className="buyTrack__price">
                    <Price price={o.cost} cash={cash} />
                  </span>
                </span>
                <span className="sheet__label">
                  {o.segments.length === 1 ? "1 segment" : o.segments.map((s) => formatMoney(s.cost)).join(" + ")}
                </span>
              </RadioOption>
            ))}
          </div>
          {shown.length < options.length && (
            <button type="button" className="plainButton buyTrack__link" onClick={() => setShowAll(true)}>
              Show all {options.length} routes
            </button>
          )}
          <button type="button" className="button sheet__primary" onClick={() => onAdd(chosen)}>
            Add to plan
          </button>
        </>
      )}
    </Sheet>
  );
}

function PlanStep({
  G,
  playerID,
  player,
  state,
  moves,
  plan,
  map,
  onAddDestination,
  onBack,
  onClose,
}: Omit<BuyTrackSheetProps, "onBack"> & {
  map: React.ReactElement;
  onAddDestination: () => void;
  onBack?: () => void;
}): React.ReactElement {
  const boxRef = React.useRef<HTMLDivElement>(null);
  const planned = plan.segments;
  const { ordered, stranded } = buildOrder(state, planned);
  const purchase = trackPurchase(state, planned);
  const lines = [...ordered, ...stranded].map((key) => priceSegment(state, key));
  const total = lines.reduce((sum, line) => sum + line.cost, 0);
  const short = total > player.cash;

  // Name each Segment outward from the network, the way it's built.
  const reached = networkCities(state.track);
  const named = lines.map((line) => {
    const [a, b] = routes.get(line.key)?.cities ?? [line.key, ""];
    const [from, to] = reached.has(a) || !reached.has(b) ? [a, b] : [b, a];
    reached.add(a).add(b);
    const neighbors = G.players.filter(([id, p]) => id !== playerID && p.track?.includes(line.key)).map(([, p]) => p.name);
    const notes = [
      routes.get(line.key)?.mountainous && "Mountain",
      line.parallel && `Parallel to ${neighbors.join(" and ")}`,
      line.hub && `Hub, ${formatMoney(HUB_DISCOUNT)} off`,
    ].filter(Boolean);
    return { ...line, name: `${cityName(from)} to ${cityName(to)}`, notes: notes.join(" · ") };
  });

  /** Takes a Segment out, along with any that only connected through it. */
  const remove = (key: string) => {
    boxRef.current?.focus(); // The button pressed is about to go
    const rest = planned.filter((k) => k !== key);
    const cutOff = buildOrder(state, rest).stranded.filter((k) => !stranded.includes(k));
    plan.setSegments(rest.filter((k) => !cutOff.includes(k)));
  };

  return (
    <Sheet title="Buy track" onBack={onBack} onClose={onClose}>
      {map}
      <div className="sheet__box" ref={boxRef} tabIndex={-1} role="group" aria-label="Your plan">
        {named.map((line) => (
          <div key={line.key} className="buyTrack__line">
            <span className="buyTrack__segment">
              {line.name}
              {line.notes && <span className="sheet__label">{line.notes}</span>}
            </span>
            <span>{formatMoney(line.cost)}</span>
            <button
              type="button"
              className="plainButton sheet__iconButton buyTrack__remove"
              aria-label={`Remove ${line.name}`}
              onClick={() => remove(line.key)}
            >
              <svg className="sheet__icon" viewBox="0 0 16 16" aria-hidden="true">
                <path d="M3 3l10 10M13 3 3 13" />
              </svg>
            </button>
          </div>
        ))}
        <div className="sheet__row receipt__total">
          <span>Total</span>
          <span>{formatMoney(total)}</span>
        </div>
        <BeforeAfter
          label="Cash"
          before={formatMoney(player.cash)}
          after={formatMoney(short ? player.cash : player.cash - total)}
        />
      </div>
      {purchase.ok && planned.length < state.limit && (
        <button type="button" className="button sheet__primary" onClick={onAddDestination}>
          Add another destination
        </button>
      )}
      {!purchase.ok ? (
        <p className="sheet__warning">{purchase.reason}.</p>
      ) : (
        short && <ShortOfCash>{formatMoney(total - player.cash)} short. Your plan will wait while you get a loan.</ShortOfCash>
      )}
      <button
        type="button"
        className="button sheet__primary"
        disabled={!purchase.ok || short}
        onClick={() => {
          if (!moves.buyTrack([...planned])) return;
          plan.setSegments([]);
          onClose();
        }}
      >
        Buy {segmentCount(planned.length)} for {formatMoney(total)}
      </button>
      <button type="button" className="plainButton buyTrack__link" onClick={() => plan.setSegments([])}>
        Discard plan
      </button>
    </Sheet>
  );
}
