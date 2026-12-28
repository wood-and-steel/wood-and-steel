import { ACTIONS_PER_TURN } from './rulesData';

/** The turn actions the app can see being taken, which count toward the two a turn. */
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

/** Free Actions listed among the turn's actions; they don't count toward the two. */
export const FREE_TURN_ACTIONS = ['claimMarketContract'] as const;
export type FreeTurnActionKind = (typeof FREE_TURN_ACTIONS)[number];

/** What each action is called in the Actions sheet. */
export const TURN_ACTION_LABELS: Record<TurnActionKind | FreeTurnActionKind, string> = {
  runTrains: 'Run trains',
  buildTrack: 'Build track',
  buyEngine: 'Buy engine',
  buyUpgrade: 'Buy upgrade',
  acquireRailroad: 'Buy independent railroad',
  borrow: 'Borrow',
  repay: 'Repay debt',
  redrawPrivateContract: 'Discard and draw new contract',
  goFirstNextRound: 'Go first next round',
  claimMarketContract: 'Claim market contract',
};

/** Something that happened within Run Trains, with its cash change if it had one. */
export type TurnActionLine =
  | { kind: 'delivery'; commodity: string; destinationKey: string; amount: number }
  /** The private contract chosen after a delivery. */
  | { kind: 'newContract'; commodity: string; destinationKey: string }
  | { kind: 'debtService'; amount: number };

/** What "Actions this turn" says about an action besides its name. */
export interface TurnActionLog {
  /** What was bought. */
  detail?: string;
  /** The contract claimed or drawn. */
  contract?: { commodity: string; destinationKey: string };
  /** Cash change in dollars; positive adds to cash. Run Trains has its money in `lines` instead. */
  amount?: number;
  /** Listed under the action. */
  lines?: TurnActionLine[];
}

/** One action taken this turn, and how much of its limit is used: Segments built, or dollars borrowed or repaid. */
export interface TurnAction extends TurnActionLog {
  kind: TurnActionKind | FreeTurnActionKind;
  used?: number;
}

/** Whether an entry is one of the turn's two actions, not a Free Action. */
export function isCounted(action: TurnAction): boolean {
  return (TURN_ACTIONS as readonly string[]).includes(action.kind);
}

/**
 * The turn's actions after taking `kind`. Some actions can be recorded in parts: every delivery
 * belongs to the turn's one Run Trains, and track bought or money borrowed or repaid in several goes
 * is one action while the total stays within what one action allows. For those, pass `part`: how
 * much this go uses and the action's limit. A go that doesn't fit counts as another action.
 * An action done in parts is one entry, with its parts' amounts added up and their lines in order.
 */
export function withTurnAction(
  taken: readonly TurnAction[] = [],
  kind: TurnActionKind,
  part?: { used: number; limit: number },
  log: TurnActionLog = {}
): TurnAction[] {
  if (!part) return [...taken, { kind, ...log }];
  const index = taken.findIndex((a) => a.kind === kind && (a.used ?? 0) + part.used <= part.limit);
  if (index === -1) return [...taken, { kind, used: part.used, ...log }];
  return taken.map((a, i) => (i === index ? { ...a, used: (a.used ?? 0) + part.used, ...mergedLog(a, log) } : a));
}

function mergedLog(a: TurnActionLog, b: TurnActionLog): TurnActionLog {
  return {
    ...(b.amount !== undefined && { amount: (a.amount ?? 0) + b.amount }),
    ...(b.lines && { lines: [...(a.lines ?? []), ...b.lines] }),
  };
}

/** The turn's actions with `line` added under Run Trains; unchanged if no train has delivered this turn. */
export function withRunTrainsLine(taken: readonly TurnAction[] = [], line: TurnActionLine): TurnAction[] {
  return taken.map((a) => (a.kind === 'runTrains' ? { ...a, lines: [...(a.lines ?? []), line] } : a));
}

/**
 * Whether the player seems to have an action left for `kind`; if not, the app asks them to confirm
 * (useConfirmedMoves). After two actions only another delivery is left, and only if one of the two
 * was Run Trains. The app sees Run Trains only when it delivers.
 */
export function hasActionFor(taken: readonly TurnAction[] = [], kind: TurnActionKind): boolean {
  return taken.filter(isCounted).length < ACTIONS_PER_TURN || (kind === 'runTrains' && taken.some((a) => a.kind === 'runTrains'));
}
