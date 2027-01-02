/**
 * What a bankrupt bot sells, and where its engines go if that cuts them off. It gives up track its
 * current contracts don't run on first, and keeps the West Coast bonus if it can. The rules
 * themselves (what may be sold, and when it's enough) are in src/rules/bankruptcy.ts.
 */
import { saleTally, sellableSegments, type CutOffCity } from '../../rules/bankruptcy';
import { reachesWestCoast } from '../../rules/westCoast';
import { mapDistance, ownedRoutes } from '../engine/network';
import { playerProps, type BotWorld } from '../engine/world';
import type { BotPlan } from '../state/botStates';
import { params } from './params';
import { rankPlans } from './plans';

/** What each Segment the bot owns is worth to the contracts it could work on: their rates, added up. */
function planWorth(world: BotWorld): Map<string, number> {
  const mine = new Set(ownedRoutes(world));
  const worth = new Map<string, number>();
  for (const plan of rankPlans(world, params(world))) {
    for (const route of new Set(plan.path.routes)) {
      if (mine.has(route)) worth.set(route, (worth.get(route) ?? 0) + Math.max(1, plan.rate));
    }
  }
  return worth;
}

/** The Segments a bankrupt bot sells to cover `shortfall`. `holdsCoast`: it has the West Coast bonus to lose. */
export function trackToSell(world: BotWorld, shortfall: number, holdsCoast: boolean): string[] {
  const seller = playerProps(world);
  if (!seller) return [];
  const track = seller.track ?? [];
  const worth = planWorth(world);
  let chosen: string[] = [];
  for (;;) {
    const tally = saleTally(seller, shortfall, chosen);
    if (tally.ready) return tally.sold.map(({ key }) => key);
    const missing = shortfall - tally.total;
    const losesCoast = (key: string): boolean =>
      holdsCoast && reachesWestCoast(key) && !track.some((other) => other !== key && !chosen.includes(other) && reachesWestCoast(other));
    const [next] = sellableSegments(seller, chosen).sort(
      (a, b) =>
        Number(losesCoast(a.key)) - Number(losesCoast(b.key)) ||
        (worth.get(a.key) ?? 0) - (worth.get(b.key) ?? 0) ||
        // The cheapest that covers the rest by itself; if none does, the most valuable.
        Number(b.value >= missing) - Number(a.value >= missing) ||
        (a.value >= missing ? a.value - b.value : b.value - a.value) ||
        a.key.localeCompare(b.key)
    );
    chosen = [...chosen, next.key];
  }
}

/** Which of the nearest cities a cut-off engine goes to: the one closest to where the bot's plan takes it. */
export function cityForEngine({ nearest }: CutOffCity, plan: BotPlan | null): string | undefined {
  const target = (plan?.pickup ?? plan?.destination) as string | undefined;
  const distance = (city: string): number => (target === undefined ? 0 : mapDistance(city, target) ?? Infinity);
  return [...nearest].sort((a, b) => (distance(a) === distance(b) ? a.localeCompare(b) : distance(a) - distance(b)))[0];
}
