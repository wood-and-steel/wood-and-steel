import React from 'react';
import { routes } from '../data';

/** A Segment in a plan, with what the plan needs to say how the board has changed since. */
export interface PlannedSegment {
  /** Its route key. */
  key: string;
  /** What it cost when it was added. */
  price: number;
  /** The city the player was building to, for finding another route there. */
  destination: string;
}

export interface TrackPlan {
  /** The Segments the player plans to buy; never ones they already have. */
  segments: readonly PlannedSegment[];
  setSegments: (segments: readonly PlannedSegment[]) => void;
}

const NOTHING: readonly PlannedSegment[] = [];
const planKey = (gameCode: string, playerID: string) => `woodAndSteel.trackPlan.${gameCode}.${playerID}`;

function isPlannedSegment(value: unknown): value is PlannedSegment {
  const s = value as Partial<PlannedSegment> | null;
  return (
    typeof s?.key === 'string' && routes.has(s.key) && typeof s.price === 'number' && typeof s.destination === 'string'
  );
}

function readPlan(key: string): readonly PlannedSegment[] {
  try {
    const saved: unknown = JSON.parse(window.localStorage.getItem(key) ?? '[]');
    return Array.isArray(saved) ? saved.filter(isPlannedSegment) : NOTHING;
  } catch {
    return NOTHING;
  }
}

function writePlan(key: string, segments: readonly PlannedSegment[]): void {
  try {
    if (segments.length > 0) window.localStorage.setItem(key, JSON.stringify(segments));
    else window.localStorage.removeItem(key);
  } catch {
    // Storage blocked: the plan lasts until the page reloads.
  }
}

/**
 * The track a player plans to buy (docs/TRACK_BUYING_PLAN.md), saved on this device per game and
 * player. It isn't game state: it's private, a player can plan off turn, and Undo must not wipe it.
 * It lasts until the player buys or discards it.
 *
 * Segments the player already has (`track`) are left out rather than deleted, so a plan
 * disappears when it's bought and comes back if the purchase is undone, along with anything planned
 * since. Once the turn (`turnKey`) is over nothing can be undone, and they're forgotten.
 */
export function useTrackPlan(
  gameCode: string,
  playerID: string,
  track: readonly string[] | undefined,
  turnKey: string
): TrackPlan {
  const owner = planKey(gameCode, playerID);
  const saved = React.useMemo(() => readPlan(owner), [owner]);
  const [edited, setEdited] = React.useState({ owner, segments: saved });
  // Another game's or player's plan isn't this one's.
  const all = edited.owner === owner ? edited.segments : saved;

  const save = React.useCallback(
    (segments: readonly PlannedSegment[]) => {
      setEdited({ owner, segments });
      writePlan(owner, segments);
    },
    [owner]
  );
  // Whoever changes the plan sees only `segments`, so the hidden ones are kept here.
  const setSegments = React.useCallback(
    (segments: readonly PlannedSegment[]) =>
      save([...all.filter((s: PlannedSegment) => track?.includes(s.key)), ...segments]),
    [all, track, save]
  );
  const segments = React.useMemo(() => all.filter((s: PlannedSegment) => !track?.includes(s.key)), [all, track]);

  const turn = React.useRef({ owner, turnKey });
  React.useEffect(() => {
    const last = turn.current;
    turn.current = { owner, turnKey };
    if (last.owner === owner && last.turnKey !== turnKey && segments.length < all.length) save(segments);
  }, [owner, turnKey, segments, all, save]);

  return React.useMemo(() => ({ segments, setSegments }), [segments, setSegments]);
}
