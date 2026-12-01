/** The end of the game: play moves to game-end only when a round ends with a player at GAME_END_TIES. */
import { beforeEach, describe, expect, test } from 'vitest';
import { GAME_END_TIES } from '../rules/rulesData';
import { endTurn as endTurnMove } from './gameActions';
import { checkPhaseTransition } from './phaseManager';
import { useGameStore, type PlayerProps } from './gameStore';
import { endTurn } from './events';

const state = () => useGameStore.getState();

/** Two players in play, player 0 to move first in the round; `ties` gives player 1 acquisition ties. */
function setUp(ties: number) {
  state().resetState(2);
  useGameStore.setState((s) => ({
    G: {
      ...s.G,
      players: s.G.players.map(([id, p]) => [
        id,
        { ...p, activeCities: ['Boston'], railroadsAcquired: id === '1' ? ties : 0 } as PlayerProps,
      ]),
    },
    ctx: { ...s.ctx, phase: 'play', currentPlayer: '0', playOrder: ['0', '1'], playOrderPos: 0, round: 3 },
  }));
}

beforeEach(() => setUp(0));

describe('game end', () => {
  test('waits for the round to end, then moves to game-end', () => {
    setUp(GAME_END_TIES);
    endTurn(); // player 0's turn: the round isn't over
    expect(state().ctx.phase).toBe('play');
    expect(state().ctx.currentPlayer).toBe('1');
    endTurn(); // player 1 ends the round
    expect(state().ctx.phase).toBe('game-end');
    expect(state().G.gameEndReached).toBe(true);
    expect(state().turnStartSnapshot).toBeNull();
  });

  test('a round that ends below GAME_END_TIES goes on', () => {
    setUp(GAME_END_TIES - 1);
    endTurn();
    endTurn();
    expect(state().ctx.phase).toBe('play');
    expect(state().G.gameEndReached).toBeUndefined();
  });

  test('reaching GAME_END_TIES mid-turn does not end the game before the round does', () => {
    setUp(GAME_END_TIES - 1);
    // Player 0, first in the round, reaches the count on their turn; moves check for a transition.
    useGameStore.setState((s) => ({
      G: { ...s.G, players: s.G.players.map(([id, p]) => [id, id === '0' ? { ...p, railroadsAcquired: GAME_END_TIES } : p]) },
    }));
    expect(checkPhaseTransition(state().G, state().ctx, { persist: false })).toBe(false);
    expect(state().ctx.phase).toBe('play');
    endTurn();
    expect(state().ctx.phase).toBe('play');
    endTurn();
    expect(state().ctx.phase).toBe('game-end');
  });

  test('no moves are allowed once the game has ended', () => {
    setUp(GAME_END_TIES);
    endTurn();
    endTurn();
    const before = state().ctx;
    endTurnMove();
    expect(state().ctx).toEqual(before);
  });
});
