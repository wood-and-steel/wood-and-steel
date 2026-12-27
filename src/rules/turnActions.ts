import { ACTIONS_PER_TURN } from './rulesData';

/** The turn actions the app can see being taken. Free Actions (claiming, cargo) aren't here. */
export const TURN_ACTIONS = [
  'runTrains',
  'buildTrack',
  'buyEngine',
  'buyUpgrade',
  'acquireRailroad',
  'borrow',
  'repay',
  'redrawPrivateContract',
  'goFirstNextRound',
] as const;
export type TurnAction = (typeof TURN_ACTIONS)[number];

/**
 * The turn's actions after taking `action`. Every delivery in a turn belongs to its one Run Trains
 * action (both engines run in it), so Run Trains is listed once however many deliveries it makes.
 */
export function withTurnAction(taken: readonly TurnAction[] = [], action: TurnAction): TurnAction[] {
  return action === 'runTrains' && taken.includes('runTrains') ? [...taken] : [...taken, action];
}

/**
 * Whether the player has an action left for `action`. After two actions only another delivery is
 * left, and only if one of the two was Run Trains. The app sees Run Trains only when it delivers.
 */
export function hasActionFor(taken: readonly TurnAction[] = [], action: TurnAction): boolean {
  return taken.length < ACTIONS_PER_TURN || (action === 'runTrains' && taken.includes('runTrains'));
}
