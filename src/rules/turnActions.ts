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
export type TurnActionKind = (typeof TURN_ACTIONS)[number];

/** One action taken this turn, and how much of its limit is used: Segments built, or dollars borrowed or repaid. */
export interface TurnAction {
  kind: TurnActionKind;
  used?: number;
}

/**
 * The turn's actions after taking `kind`. Some actions can be recorded in parts: every delivery
 * belongs to the turn's one Run Trains, and track bought or money borrowed or repaid in several goes
 * is one action while the total stays within what one action allows. For those, pass `part`: how
 * much this go uses and the action's limit. A go that doesn't fit counts as another action.
 */
export function withTurnAction(
  taken: readonly TurnAction[] = [],
  kind: TurnActionKind,
  part?: { used: number; limit: number }
): TurnAction[] {
  if (!part) return [...taken, { kind }];
  const index = taken.findIndex((a) => a.kind === kind && (a.used ?? 0) + part.used <= part.limit);
  if (index === -1) return [...taken, { kind, used: part.used }];
  return taken.map((a, i) => (i === index ? { kind, used: (a.used ?? 0) + part.used } : a));
}

/**
 * Whether the player seems to have an action left for `kind`; if not, the app asks them to confirm
 * (useConfirmedMoves). After two actions only another delivery is left, and only if one of the two
 * was Run Trains. The app sees Run Trains only when it delivers.
 */
export function hasActionFor(taken: readonly TurnAction[] = [], kind: TurnActionKind): boolean {
  return taken.length < ACTIONS_PER_TURN || (kind === 'runTrains' && taken.some((a) => a.kind === 'runTrains'));
}
