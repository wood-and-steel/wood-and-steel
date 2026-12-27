import { startingPlayerBoard } from '../stores/playerDefaults';
import type { GameState } from '../stores/gameStore';
import { recordsTrack, shownTrack } from './recordedTrack';

/** Players in order, each with recorded track or undefined for a game that doesn't record it. */
function game(...tracks: (string[] | undefined)[]): Pick<GameState, 'players'> {
  return {
    players: tracks.map((track, i) => [
      String(i),
      { ...startingPlayerBoard(), name: `P${i}`, activeCities: [], hubCity: null, regionalOffice: null, ...(track && { track }) },
    ]),
  };
}

describe('recordsTrack', () => {
  it('goes by whether players have track, even an empty one', () => {
    expect(recordsTrack(game([], []))).toBe(true);
    expect(recordsTrack(game(undefined, undefined))).toBe(false);
    expect(recordsTrack(game())).toBe(false);
  });
});

describe('shownTrack', () => {
  it('is the drawn track, untouched, in a game that does not record track', () => {
    const drawn = { 'Boston-New York': ['1', '0'] };
    expect(shownTrack(drawn, game(undefined, undefined))).toBe(drawn);
  });

  it("is each player's recorded track, with owners who share a segment in player order", () => {
    const G = game(['Charleston-Savannah', 'Boston-New York'], ['Boston-New York', 'Boston-Portland ME']);
    expect(shownTrack({}, G)).toEqual({
      'Charleston-Savannah': ['0'],
      'Boston-New York': ['0', '1'],
      'Boston-Portland ME': ['1'],
    });
  });

  it('ignores what the board has stored: extra, missing and differently ordered track', () => {
    const drawn = { 'Boston-New York': ['1', '0'], 'New York-Philadelphia': ['0'], 'Chicago-Detroit': ['1'] };
    const before = structuredClone(drawn);
    expect(shownTrack(drawn, game(['Boston-New York', 'Cleveland-New York'], ['Boston-New York']))).toEqual({
      'Boston-New York': ['0', '1'],
      'Cleveland-New York': ['0'],
    });
    expect(drawn).toEqual(before);
  });

  it('shows every owner, though the board itself stores at most four', () => {
    const shared = ['Boston-New York'];
    expect(shownTrack({}, game(shared, shared, shared, shared, shared))['Boston-New York']).toHaveLength(5);
  });

  it('keeps drawn track for a player with none recorded', () => {
    const drawn = { 'Boston-New York': ['0', '1'], 'Chicago-Detroit': ['1'] };
    expect(shownTrack(drawn, game(['Boston-New York'], undefined))).toEqual({
      'Boston-New York': ['1', '0'],
      'Chicago-Detroit': ['1'],
    });
  });
});
