/**
 * Turning a bot's weights (0–1) into the numbers its decisions use (docs/BOT_PLAN.md, Weights).
 * Every bot does the same arithmetic; the weights only change which trade-offs it accepts.
 */
import { cities } from '../../data';
import { BORROW_STEP, CENTRAL_REGIONS, GAME_END_TIES, LOAN_ACTION_MAX, WESTERN_REGIONS } from '../engine/rulesData';
import { gameEndTies } from '../engine/scoring';
import type { BotWorld } from '../engine/world';
import type { RegionCode } from '../../stores/gameStore';
import type { Weights } from './weights';

export interface Params {
  /** Most debt the bot will carry; at least one full loan until its first Western delivery (see params). */
  maxDebt: number;
  /** Most debt it will carry once debt service is due on every delivery: what its weights allow. */
  westernDebt: number;
  /** Debt still costs almost nothing: no Western delivery is made, or (paramsFor) planned next. */
  cheapDebt: boolean;
  /** Turns ahead the bot values purchases over. */
  horizon: number;
  /** Longest payback (in turns) the bot accepts for a purchase. */
  maxPayback: number;
  /** Dollars one railroad tie is worth to the bot. */
  tieDollars: number;
  /** Share of a plan's track cost charged against that plan (the rest is an asset for later). */
  trackCostShare: number;
  /** Multiplier on what acquiring an independent railroad is worth. */
  indieFactor: number;
  /** 0–1: extra value for racing others to Hubs, Regional Offices, and monopolies. */
  competition: number;
  /** Fraction of the best score within which a choice is random. */
  band: number;
  /** Utility multiplier for a destination's region (reach). */
  regionFactor: (city: string) => number;
  /** The game is nearly over: someone is close to 40 game-end ties. */
  endgame: boolean;
}

/** Game-end ties (contracts and acquisitions) at which the bot starts playing for the end of the game. */
export const ENDGAME_TIES = GAME_END_TIES - 6;

/**
 * The bot's numbers now. Until its first Western delivery debt costs almost nothing (debt service
 * is due once, on the first Central delivery), so whatever its weights, a bot may owe one full loan.
 */
export function params(world: BotWorld): Params {
  const endgame = world.players.some(([id]) => gameEndTies(world, id) >= ENDGAME_TIES);
  const p = paramsFromWeights(world.bot.weights, endgame);
  return world.bot.westernDeliveryMade ? p : { ...p, maxDebt: Math.max(p.maxDebt, LOAN_ACTION_MAX), cheapDebt: true };
}

export function inTheWest(city: string): boolean {
  return WESTERN_REGIONS.includes(cities.get(city)?.region as RegionCode);
}

/**
 * The numbers for a bot working on deliveries to these cities. If one is in the West, debt service is
 * about to be due on every delivery, so the bot goes by its own limit and takes no opening loan.
 */
export function paramsFor(p: Params, destinations: string[]): Params {
  return p.cheapDebt && destinations.some(inTheWest) ? { ...p, maxDebt: p.westernDebt, cheapDebt: false } : p;
}

export function paramsFromWeights(w: Weights, endgame = false): Params {
  const horizon = Math.round(3 + 12 * w.planningHorizon);
  const reach = w.reach - 0.5;
  const maxDebt = Math.round((10000 + w.debtTolerance * 30000) / BORROW_STEP) * BORROW_STEP;
  return {
    maxDebt,
    westernDebt: maxDebt,
    cheapDebt: false,
    horizon: endgame ? Math.min(horizon, 4) : horizon,
    maxPayback: 2 + 10 * w.paybackPatience,
    tieDollars: (2000 + 6000 * w.tiesOverMoney) * (endgame ? 1.5 : 1),
    trackCostShare: 0.8 - 0.5 * w.planningHorizon,
    indieFactor: 0.4 + 1.6 * w.indieAppetite,
    competition: w.competitiveness,
    band: 0.03 + 0.3 * w.variability,
    regionFactor: (city) => {
      const region = cities.get(city)?.region as RegionCode | undefined;
      if (region && WESTERN_REGIONS.includes(region)) return 1 + 0.8 * reach;
      if (region && CENTRAL_REGIONS.includes(region)) return 1 + 0.4 * reach;
      return 1 - 0.2 * reach;
    },
    endgame,
  };
}

/**
 * Pick among scored options: any within `band` of the best, uniformly at random. Higher is better.
 * Deterministic for a given Rng state.
 */
export function chooseWithinBand<T extends { score: number }>(options: T[], band: number, next: () => number): T | null {
  if (options.length === 0) return null;
  const best = Math.max(...options.map((o) => o.score));
  const floor = best - Math.abs(best) * band;
  const near = options.filter((o) => o.score >= floor);
  return near[Math.min(near.length - 1, Math.floor(next() * near.length))];
}
