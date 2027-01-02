/**
 * What things cost and which purchases are open to the bot: track, engines, upgrades, and
 * independent railroads (the rulebook, Actions).
 */
import { cities, commodities } from '../../data';
import type { EngineTypeId } from '../../board/playerBoardData';
import type { EngineSlot } from '../../board/boardOps';
import type { RegionCode } from '../../stores/gameStore';
import {
  BUILD_LIMIT,
  BUILD_LIMIT_EMPLOYMENT_OFFICE,
  INDIE_MUST_CONNECT,
  REGIONAL_OFFICE_MIN_CITIES,
  UPGRADE_PRICES,
  type UpgradeKey,
} from './rulesData';
import { networkCities, routeCities } from './network';
import { trackPrice } from '../../rules/track';
import {
  enginePurchaseOptions,
  monopolizableCommodities,
  serviceYardOpen,
  type EnginePurchase,
} from '../../rules/engines';
import { anyWesternDelivery as anyWesternDeliveryIn, indiePricePerRoute as pricePerRoute } from '../../rules/railroads';
import {
  bestEngineLevel,
  engineCities,
  engineLevel,
  engineTypes,
  hasUpgrade,
  playerProps,
  type BotWorld,
} from './world';

// --- Track -------------------------------------------------------------------

export function buildLimit(world: BotWorld): number {
  return hasUpgrade(world, 'employment-office') ? BUILD_LIMIT_EMPLOYMENT_OFFICE : BUILD_LIMIT;
}

/** Cost for the bot to build on a route now: see trackPrice. */
export function trackCost(world: BotWorld, routeKey: string): number {
  const othersTracks = (world.board.track[routeKey] ?? []).filter((id) => id !== world.playerID).length;
  return trackPrice(routeKey, { othersTracks, hubCity: playerProps(world)?.hubCity }).cost;
}

// --- Engines -----------------------------------------------------------------

export type { EnginePurchase } from '../../rules/engines';

/** Engine purchases open to the bot, ignoring cash. A new token is placed later on any network city. */
export function enginePurchases(world: BotWorld): EnginePurchase[] {
  return enginePurchaseOptions(engineTypes(world), Boolean(playerProps(world)?.hubCity));
}

/** Whether the bot owns an engine at least as good as `engine`. */
export function ownsEngineAtLeast(world: BotWorld, engine: EngineTypeId, playerID: string = world.playerID): boolean {
  return bestEngineLevel(world, playerID) >= engineLevel(engine);
}

// --- Independent railroads -------------------------------------------------------

/** True once any player has fulfilled a contract in a Western region. */
export function anyWesternDelivery(world: BotWorld): boolean {
  return anyWesternDeliveryIn(world.contracts);
}

export function indiePricePerRoute(world: BotWorld): number {
  return pricePerRoute(world.contracts);
}

export interface IndiePurchase {
  name: string;
  routes: string[];
  cost: number;
}

/** Independent railroads the bot could acquire, ignoring cash. */
export function indiePurchases(world: BotWorld): IndiePurchase[] {
  const network = networkCities(world);
  const perRoute = indiePricePerRoute(world);
  return Object.entries(world.independentRailroads)
    .map(([name, railroad]) => ({ name, routes: railroad.routes.map((r) => r.key) }))
    .filter(({ routes: keys }) => !INDIE_MUST_CONNECT || keys.some((k) => routeCities(k).some((c) => network.has(c))))
    .map(({ name, routes: keys }) => ({ name, routes: keys, cost: keys.length * perRoute }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// --- Upgrades ----------------------------------------------------------------

export interface UpgradePurchase {
  upgrade: UpgradeKey;
  cost: number;
  /** Hub or Railyard city. */
  city?: string;
  /** Regional Office region. */
  region?: RegionCode;
  /** Commodities Exchange commodity. */
  commodity?: string;
}

export { monopolizableCommodities } from '../../rules/engines';

/** Whether a player's network reaches every city supplying the commodity. */
export function connectedToAllSuppliers(world: BotWorld, commodity: string, playerID: string = world.playerID): boolean {
  const network = networkCities(world, playerID);
  return (commodities.get(commodity)?.cities ?? []).every((c) => network.has(c));
}

const REGIONS: readonly RegionCode[] = ['NW', 'NC', 'NE', 'SW', 'SC', 'SE'];

/** Regions where the bot touches 5+ cities and no one else holds the office. */
export function regionalOfficeRegions(world: BotWorld): RegionCode[] {
  const mine = networkCities(world);
  const claimed = new Set(
    world.players.filter(([id]) => id !== world.playerID).map(([, p]) => p.regionalOffice).filter(Boolean)
  );
  return REGIONS.filter((region) => {
    if (claimed.has(region)) return false;
    const inRegion = [...mine].filter((c) => cities.get(c)?.region === region).length;
    return inRegion >= REGIONAL_OFFICE_MIN_CITIES;
  });
}

/** Upgrades open to the bot now, ignoring cash. */
export function upgradePurchases(world: BotWorld): UpgradePurchase[] {
  const props = playerProps(world);
  const network = [...networkCities(world)].sort();
  const options: UpgradePurchase[] = [];
  const add = (upgrade: UpgradeKey, extra: Omit<UpgradePurchase, 'upgrade' | 'cost'> = {}) =>
    options.push({ upgrade, cost: UPGRADE_PRICES[upgrade], ...extra });

  const yardOpen = serviceYardOpen(world.players.map(([id]) => engineTypes(world, id)));
  if (yardOpen && !hasUpgrade(world, 'service-yard')) add('service-yard');
  for (const upgrade of ['upgraded-stations', 'timetable', 'roundhouse', 'employment-office'] as const) {
    if (!hasUpgrade(world, upgrade)) add(upgrade);
  }
  if (!props?.hubCity) {
    const otherHubs = new Set(world.players.filter(([id]) => id !== world.playerID).map(([, p]) => p.hubCity));
    for (const city of network) if (!otherHubs.has(city)) add('hub', { city });
  }
  // One bought before the app recorded its city may have none on the board either.
  if (!world.board.railyards[world.playerID] && !props?.upgrades.includes('railyard')) {
    const otherYards = new Set(
      Object.entries(world.board.railyards).filter(([id]) => id !== world.playerID).map(([, c]) => c)
    );
    for (const city of network) if (!otherYards.has(city)) add('railyard', { city });
  }
  if (!props?.regionalOffice) {
    for (const region of regionalOfficeRegions(world)) add('regional-office', { region });
  }
  if (!hasUpgrade(world, 'commodities-exchange')) {
    const taken = new Set(world.players.filter(([id]) => id !== world.playerID).map(([, p]) => p.exchangeCommodity));
    for (const commodity of monopolizableCommodities()) {
      if (!taken.has(commodity) && connectedToAllSuppliers(world, commodity)) add('commodities-exchange', { commodity });
    }
  }
  return options;
}

/** Where the bot's engines are, and which slots hold an engine but aren't on the board yet. */
export function unplacedEngineSlots(world: BotWorld): EngineSlot[] {
  const types = engineTypes(world);
  const placed = engineCities(world);
  return ([0, 1] as EngineSlot[]).filter((slot) => types[slot] !== null && placed[slot] === null);
}
