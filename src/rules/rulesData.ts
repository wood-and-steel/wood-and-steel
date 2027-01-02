/**
 * Rules numbers from the rulebook (docs/rulebook/): costs, prices, debt service, limits, bonuses. Shared by
 * the player app and the bot engine, so it must stay free of stores (type imports aside) and React.
 * The rules fingerprint test (src/bots/rules/) fails when the rules change, so review these then.
 *
 * Terms: a "segment" in the rules is one route between two cities (moving, building, Hub and
 * Railyard ranges all count routes). A route's `length` (1–5) only sets its building cost.
 *
 * If the rules leave something open, mark the choice made here DEFAULT and list it in
 * docs/BOT_AGENT_GUIDE.md (Rules defaults).
 */
import type { RegionCode } from '../stores/gameStore';
import { ENGINE_TYPES, type EngineTypeId, type UpgradeId } from './playerBoard';

// --- Turn -------------------------------------------------------------------

/** "On a player's turn, they may do one or two actions." Each action, Run Trains included, at most once a turn. */
export const ACTIONS_PER_TURN = 2;

// --- Build track --------------------------------------------------------------

/** Routes per Build Track action, and with an Employment Office. */
export const BUILD_LIMIT = 2;
export const BUILD_LIMIT_EMPLOYMENT_OFFICE = 3;

/** Base cost by route length: $2,000 for length 1, +$1,000 per extra length. */
export function baseTrackCost(length: number): number {
  return (length + 1) * 1000;
}
/** Tracks a route can hold, one per player. Once it has this many, nobody else can build there. */
export const MAX_TRACKS_PER_ROUTE = 3;
/**
 * What parallel track adds to the base cost, by how many other players' tracks are already on the
 * route: $1,000 for the second track, $2,000 for the third. Mountainous doubles the total.
 */
export function parallelSurcharge(othersTracks: number): number {
  if (othersTracks <= 0) return 0;
  return othersTracks === 1 ? 1000 : 2000;
}
export const MOUNTAIN_MULTIPLIER = 2;
/**
 * Hub: $1,000 less per route when one of its cities is the Hub or next to it on the map,
 * applied after mountain and parallel costs. (The cheapest route costs $2,000, so the floor
 * below never bites; it's a guard.)
 */
export const HUB_DISCOUNT = 1000;
export const HUB_DISCOUNT_RANGE = 1;
export const MIN_TRACK_COST = 1000;
/** New track must touch the builder's network (or the other route built this turn). */
export const BUILD_MUST_CONNECT = true;

// --- Engines -----------------------------------------------------------------

export const ENGINE_PRICES = Object.fromEntries(ENGINE_TYPES.map((engine) => [engine.id, engine.price])) as Record<
  EngineTypeId,
  number
>;
export const MAX_ENGINES = 2;
/**
 * Engines a player may own two of; buying a second of any other type isn't allowed. Only purchases
 * are limited: a player who already has a pair (from before 2026-12-28, or a playtest edit) keeps it.
 */
export const DUPLICATE_ENGINES_ALLOWED: readonly EngineTypeId[] = ['challenger'];
/** With a Hub, a player may order one engine ahead (two levels up) for $5,000 more. */
export const HUB_ENGINE_SKIP_SURCHARGE = 5000;
/** Trade-in: half the price, rounded down to $1,000; the John Bull is worth $0. */
export function tradeInValue(engine: EngineTypeId): number {
  return Math.floor(ENGINE_PRICES[engine] / 2 / 1000) * 1000;
}
/** Market contracts can be claimed only by owners of a Mogul or better. */
export const MARKET_CONTRACT_MIN_ENGINE: EngineTypeId = 'mogul';
/** Service Yard can be bought once any player owns a Consolidation or better. */
export const SERVICE_YARD_UNLOCK_ENGINE: EngineTypeId = 'consolidation';
/**
 * Mountain and Challenger earn 1 1/3x a contract's value, rounded down to $1,000; Upgraded
 * Stations' $3,000 is separate and not multiplied.
 */
export const BONUS_VALUE_ENGINES: readonly EngineTypeId[] = ['mountain', 'challenger'];
export const BONUS_VALUE_MULTIPLIER = 4 / 3;
/** Each Challenger a player owns gains 2 railroad ties at the end of the game (two Challengers, 4). */
export const CHALLENGER_END_TIES = 2;

// --- Money -------------------------------------------------------------------

/**
 * Starting cash for a pair or player count not in `STARTING_CASH_BY_PAIR`. Every player also holds
 * this from joining until they choose their starting cities (the player app doesn't show it).
 */
export const STARTING_CASH = 10000;

/**
 * Starting cash for choosing some starting city pairs, by number of players; any pair or player
 * count not listed here starts with `STARTING_CASH`. Keys are the pair's cities joined by "|", in
 * the order of `STARTING_CITY_PAIRS` (`src/data/startingRoutes.ts`).
 */
export const STARTING_CASH_BY_PAIR: Readonly<Record<string, Readonly<Partial<Record<number, number>>>>> = {
  'Montreal|Quebec City': { 3: 13000, 4: 14000, 5: 16000 },
  'Boston|Portland ME': { 3: 7000, 4: 8000, 5: 9000 },
  'New York|Philadelphia': { 3: 13000, 4: 15000, 5: 15000 },
  'Norfolk|Raleigh': { 3: 9000, 4: 9000, 5: 9000 },
  'Charleston|Savannah': { 3: 13000, 4: 13000, 5: 13000 },
};

/** A player's cash once they choose this starting pair in a game of `numPlayers` (rulebook, Setup step 4). */
export function startingCash(pair: readonly [string, string], numPlayers: number): number {
  return STARTING_CASH_BY_PAIR[`${pair[0]}|${pair[1]}`]?.[numPlayers] ?? STARTING_CASH;
}

export const BORROW_STEP = 5000;
/** The most a player may borrow, or repay, in one action. */
export const LOAN_ACTION_MAX = 25000;
/** Players with $20,000 or more of debt may repay, never going below $15,000. */
export const DEBT_FLOOR = 15000;
/** Debt service: this percentage of debt, rounded down to $1,000, but at least $1,000 on any debt. */
export const DEBT_SERVICE_PERCENT = 10;
/** Debt service is due once at the end of this round... */
export const DEBT_SERVICE_ONCE_ROUND = 5;
/** ...then at the end of this round and every one after it, the last included. */
export const DEBT_SERVICE_EVERY_ROUND_FROM = 9;
/** Railroad ties lost at once each time a player can't pay debt service. They count against the ties that end the game. */
export const BANKRUPTCY_TIES = -5;
export const UPGRADED_STATIONS_BONUS = 3000;

export const CENTRAL_REGIONS: readonly RegionCode[] = ['NC', 'SC'];
export const WESTERN_REGIONS: readonly RegionCode[] = ['NW', 'SW'];

// --- Independent railroads ----------------------------------------------------

/** Per route, until any player fulfills a contract in a Western region; then $4,000. */
export const INDIE_PRICE_PER_ROUTE = 3000;
export const INDIE_PRICE_PER_ROUTE_AFTER_WEST = 4000;
/** A railroad can be acquired once the acquirer's network touches one of its cities. */
export const INDIE_MUST_CONNECT = true;
/** Railroad ties awarded right away for each acquisition; they don't count toward the game end. */
export const ACQUISITION_TIES = 1;

// --- Upgrades ----------------------------------------------------------------

/** Upgrades the board tracks with a checkbox, plus the three placed or claimed ones. */
export type UpgradeKey = UpgradeId | 'hub' | 'railyard' | 'regional-office';

export const UPGRADE_PRICES: Record<UpgradeKey, number> = {
  'service-yard': 10000,
  'upgraded-stations': 10000,
  hub: 15000,
  timetable: 15000,
  roundhouse: 10000,
  'employment-office': 10000,
  railyard: 10000,
  'regional-office': 20000,
  'commodities-exchange': 20000,
};
/** Display names for every upgrade, in player-board order. */
export const UPGRADE_NAMES: Record<UpgradeKey, string> = {
  'service-yard': 'Service Yard',
  'upgraded-stations': 'Upgraded Stations',
  roundhouse: 'Roundhouse',
  'employment-office': 'Employment Office',
  timetable: 'Timetable',
  'commodities-exchange': 'Commodities Exchange',
  hub: 'Hub',
  railyard: 'Railyard',
  'regional-office': 'Regional Office',
};
/** Every upgrade, in player-board order. */
export const UPGRADE_KEYS = Object.keys(UPGRADE_NAMES) as UpgradeKey[];

/*
 * Roundhouse: the second engine moves any number of segments to meet the first, then up to its own
 * distance from there. The meeting move is along the player's own track, which is always connected.
 */

/** Railyard: its city supplies every commodity available within two segments. */
export const RAILYARD_RANGE = 2;
/**
 * Regional Office: connections to at least 5 cities in a region where no one else has routes.
 * A route is in a region when both its cities are.
 */
export const REGIONAL_OFFICE_MIN_CITIES = 5;
export const REGIONAL_OFFICE_END_TIES = 2;
/** West Coast: only the first player whose track reaches a West Coast city, built or acquired, scores it, at game end. */
export const WEST_COAST_END_TIES = 3;

// --- Scoring -----------------------------------------------------------------

/** The game ends when a player has 40 railroad ties from contract fulfillment. Acquisition ties don't count toward it. */
export const GAME_END_TIES = 40;
/**
 * End-of-game ties for a Commodities Exchange (a monopoly) in each commodity that can have one; the
 * others can't. Set commodity by commodity, not by how many cities supply it.
 */
export const MONOPOLY_TIES: Readonly<Record<string, number>> = {
  imports: 6,
  copper: 6,
  wood: 5,
  coal: 5,
  fish: 5,
  lead: 5,
  fruit: 4,
  'iron ore': 3,
  sheep: 3,
  wine: 2,
  cattle: 2,
  grain: 2,
  cotton: 1,
  nickel: 1,
  tourists: 1,
  machinery: 1,
  textiles: 1,
};
/** Extra ties for each contract a player fulfills for their Commodities Exchange's commodity. They count toward GAME_END_TIES. */
export const EXCHANGE_DELIVERY_TIES = 1;
