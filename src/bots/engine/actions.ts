/**
 * Bot actions (docs/BOT_PLAN.md, Actions mapped to effects). listActions returns the legal
 * actions now; applyAction checks one and returns the predicted next world plus its effects:
 * the app moves, board ops, and narration the runner carries out, in order.
 *
 * Bankrupting deliveries are refused.
 */
import { routes } from '../../data';
import { STARTING_CITY_PAIRS } from '../../data/startingRoutes';
import type { Contract, PrivateContractSpec } from '../../Contract';
import { claimAcquiredRoute, type BoardOp, type EngineSlot } from '../../board/boardOps';
import type { EngineTypeId } from '../../board/playerBoardData';
import type { RegionCode } from '../../stores/gameStore';
import {
  buildLimit,
  enginePurchases,
  indiePurchases,
  ownsEngineAtLeast,
  trackCost,
  unplacedEngineSlots,
  upgradePurchases,
  type UpgradePurchase,
} from './costs';
import { borrowOptions, debtServiceForDelivery, deliveryPayment, repayOptions } from './finance';
import {
  canClaimMarket,
  checkPath,
  engineReach,
  roundhouseOptions,
  runOptions,
  runnableSlots,
  suppliedAt,
  suppliesCommodity,
  type EngineRun,
  type RunTrains,
} from './movement';
import { canBuildRoute, networkCities, routeCities } from './network';
import {
  commodityName,
  engineName,
  line,
  list,
  money,
  regionName,
  routeLabel,
  slotLabel,
  TURN_ACTION_MARK,
  upgradeLabel,
} from './narration';
import { MARKET_CONTRACT_MIN_ENGINE, UPGRADE_PRICES, startingCash, type UpgradeKey } from './rulesData';
import {
  actionsLeft,
  cargo,
  deliverableContracts,
  emptyTurnState,
  engineCities,
  engineLevel,
  engineTypes,
  hasUpgrade,
  openMarketContracts,
  openPrivateContracts,
  playerProps,
  type ActionKind,
  type BotWorld,
} from './world';

// --- Types -------------------------------------------------------------------

export type Action =
  | { type: 'chooseStartingCities'; pair: [string, string] }
  /** Free: put an engine that isn't on the board yet (the starting John Bull) on a network city. */
  | { type: 'placeEngine'; slot: EngineSlot; city: string }
  | ({ type: 'runTrains' } & RunTrains)
  | { type: 'buildTrack'; routes: string[] }
  /** `city` places a new token; a trade-in keeps the old engine's city and cargo. */
  | { type: 'buyEngine'; engine: EngineTypeId; slot: EngineSlot; city?: string }
  /**
   * Free, any time in the turn: an empty engine picks up a commodity its city supplies, whether
   * it's stopped there or was just bought and placed. `claim` claims a market contract for it.
   * (Pickups along a run are events of the run instead.)
   */
  | { type: 'pickUp'; slot: EngineSlot; commodity: string; claim?: string }
  | { type: 'acquireRailroad'; name: string }
  | { type: 'borrow'; amount: number }
  | { type: 'repay'; amount: number }
  | { type: 'buyUpgrade'; upgrade: UpgradeKey; city?: string; region?: RegionCode; commodity?: string }
  | { type: 'redrawPrivateContract'; contractId: string }
  | { type: 'goFirstNextRound' }
  /** Free: pick one of the offers after a private contract was fulfilled or discarded. */
  | { type: 'choosePrivateContract'; offer: PrivateContractSpec }
  | { type: 'endTurn' };

/** App moves, with the arguments the runner passes (GamePort). */
export type GameMove =
  | { name: 'generateStartingContract'; args: [[string, string], string] }
  | { name: 'toggleContractFulfilled'; args: [string] | [string, EngineSlot] }
  | { name: 'claimMarketContract'; args: [string] }
  | { name: 'fillMarketTableau'; args: [] }
  | { name: 'addContract'; args: [string, string, 'private'] }
  | { name: 'deleteContract'; args: [string] }
  | { name: 'acquireIndependentRailroad'; args: [string] }
  | { name: 'claimHubCity'; args: [string] }
  | { name: 'claimRegionalOffice'; args: [string] }
  | { name: 'endTurn'; args: [] }
  | { name: 'borrow'; args: [number] }
  | { name: 'repay'; args: [number] }
  | { name: 'buyTrack'; args: [string[]] }
  /** Instead of buyTrack, in games started before the app recorded track. */
  | { name: 'payForTrack'; args: [number] }
  | { name: 'buyEngine'; args: [EngineSlot, EngineTypeId] }
  | { name: 'buyUpgrade'; args: [UpgradeKey] | [UpgradeKey, string] }
  | { name: 'setCargo'; args: [EngineSlot, string | null] }
  | { name: 'goFirstNextRound'; args: [] };

export type Effect =
  | { kind: 'move'; move: GameMove }
  | { kind: 'boardOp'; op: BoardOp }
  /** The runner fetches private contract offers (generatePrivateContractOffers) and sets them with setOffers. */
  | { kind: 'requestOffers' }
  | { kind: 'narrate'; line: string };

export type ApplyResult = { ok: true; world: BotWorld; effects: Effect[] } | { ok: false; error: string };

/** Which counted action kind an action is, or null for free ones. */
export function actionKind(action: Action): ActionKind | null {
  switch (action.type) {
    case 'runTrains':
    case 'buildTrack':
    case 'buyEngine':
    case 'acquireRailroad':
    case 'borrow':
    case 'repay':
    case 'buyUpgrade':
    case 'redrawPrivateContract':
    case 'goFirstNextRound':
      return action.type;
    default:
      return null;
  }
}

// --- Helpers -------------------------------------------------------------------

const fail = (error: string): ApplyResult => ({ ok: false, error });

function contractLabel(c: Pick<Contract, 'commodity' | 'destinationKey'>): string {
  return `${commodityName(c.commodity)} to ${c.destinationKey}`;
}

function setPlayer(world: BotWorld, change: (p: NonNullable<ReturnType<typeof playerProps>>) => void): void {
  const props = playerProps(world);
  if (props) change(props);
}

function addActiveCity(world: BotWorld, city: string): void {
  setPlayer(world, (p) => {
    if (!p.activeCities.includes(city)) p.activeCities.push(city);
  });
}

function setEngineCity(world: BotWorld, slot: EngineSlot, city: string | null): void {
  const pair: [string | null, string | null] = [...engineCities(world)];
  pair[slot] = city;
  world.board.engines[world.playerID] = pair;
}

function setCargoIn(world: BotWorld, slot: EngineSlot, commodity: string | null): void {
  const pair: [string | null, string | null] = [...cargo(world)];
  pair[slot] = commodity;
  world.board.cargo[world.playerID] = pair;
}

/** Add Segments to the bot's recorded track, in games that record it. */
function recordTrack(world: BotWorld, routeKeys: string[]): void {
  setPlayer(world, (p) => {
    if (p.track) p.track = [...new Set([...p.track, ...routeKeys])];
  });
}

/** Who acquired each railroad the board still has but the game doesn't, by recorded track; null if unknown. */
function acquirersOfGone(world: BotWorld): Record<string, string | null> {
  const gone = Object.entries(world.board.seenIndependentRailroads).filter(([name]) => !(name in world.independentRailroads));
  const ownerOf = (keys: string[]) =>
    world.players.find(([, p]) => keys.every((key) => p.acquiredTrack?.includes(key)))?.[0] ?? null;
  return Object.fromEntries(gone.map(([name, keys]) => [name, ownerOf(keys)]));
}

function claimRouteIn(world: BotWorld, routeKey: string): void {
  const owners = world.board.track[routeKey] ?? [];
  if (!owners.includes(world.playerID)) world.board.track[routeKey] = [...owners, world.playerID];
}

let placeholderCount = 0;
function placeholderContract(spec: PrivateContractSpec, playerID: string): Contract {
  placeholderCount += 1;
  return {
    id: `pending-${placeholderCount}`,
    destinationKey: spec.destinationKey,
    commodity: spec.commodity,
    type: 'private',
    fulfilled: false,
    playerID,
    creationTime: 0,
    turnsHeld: 0,
  };
}

/** Give the world the private contract offers the runner fetched. */
export function setOffers(world: BotWorld, offers: PrivateContractSpec[]): BotWorld {
  const next = structuredClone(world);
  next.turnState.offers = structuredClone(offers);
  return next;
}

/** The bot has no private contract (e.g. after a reload mid-choice) and needs offers. */
export function needsPrivateContract(world: BotWorld): boolean {
  return world.phase === 'play' && openPrivateContracts(world).length === 0;
}

// --- listActions ----------------------------------------------------------------

/** Starting pairs no other player has taken a city of. */
export function availableStartingPairs(world: BotWorld): [string, string][] {
  const taken = new Set(world.players.filter(([id]) => id !== world.playerID).flatMap(([, p]) => p.activeCities));
  return STARTING_CITY_PAIRS.filter(([a, b]) => !taken.has(a) && !taken.has(b)).map(([a, b]) => [a, b]);
}

function buildCombos(world: BotWorld): string[][] {
  const limit = buildLimit(world);
  const combos: string[][] = [];
  const seen = new Set<string>();
  const extend = (chosen: string[], connected: Set<string>) => {
    if (chosen.length > 0) {
      const key = [...chosen].sort().join('|');
      if (seen.has(key)) return;
      seen.add(key);
      combos.push(chosen);
    }
    if (chosen.length >= limit || combos.length >= 600) return;
    const candidates = new Set<string>();
    for (const city of connected) {
      for (const key of routes.keys()) if (routeCities(key).includes(city)) candidates.add(key);
    }
    for (const key of [...candidates].sort()) {
      if (chosen.includes(key) || !canBuildRoute(world, key, connected)) continue;
      extend([...chosen, key], new Set([...connected, ...routeCities(key)]));
    }
  };
  extend([], networkCities(world));
  return combos;
}

/** Every legal action now. Free actions come first when they're required. */
export function listActions(world: BotWorld): Action[] {
  if (world.currentPlayer !== world.playerID) return [];

  if (world.phase === 'setup') {
    const props = playerProps(world);
    if (props && props.activeCities.length === 0) {
      return availableStartingPairs(world).map((pair) => ({ type: 'chooseStartingCities', pair }));
    }
    return [];
  }
  if (world.phase !== 'play') return [];

  const ts = world.turnState;
  if (ts.offers) return ts.offers.map((offer) => ({ type: 'choosePrivateContract', offer }));
  if (ts.awaitingOffers) return [];

  const unplaced = unplacedEngineSlots(world);
  if (unplaced.length > 0) {
    const cityChoices = [...networkCities(world)].sort();
    return cityChoices.map((city) => ({ type: 'placeEngine', slot: unplaced[0], city }));
  }

  const actions: Action[] = pickUpOptions(world);
  const used = new Set(ts.actions);
  const cash = world.bot.cash;
  if (actionsLeft(world) > 0) {
    // Run trains: once a turn, moving one or both engines (or a Roundhouse relay); runnableSlots is
    // empty once it's taken. Generated runs are checked in full, so e.g. a delivery that would
    // bankrupt the bot is left out.
    const legal = (a: Action) => applyAction(world, a).ok;
    const slots = runnableSlots(world);
    const singles = slots.flatMap((slot) => runOptions(world, slot)).filter((run) => legal({ type: 'runTrains', runs: [run] }));
    for (const run of singles) actions.push({ type: 'runTrains', runs: [run] });
    if (slots.length === 2) {
      const eventful = (slot: EngineSlot) => singles.filter((r) => r.slot === slot && r.events.length > 0);
      for (const a of eventful(slots[0])) {
        for (const b of eventful(slots[1])) {
          const pair: Action = { type: 'runTrains', runs: [a, b] };
          if (legal(pair)) actions.push(pair);
        }
      }
    }
    for (const option of roundhouseOptions(world)) {
      const action: Action = { type: 'runTrains', ...option };
      if (legal(action)) actions.push(action);
    }

    if (!used.has('buildTrack')) {
      for (const combo of buildCombos(world)) {
        if (combo.reduce((sum, key) => sum + trackCost(world, key), 0) <= cash) actions.push({ type: 'buildTrack', routes: combo });
      }
    }
    if (!used.has('buyEngine')) {
      const network = [...networkCities(world)].sort();
      for (const p of enginePurchases(world)) {
        if (p.cost > cash) continue;
        if (p.tradeIn) actions.push({ type: 'buyEngine', engine: p.engine, slot: p.slot });
        else for (const city of network) actions.push({ type: 'buyEngine', engine: p.engine, slot: p.slot, city });
      }
    }
    if (!used.has('acquireRailroad')) {
      for (const p of indiePurchases(world)) if (p.cost <= cash) actions.push({ type: 'acquireRailroad', name: p.name });
    }
    if (!used.has('borrow')) for (const amount of borrowOptions()) actions.push({ type: 'borrow', amount });
    if (!used.has('repay')) for (const amount of repayOptions(world.bot)) actions.push({ type: 'repay', amount });
    if (!used.has('buyUpgrade')) {
      for (const p of upgradePurchases(world)) {
        if (p.cost <= cash) actions.push({ type: 'buyUpgrade', ...upgradeFields(p) });
      }
    }
    if (!used.has('redrawPrivateContract')) {
      for (const c of openPrivateContracts(world)) actions.push({ type: 'redrawPrivateContract', contractId: c.id });
    }
    if (world.goFirstNextRound === null) actions.push({ type: 'goFirstNextRound' });
  }
  actions.push({ type: 'endTurn' });
  return actions;
}

/** Free pickups: each empty engine on the board, each commodity its city supplies, plus market claims. */
export function pickUpOptions(world: BotWorld): Action[] {
  const actions: Action[] = [];
  const places = engineCities(world);
  const types = engineTypes(world);
  const loads = cargo(world);
  const markets = canClaimMarket(world) ? openMarketContracts(world) : [];
  for (const slot of [0, 1] as EngineSlot[]) {
    const city = places[slot];
    if (!types[slot] || city === null || loads[slot] !== null) continue;
    for (const commodity of [...suppliedAt(world, city)].sort()) {
      actions.push({ type: 'pickUp', slot, commodity });
      for (const m of markets) if (m.commodity === commodity) actions.push({ type: 'pickUp', slot, commodity, claim: m.id });
    }
  }
  return actions;
}

function upgradeFields(p: UpgradePurchase): Omit<Extract<Action, { type: 'buyUpgrade' }>, 'type'> {
  const fields: Omit<Extract<Action, { type: 'buyUpgrade' }>, 'type'> = { upgrade: p.upgrade };
  if (p.city) fields.city = p.city;
  if (p.region) fields.region = p.region;
  if (p.commodity) fields.commodity = p.commodity;
  return fields;
}

// --- applyAction -----------------------------------------------------------------

/**
 * Check an action and return the predicted world and its effects. Doesn't change `world`.
 * The first narration line of a counted action starts with TURN_ACTION_MARK.
 */
export function applyAction(world: BotWorld, action: Action): ApplyResult {
  const result = checkAndApply(world, action);
  if (result.ok && actionKind(action)) {
    const first = result.effects.find((e): e is Extract<Effect, { kind: 'narrate' }> => e.kind === 'narrate');
    if (first) first.line = TURN_ACTION_MARK + first.line;
  }
  return result;
}

function checkAndApply(world: BotWorld, action: Action): ApplyResult {
  if (world.currentPlayer !== world.playerID) return fail('not this bot’s turn');
  const next = structuredClone(world);
  const effects: Effect[] = [];
  const narrate = (text: string) => effects.push({ kind: 'narrate', line: line(text) });
  const move = (m: GameMove) => effects.push({ kind: 'move', move: m });
  const boardOp = (op: BoardOp) => effects.push({ kind: 'boardOp', op });
  const ts = next.turnState;

  if (action.type === 'chooseStartingCities') {
    if (world.phase !== 'setup') return fail('starting cities are chosen in setup');
    if ((playerProps(world)?.activeCities.length ?? 0) > 0) return fail('starting cities already chosen');
    const pair = availableStartingPairs(world).find(([a, b]) => a === action.pair[0] && b === action.pair[1]);
    if (!pair) return fail('that starting pair is taken');
    const cash = startingCash(pair, world.players.length);
    setPlayer(next, (p) => {
      p.activeCities = [...pair];
      p.cash = cash;
    });
    next.bot.cash = cash;
    move({ name: 'generateStartingContract', args: [[pair[0], pair[1]], world.playerID] });
    narrate(`chose starting cities ${pair[0]} & ${pair[1]} with ${money(cash)} starting cash`);
    // The move ends the turn itself.
    next.turnState = emptyTurnState();
    next.currentPlayer = '';
    return { ok: true, world: next, effects };
  }

  if (world.phase !== 'play') return fail(`no bot actions in phase ${world.phase}`);

  if (action.type === 'choosePrivateContract') {
    const offers = world.turnState.offers ?? [];
    const chosenIndex = offers.findIndex(
      (o) => o.commodity === action.offer.commodity && o.destinationKey === action.offer.destinationKey
    );
    if (chosenIndex < 0) return fail('not one of the offers');
    const offer = offers[chosenIndex];
    const discarded = offers.filter((_, i) => i !== chosenIndex).map(contractLabel);
    next.contracts.unshift(placeholderContract(offer, world.playerID));
    ts.offers = null;
    ts.awaitingOffers = false;
    move({ name: 'addContract', args: [offer.commodity, offer.destinationKey, 'private'] });
    narrate(
      `chose private contract` + (discarded.length > 0 ? `, discarding ${discarded.join(', ')}` : '')
    );
    return { ok: true, world: next, effects };
  }
  if (world.turnState.offers || world.turnState.awaitingOffers) return fail('choose a private contract first');

  if (action.type === 'endTurn') {
    move({ name: 'endTurn', args: [] });
    next.turnState = emptyTurnState();
    next.currentPlayer = '';
    return { ok: true, world: next, effects };
  }

  if (action.type === 'placeEngine') {
    if (!unplacedEngineSlots(world).includes(action.slot)) return fail('that engine is already on the board');
    if (!networkCities(world).has(action.city)) return fail(`${action.city} is not on the network`);
    setEngineCity(next, action.slot, action.city);
    boardOp({ type: 'moveEngine', playerID: world.playerID, slot: action.slot, city: action.city });
    narrate(`placed ${engineName(engineTypes(world)[action.slot]!)} in ${action.city}`);
    return { ok: true, world: next, effects };
  }

  if (action.type === 'pickUp') {
    const city = engineCities(world)[action.slot];
    if (!engineTypes(world)[action.slot] || city === null) return fail(`the ${slotLabel(action.slot)} engine isn't on the board`);
    if (cargo(world)[action.slot] !== null) return fail(`the ${slotLabel(action.slot)} engine is already carrying something`);
    if (!suppliesCommodity(world, city, action.commodity)) return fail(`${city} doesn't supply ${action.commodity}`);
    let claimed = '';
    if (action.claim) {
      const market = claimMarket(next, action.claim, action.commodity, effects);
      if (typeof market === 'string') return fail(market);
      claimed = `, claiming market contract: ${contractLabel(market)}`;
    }
    setCargoIn(next, action.slot, action.commodity);
    move({ name: 'setCargo', args: [action.slot, action.commodity] });
    narrate(`picked up ${commodityName(action.commodity)} in ${city} with ${slotLabel(action.slot)} engine${claimed}`);
    return { ok: true, world: next, effects };
  }

  // Counted actions
  const kind = actionKind(action)!;
  if (actionsLeft(world) <= 0) return fail('no actions left this turn');
  if (world.turnState.actions.includes(kind)) return fail(`already did ${kind} this turn`);
  ts.actions.push(kind);

  switch (action.type) {
    case 'runTrains': {
      const error = applyRuns(world, next, action, effects);
      return error ? fail(error) : { ok: true, world: next, effects };
    }

    case 'buildTrack': {
      if (action.routes.length === 0) return fail('no routes');
      if (action.routes.length > buildLimit(world)) return fail('too many routes');
      if (new Set(action.routes).size !== action.routes.length) return fail('a route is listed twice');
      const connected = networkCities(world);
      let total = 0;
      for (const key of action.routes) {
        if (!canBuildRoute(next, key, connected)) return fail(`can't build ${key}`);
        total += trackCost(next, key);
        claimRouteIn(next, key);
        routeCities(key).forEach((c) => connected.add(c));
        boardOp({ type: 'claimRoute', routeKey: key, playerID: world.playerID });
      }
      if (total > world.bot.cash) return fail('not enough cash');
      next.bot.cash -= total;
      recordTrack(next, action.routes);
      move(
        playerProps(world)?.track
          ? { name: 'buyTrack', args: [[...action.routes]] }
          : { name: 'payForTrack', args: [total] }
      );
      narrate(`built ${list(action.routes.map(routeLabel))} for ${money(total)}`);
      return { ok: true, world: next, effects };
    }

    case 'buyEngine': {
      const purchase = enginePurchases(world).find((p) => p.engine === action.engine && p.slot === action.slot);
      if (!purchase) return fail('that engine purchase is not allowed');
      if (purchase.cost > world.bot.cash) return fail('not enough cash');
      next.bot.cash -= purchase.cost;
      const types: [EngineTypeId | null, EngineTypeId | null] = [...engineTypes(world)];
      types[action.slot] = action.engine;
      next.board.engineTypes[world.playerID] = types;
      move({ name: 'buyEngine', args: [action.slot, action.engine] });
      const label = `${engineName(action.engine)}`;
      if (purchase.tradeIn) {
        narrate(`bought ${label} for ${money(purchase.cost)}, trading in ${engineName(purchase.tradeIn)}`);
      } else {
        if (!action.city || !networkCities(world).has(action.city)) return fail('a new engine needs a city on the network');
        setEngineCity(next, action.slot, action.city);
        boardOp({ type: 'moveEngine', playerID: world.playerID, slot: action.slot, city: action.city });
        narrate(`bought ${label} for ${money(purchase.cost)} & placed in ${action.city}`);
      }
      // The first Mogul (or better) on the table opens the market; the buyEngine move fills the
      // tableau. The next action's world is rebuilt from G, so the new contracts aren't predicted here.
      const opensMarket =
        engineLevel(action.engine) >= engineLevel(MARKET_CONTRACT_MIN_ENGINE) &&
        !world.players.some(([id]) => ownsEngineAtLeast(world, MARKET_CONTRACT_MIN_ENGINE, id));
      if (opensMarket) narrate('opened market contracts');
      return { ok: true, world: next, effects };
    }

    case 'acquireRailroad': {
      const purchase = indiePurchases(world).find((p) => p.name === action.name);
      if (!purchase) return fail(`can't acquire ${action.name}`);
      if (purchase.cost > world.bot.cash) return fail('not enough cash');
      next.bot.cash -= purchase.cost;
      setPlayer(next, (p) => {
        p.railroadsAcquired = (p.railroadsAcquired ?? 0) + 1;
      });
      delete next.independentRailroads[action.name];
      for (const key of purchase.routes) {
        next.board = claimAcquiredRoute(next.board, key, world.playerID);
        routeCities(key).forEach((c) => addActiveCity(next, c));
      }
      setPlayer(next, (p) => {
        if (!p.track) return;
        const gained = purchase.routes.filter((key) => !p.track!.includes(key));
        p.track = [...p.track, ...gained];
        p.acquiredTrack = [...(p.acquiredTrack ?? []), ...gained];
      });
      move({ name: 'acquireIndependentRailroad', args: [action.name] });
      const routesByName = (railroads: BotWorld['independentRailroads']) =>
        Object.fromEntries(Object.entries(railroads).map(([n, r]) => [n, r.routes.map((x) => x.key)]));
      // The board turns its own copy of the railroad into track, so bring that up to date first:
      // the railroad may have grown since a board screen was last open, and other players may have
      // acquired railroads the board still has.
      boardOp({
        type: 'reconcileIndependentRailroads',
        railroads: routesByName(world.independentRailroads),
        acquirers: acquirersOfGone(world),
      });
      boardOp({
        type: 'reconcileIndependentRailroads',
        railroads: routesByName(next.independentRailroads),
        acquirers: { [action.name]: world.playerID },
      });
      narrate(`acquired ${action.name} for ${money(purchase.cost)}`);
      return { ok: true, world: next, effects };
    }

    case 'borrow': {
      if (!borrowOptions().includes(action.amount)) return fail('borrow in steps of $5,000, up to $25,000');
      next.bot.cash += action.amount;
      next.bot.debt += action.amount;
      if (world.bot.debt === 0 && !world.bot.westernDeliveryMade) next.bot.openingDebt = action.amount;
      move({ name: 'borrow', args: [action.amount] });
      narrate(`borrowed ${money(action.amount)}`);
      return { ok: true, world: next, effects };
    }

    case 'repay': {
      if (!repayOptions(world.bot).includes(action.amount)) return fail('that repayment is not allowed');
      next.bot.cash -= action.amount;
      next.bot.debt -= action.amount;
      next.bot.openingDebt = Math.max(0, next.bot.openingDebt - action.amount);
      move({ name: 'repay', args: [action.amount] });
      narrate(`repaid ${money(action.amount)} debt`);
      return { ok: true, world: next, effects };
    }

    case 'buyUpgrade': {
      const purchase = upgradePurchases(world).find(
        (p) =>
          p.upgrade === action.upgrade &&
          (p.city ?? null) === (action.city ?? null) &&
          (p.region ?? null) === (action.region ?? null) &&
          (p.commodity ?? null) === (action.commodity ?? null)
      );
      if (!purchase) return fail(`can't buy ${action.upgrade} that way`);
      const price = UPGRADE_PRICES[action.upgrade];
      if (price > world.bot.cash) return fail('not enough cash');
      next.bot.cash -= price;
      const label = upgradeLabel(action.upgrade);
      switch (action.upgrade) {
        case 'hub':
          setPlayer(next, (p) => {
            p.hubCity = action.city!;
          });
          addActiveCity(next, action.city!);
          move({ name: 'buyUpgrade', args: ['hub', action.city!] });
          narrate(`bought ${label} in ${action.city} for ${money(price)}`);
          break;
        case 'railyard':
          next.board.railyards[world.playerID] = action.city!;
          move({ name: 'buyUpgrade', args: ['railyard'] });
          boardOp({ type: 'moveRailyard', playerID: world.playerID, city: action.city! });
          narrate(`bought ${label} in ${action.city} for ${money(price)}`);
          break;
        case 'regional-office':
          setPlayer(next, (p) => {
            p.regionalOffice = action.region!;
          });
          move({ name: 'buyUpgrade', args: ['regional-office', action.region!] });
          narrate(`bought ${label} in ${regionName(action.region!)} for ${money(price)}`);
          break;
        default: {
          const owned = next.board.upgrades[world.playerID] ?? [];
          next.board.upgrades[world.playerID] = [...owned, action.upgrade];
          move({
            name: 'buyUpgrade',
            args: action.upgrade === 'commodities-exchange' ? [action.upgrade, action.commodity!] : [action.upgrade],
          });
          if (action.upgrade === 'commodities-exchange') {
            next.bot.exchangeCommodity = action.commodity!;
            narrate(`bought ${label} (${commodityName(action.commodity!)}) for ${money(price)}`);
          } else {
            narrate(`bought ${label} for ${money(price)}`);
          }
        }
      }
      return { ok: true, world: next, effects };
    }

    case 'redrawPrivateContract': {
      const contract = openPrivateContracts(world).find((c) => c.id === action.contractId);
      if (!contract) return fail('not one of the bot’s private contracts');
      next.contracts = next.contracts.filter((c) => c.id !== contract.id);
      ts.awaitingOffers = true;
      move({ name: 'deleteContract', args: [contract.id] });
      effects.push({ kind: 'requestOffers' });
      narrate(`discarded private contract: ${contractLabel(contract)}`);
      return { ok: true, world: next, effects };
    }

    case 'goFirstNextRound': {
      if (world.goFirstNextRound !== null) return fail('someone already took Go first next round this round');
      next.goFirstNextRound = world.playerID;
      move({ name: 'goFirstNextRound', args: [] });
      narrate('will go first next round');
      return { ok: true, world: next, effects };
    }
  }
}

// --- Running trains ----------------------------------------------------------------

/** Claim an open market contract for `commodity` in `next`; returns it, or an error message. */
function claimMarket(next: BotWorld, contractId: string, commodity: string, effects: Effect[]): Contract | string {
  const market = next.contracts.find((c) => c.id === contractId);
  if (!market || market.type !== 'market' || market.playerID !== null || market.fulfilled) return 'that market contract is not open';
  if (market.commodity !== commodity) return 'the claimed contract is for another commodity';
  if (!canClaimMarket(next)) return 'can’t claim a market contract now';
  market.playerID = next.playerID;
  market.turnsHeld = 1;
  effects.push({ kind: 'move', move: { name: 'claimMarketContract', args: [market.id] } });
  return market;
}

/** Apply a Run Trains action to `next`, appending effects; returns an error message or null. */
function applyRuns(world: BotWorld, next: BotWorld, action: RunTrains, effects: Effect[]): string | null {
  const narrate = (text: string) => effects.push({ kind: 'narrate', line: line(text) });
  if (action.runs.length === 0 || action.runs.length > 2) return 'run one or two engines';
  if (new Set(action.runs.map((r) => r.slot)).size !== action.runs.length) return 'an engine is listed twice';
  const runnable = runnableSlots(world);
  for (const run of action.runs) if (!runnable.includes(run.slot)) return `the ${slotLabel(run.slot)} engine can't run`;

  if (action.roundhouse) {
    if (!hasUpgrade(world, 'roundhouse')) return 'no Roundhouse';
    if (action.runs.length !== 2) return 'a Roundhouse run needs both engines';
    const [carrier, receiver] = action.runs;
    const loads = cargo(world);
    if (loads[carrier.slot] === null) return 'the first engine must carry a commodity';
    if (loads[receiver.slot] !== null) return 'the second engine must be empty';
    if (carrier.events.length > 0) return 'the carrier hands its commodity over, so it has no stops';
    const approach = action.roundhouse.approach;
    const meet = carrier.path[carrier.path.length - 1];
    if (approach[0] !== engineCities(world)[receiver.slot] || approach[approach.length - 1] !== meet) {
      return 'the second engine must go from its city to where the first stops';
    }
    // Any number of segments, along own track; its distance counts from the meeting city.
    const pathError = checkPath(world, approach);
    if (pathError) return pathError;
    if (receiver.path[0] !== meet) return 'the second engine continues from the meeting city';
    if (receiver.events.some((e) => e.kind === 'pickup' && e.at === 0)) return 'the second engine takes the handed-over commodity';
    // Carrier moves, then hands over.
    const commodity = loads[carrier.slot]!;
    const carrierError = runOne(world, next, { ...carrier }, effects, true);
    if (carrierError) return carrierError;
    setCargoIn(next, carrier.slot, null);
    effects.push({ kind: 'move', move: { name: 'setCargo', args: [carrier.slot, null] } });
    setEngineCity(next, receiver.slot, meet);
    setCargoIn(next, receiver.slot, commodity);
    effects.push({ kind: 'boardOp', op: { type: 'moveEngine', playerID: world.playerID, slot: receiver.slot, city: meet } });
    effects.push({ kind: 'move', move: { name: 'setCargo', args: [receiver.slot, commodity] } });
    narrate(`used Roundhouse to hand ${commodityName(commodity)} to ${slotLabel(receiver.slot)} engine in ${meet}`);
    return runOne(next, next, receiver, effects, false);
  }

  for (const run of action.runs) {
    const error = runOne(next, next, run, effects, false);
    if (error) return error;
  }
  return null;
}

/**
 * Check and apply one engine's run. `from` is the world to check against (the start of this
 * run), `next` receives the changes. `handOver`: Roundhouse carrier, which keeps its load to the end.
 */
function runOne(from: BotWorld, next: BotWorld, run: EngineRun, effects: Effect[], handOver: boolean): string | null {
  const narrate = (text: string) => effects.push({ kind: 'narrate', line: line(text) });
  const boardOp = (op: BoardOp) => effects.push({ kind: 'boardOp', op });
  const start = engineCities(from)[run.slot];
  const engine = engineTypes(from)[run.slot];
  if (!engine) return `the ${slotLabel(run.slot)} token has no engine`;
  // A Roundhouse receiver starts from the meeting city (already set in `next`).
  if (run.path[0] !== start && run.path[0] !== engineCities(next)[run.slot]) return 'the run must start where the engine is';
  if (run.path.length - 1 > engineReach(from, run.slot)) return `the ${engineName(engine)} can't move that far`;
  const pathError = checkPath(from, run.path);
  if (pathError) return pathError;

  const events = [...run.events].sort((a, b) => a.at - b.at);
  const initialLoad = cargo(next)[run.slot];
  let carrying = initialLoad;
  /**
   * The engine's cargo in G once this run's moves are made: no cargo move happens mid-run, but
   * delivering clears G's cargo when it matches the delivered commodity.
   */
  let cargoInG = initialLoad;
  const timetable = hasUpgrade(from, 'timetable');
  const lines: string[] = [];
  let end = run.path[run.path.length - 1];
  for (const event of events) {
    if (event.at < 0 || event.at >= run.path.length) return 'a stop is off the path';
    const city = run.path[event.at];
    if (event.kind === 'pickup') {
      if (carrying !== null) return `the engine already carries ${carrying}`;
      if (!suppliesCommodity(next, city, event.commodity)) return `${city} doesn't supply ${event.commodity}`;
      if (event.claim) {
        const market = claimMarket(next, event.claim, event.commodity, effects);
        if (typeof market === 'string') return market;
        lines.push(`picked up ${commodityName(event.commodity)} in ${city}, claiming market contract: ${contractLabel(market)}`);
      } else {
        lines.push(`picked up ${commodityName(event.commodity)} in ${city}`);
      }
      carrying = event.commodity;
    } else {
      const contract = deliverableContracts(next).find((c) => c.id === event.contractId);
      if (!contract) return 'that contract can’t be delivered by this bot';
      if (contract.destinationKey !== city) return `that contract is for ${contract.destinationKey}`;
      if (carrying !== contract.commodity) return `the engine doesn't carry ${contract.commodity}`;
      if (!timetable && event.at !== run.path.length - 1) return 'a delivery ends the move without a Timetable';
      const payment = deliveryPayment(contract, engine, hasUpgrade(from, 'upgraded-stations'));
      const service = debtServiceForDelivery(next.bot, city);
      const cashAfter = next.bot.cash + payment - service.service;
      if (cashAfter < 0) return 'that delivery would bankrupt the bot';
      next.bot.cash = cashAfter;
      next.bot.centralDebtServicePaid = service.centralDebtServicePaid;
      next.bot.westernDeliveryMade = service.westernDeliveryMade;
      next.bot.deliveries[contract.commodity] = (next.bot.deliveries[contract.commodity] ?? 0) + 1;
      contract.fulfilled = true;
      addActiveCity(next, city);
      carrying = null;
      if (cargoInG === contract.commodity) cargoInG = null;
      effects.push({ kind: 'move', move: { name: 'toggleContractFulfilled', args: [contract.id, run.slot] } });
      const paid = service.service > 0 ? `${money(payment)} less ${money(service.service)} debt service` : money(payment);
      lines.push(`delivered ${commodityName(contract.commodity)} to ${city} for ${paid}`);
      if (contract.type === 'private') {
        next.turnState.awaitingOffers = true;
        effects.push({ kind: 'requestOffers' });
      }
      if (!timetable) end = city;
    }
  }
  if (handOver && carrying === null) return 'the carrier has nothing to hand over';

  setEngineCity(next, run.slot, end);
  setCargoIn(next, run.slot, carrying);
  next.turnState.enginesRun.push(run.slot);
  boardOp({ type: 'moveEngine', playerID: from.playerID, slot: run.slot, city: end });
  // The final load, set once after the run's moves, so replaying the effects after a reload is safe.
  if (cargoInG !== carrying) effects.push({ kind: 'move', move: { name: 'setCargo', args: [run.slot, carrying] } });
  const moved = run.path.length > 1 ? `ran ${slotLabel(run.slot)} engine ${run.path[0]} to ${end}` : `used ${slotLabel(run.slot)} engine in ${end}`;
  narrate(list([moved, ...lines]));
  return null;
}
