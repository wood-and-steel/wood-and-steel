/**
 * Bankruptcy (the rulebook, Debt Service): which Segments a player who can't pay debt service may
 * sell, which of those they chose the sale needs, whether a finished sale is allowed, and where
 * engines in cut-off cities go. The sale sheet, the sellTrack move and the bots share these. Pure:
 * no stores or React.
 *
 * Whether a set of Segments can be sold depends only on the track it leaves, not on the order:
 * if that's allowed, there's always an order that is too, one Segment at a time.
 */
import { cities, commodities, routes } from '../data';
import type { DebtServiceCharge } from './finance';
import { networkCities } from './network';
import { BORROW_STEP, REGIONAL_OFFICE_MIN_CITIES } from './rulesData';
import { printedTrackPrice } from './track';

/** The parts of a player these rules read. */
export interface TrackSeller {
  track?: readonly string[];
  hubCity: string | null;
  railyardCity?: string;
  regionalOffice: string | null;
  upgrades: readonly string[];
  exchangeCommodity: string | null;
}

/** A Segment in a sale, and what it sells for. */
export interface SoldSegment {
  key: string;
  value: number;
}

const byKey = (a: string, b: string): number => a.localeCompare(b);
const priced = (key: string): SoldSegment => ({ key, value: printedTrackPrice(key) });
const totalOf = (segments: readonly SoldSegment[]): number => segments.reduce((sum, s) => sum + s.value, 0);

/** Which piece of the network each Segment is in: Segments in one piece have the same number. */
function pieces(track: readonly string[]): Map<string, number> {
  const atCity = new Map<string, string[]>();
  for (const key of track) {
    for (const city of routes.get(key)?.cities ?? []) atCity.set(city, [...(atCity.get(city) ?? []), key]);
  }
  const piece = new Map<string, number>();
  let count = 0;
  for (const start of track) {
    if (piece.has(start)) continue;
    const reached = [start];
    piece.set(start, count);
    for (const key of reached) {
      for (const city of routes.get(key)?.cities ?? []) {
        for (const next of atCity.get(city) ?? []) {
          if (piece.has(next)) continue;
          piece.set(next, count);
          reached.push(next);
        }
      }
    }
    count += 1;
  }
  return piece;
}

/** Whether `seller` may sell exactly these Segments of theirs, whatever they're worth. */
export type SaleCheck = (sold: readonly string[]) => boolean;

/**
 * Builds the check for one player. A sale must leave at least one Segment, split no piece of the
 * network further, and keep the cities their upgrades need: the Hub, the Railyard, the cities that
 * supply their Commodities Exchange's commodity, and 5 in their Regional Office's region (or as
 * many as they have, if fewer). Cities that weren't in the network to begin with don't count.
 */
export function saleCheck(seller: TrackSeller): SaleCheck {
  const track = seller.track ?? [];
  const before = pieces(track);
  const network = networkCities(track);
  const suppliers =
    seller.upgrades.includes('commodities-exchange') && seller.exchangeCommodity
      ? commodities.get(seller.exchangeCommodity)?.cities ?? []
      : [];
  const needed = [seller.hubCity, seller.railyardCity, ...suppliers].filter(
    (city): city is string => !!city && network.has(city)
  );
  const inRegion = (found: Set<string>): number =>
    [...found].filter((city) => cities.get(city)?.region === seller.regionalOffice).length;
  const regionNeeds = seller.regionalOffice ? Math.min(REGIONAL_OFFICE_MIN_CITIES, inRegion(network)) : 0;

  return (sold) => {
    const selling = new Set(sold);
    const kept = track.filter((key) => !selling.has(key));
    if (kept.length === 0 || kept.length !== track.length - selling.size) return false;
    const left = networkCities(kept);
    if (!needed.every((city) => left.has(city))) return false;
    if (seller.regionalOffice && inRegion(left) < regionNeeds) return false;
    // Each piece that's left must be a whole piece of its own: two pieces now, two different ones before.
    const origins = new Map<number, number>();
    for (const [key, now] of pieces(kept)) origins.set(now, before.get(key)!);
    return new Set(origins.values()).size === origins.size;
  };
}

/** The Segments that can be sold next, after those already `chosen`, in alphabetical order. */
export function sellableSegments(seller: TrackSeller, chosen: readonly string[] = []): SoldSegment[] {
  const allowed = saleCheck(seller);
  return (seller.track ?? [])
    .filter((key) => !chosen.includes(key) && allowed([...chosen, key]))
    .sort(byKey)
    .map(priced);
}

/** A Segment in the tally: `needed` is false for one the sale covers the shortfall without. */
export interface TallyLine extends SoldSegment {
  needed: boolean;
}

export interface SaleTally {
  /** Everything chosen, highest value first, then in the order chosen. */
  lines: TallyLine[];
  /** The Segments that will be sold: the needed ones, in the tally's order. */
  sold: SoldSegment[];
  total: number;
  /** The sale pays the whole shortfall. */
  covered: boolean;
  /** What's added to the player's debt because nothing more can be sold; 0 otherwise. */
  borrowed: number;
  /** The sale can be made as it stands. */
  ready: boolean;
}

/** What goes on a player's debt for a shortfall a sale of `total` leaves: a multiple of $5,000, like all debt. */
export function shortfallLoan(shortfall: number, total: number): number {
  return Math.ceil(Math.max(0, shortfall - total) / BORROW_STEP) * BORROW_STEP;
}

/**
 * The sale as it stands. A player may not sell more than they need, so once the chosen Segments
 * cover the shortfall, the least valuable are left out while the rest still cover it. One whose
 * return would split the network, because it only joins on through others being sold, stays in.
 */
export function saleTally(seller: TrackSeller, shortfall: number, chosen: readonly string[]): SaleTally {
  const allowed = saleCheck(seller);
  const ranked = chosen.map(priced).sort((a, b) => b.value - a.value);
  let sold = ranked;
  for (;;) {
    const total = totalOf(sold);
    const extra = [...sold]
      .reverse()
      .find((s) => total - s.value >= shortfall && allowed(sold.filter((o) => o !== s).map((o) => o.key)));
    if (!extra) break;
    sold = sold.filter((s) => s !== extra);
  }
  const total = totalOf(sold);
  const covered = total >= shortfall;
  const stuck = !covered && sellableSegments(seller, chosen).length === 0;
  return {
    lines: ranked.map((s) => ({ ...s, needed: sold.includes(s) })),
    sold,
    total,
    covered,
    borrowed: stuck ? shortfallLoan(shortfall, total) : 0,
    ready: covered || stuck,
  };
}

/** `chosen` without `key`, nor any that could only be sold because it was. Keeps their order. */
export function withoutSegment(seller: TrackSeller, chosen: readonly string[], key: string): string[] {
  const allowed = saleCheck(seller);
  const rest = chosen.filter((other) => other !== key);
  const kept: string[] = [];
  for (;;) {
    const next = rest.find((other) => !kept.includes(other) && allowed([...kept, other]));
    if (next === undefined) return rest.filter((other) => kept.includes(other));
    kept.push(next);
  }
}

export type SaleResult =
  | { ok: true; sold: SoldSegment[]; total: number; borrowed: number }
  | { ok: false; reason: string };

/** Checks a finished sale: allowed, no more than the shortfall needs, and no less while anything can be sold. */
export function checkSale(seller: TrackSeller, shortfall: number, keys: readonly string[]): SaleResult {
  const refuse = (reason: string): SaleResult => ({ ok: false, reason });
  const track = seller.track ?? [];
  if (new Set(keys).size !== keys.length) return refuse('A segment is chosen twice');
  const missing = keys.find((key) => !track.includes(key));
  if (missing !== undefined) return refuse(`${missing} isn't the player's`);
  if (keys.length > 0 && !saleCheck(seller)(keys)) return refuse('The sale splits the network or cuts off a city it must keep');
  const tally = saleTally(seller, shortfall, keys);
  if (!tally.ready) return refuse('The sale must cover the shortfall');
  if (tally.sold.length !== keys.length) return refuse('The sale is more than the shortfall needs');
  return { ok: true, sold: tally.sold, total: tally.total, borrowed: tally.borrowed };
}

/** A city a sale cuts off, and the cities an engine there may move to. */
export interface CutOffCity {
  city: string;
  /** The nearest cities still in the network; the player chooses if there are several. */
  nearest: string[];
}

/**
 * The cities nearest to `city` among `network`, counting every Segment on the map whether or not
 * anyone has track on it, in alphabetical order.
 */
export function nearestNetworkCities(city: string, network: ReadonlySet<string>): string[] {
  const seen = new Set([city]);
  let frontier = [city];
  while (frontier.length > 0) {
    const found = frontier.filter((c) => network.has(c));
    if (found.length > 0) return found.sort(byKey);
    frontier = frontier
      .flatMap((at) => cities.get(at)?.routes ?? [])
      .flatMap((key) => routes.get(key)?.cities ?? [])
      .filter((next) => !seen.has(next) && !!seen.add(next));
  }
  return [];
}

/** The cities that selling `sold` takes out of the player's network, in alphabetical order. */
export function citiesCutOff(track: readonly string[], sold: readonly string[]): CutOffCity[] {
  const left = networkCities(track.filter((key) => !sold.includes(key)));
  return [...networkCities(track)]
    .filter((city) => !left.has(city))
    .sort(byKey)
    .map((city) => ({ city, nearest: nearestNetworkCities(city, left) }));
}

/**
 * The parts of the game that say who it's waiting for: the round report's debt service holds the
 * bankruptcies, and nothing else records them.
 */
interface BankruptcyGame {
  players: readonly (readonly [string, { name: string }])[];
  roundReport?: { debtService?: Record<string, DebtServiceCharge> };
}

/** What `playerID` must still cover by selling track, or null if they have no sale to make. */
export function pendingShortfall(G: Pick<BankruptcyGame, 'roundReport'>, playerID: string | null | undefined): number | null {
  const charge = playerID == null ? undefined : G.roundReport?.debtService?.[playerID];
  return charge?.shortfall !== undefined && charge.sold === undefined ? charge.shortfall : null;
}

/** The players the game is waiting for to sell track, in player order. */
export function playersSelling(G: BankruptcyGame): string[] {
  return G.players.map(([id]) => id).filter((id) => pendingShortfall(G, id) !== null);
}

/** "Ben", "Ben and Cy": the players the game is waiting for. */
export function sellerNames(G: BankruptcyGame): string {
  const names = playersSelling(G).map((id) => G.players.find(([pid]) => pid === id)![1].name);
  return names.length <= 1 ? (names[0] ?? '') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}
