import React from 'react';

export interface TrackPlan {
  /** The Segments the player plans to buy, as route keys. */
  segments: readonly string[];
  setSegments: (segments: readonly string[]) => void;
}

const NOTHING: readonly string[] = [];

/**
 * The track a player plans to buy (docs/TRACK_BUYING_PLAN.md). It isn't game state: it's private,
 * survives closing the sheet, loans, Undo and End Turn, and lasts until the player buys or
 * discards it. For now it's kept in memory only, so reloading the page loses it.
 */
export function useTrackPlan(gameCode: string, playerID: string): TrackPlan {
  const owner = `${gameCode}|${playerID}`;
  const [plan, setPlan] = React.useState({ owner, segments: NOTHING });
  const setSegments = React.useCallback((segments: readonly string[]) => setPlan({ owner, segments }), [owner]);
  // Another game's or player's plan isn't this one's.
  const segments = plan.owner === owner ? plan.segments : NOTHING;
  return React.useMemo(() => ({ segments, setSegments }), [segments, setSegments]);
}
