/** The end of the game: play moves to game-end only when a round ends with a player at GAME_END_TIES. */
import { beforeEach, describe, expect, test } from 'vitest';
import { GAME_END_TIES } from '../rules/rulesData';
import { endTurn as endTurnMove, sellTrack } from './gameActions';
import { checkPhaseTransition } from './phaseManager';
import { useGameStore, type PlayerProps } from './gameStore';
import { railroadTieValue, type Contract } from '../Contract';
import { tiesSoFar } from '../utils/ties';
import { finalScore } from '../rules/finalScore';
import { endTurn } from './events';

const state = () => useGameStore.getState();

/** Fulfilled contracts for `playerID` worth exactly `ties` (cotton to Seattle, plus 1-tie deliveries to make it up). */
function deliveries(playerID: string, ties: number): Contract[] {
  const big = { commodity: 'cotton', destinationKey: 'Seattle' };
  const small = { commodity: 'coal', destinationKey: 'Pittsburgh' };
  expect(railroadTieValue(small)).toBe(1);
  const n = Math.floor(ties / railroadTieValue(big));
  return Array.from({ length: n + (ties - n * railroadTieValue(big)) }, (_, i) => ({
    ...(i < n ? big : small),
    id: `${playerID}-${i}`,
    type: 'private',
    fulfilled: true,
    playerID,
    creationTime: 0,
    turnsHeld: 0,
  })) as Contract[];
}

/** Two players in play, player 0 to move first in the round; player 1 has delivered `ties` contract ties. */
function setUp(ties: number) {
  state().resetState(2);
  useGameStore.setState((s) => ({
    G: {
      ...s.G,
      contracts: deliveries('1', ties),
      players: s.G.players.map(([id, p]) => [id, { ...p, activeCities: ['Boston'] } as PlayerProps]),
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

  /** Ends round 12, which charges debt service, with both players owing $3,000 they don't have. */
  const endRoundBroke = () => {
    useGameStore.setState((s) => ({
      G: { ...s.G, players: s.G.players.map(([id, p]) => [id, { ...p, cash: 0, debt: 30000, track: [] }]) },
      ctx: { ...s.ctx, round: 12 },
    }));
    endTurn();
    endTurn();
  };

  test('after a bankruptcy in the final round, the game ends once the track is sold', () => {
    setUp(GAME_END_TIES + 5);
    endRoundBroke();
    expect(state().ctx.phase).toBe('bankruptcy');
    expect(state().G.gameEndReached).toBe(true);
    expect(sellTrack('0', [])).toBe(true);
    expect(state().ctx.phase).toBe('bankruptcy');
    expect(sellTrack('1', [])).toBe(true);
    expect(state().ctx.phase).toBe('game-end');
    const player = state().G.players[1][1];
    expect(player).toMatchObject({ cash: 2000, debt: 35000, bankruptcies: 1 });
    expect(finalScore(state().G.contracts, '1', player).total).toBe(GAME_END_TIES);
  });

  test('a bankruptcy that takes a player back under the ties that end the game puts off the end', () => {
    setUp(GAME_END_TIES + 1);
    endRoundBroke();
    expect(tiesSoFar(state().G, '1')).toBe(GAME_END_TIES - 4);
    expect(state().G.gameEndReached).toBeUndefined();
    sellTrack('0', []);
    sellTrack('1', []);
    expect(state().ctx).toMatchObject({ phase: 'play', round: 13, currentPlayer: '0' });
  });

  test('acquisition ties do not count toward the end', () => {
    setUp(GAME_END_TIES - 1);
    useGameStore.setState((s) => ({
      G: { ...s.G, players: s.G.players.map(([id, p]) => [id, { ...p, railroadsAcquired: 10 }]) },
    }));
    endTurn();
    endTurn();
    expect(state().ctx.phase).toBe('play');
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
    useGameStore.setState((s) => ({ G: { ...s.G, contracts: [...s.G.contracts, ...deliveries('0', GAME_END_TIES)] } }));
    expect(tiesSoFar(state().G, '0')).toBe(GAME_END_TIES);
    expect(checkPhaseTransition(state().G, state().ctx, { persist: false })).toBe(false);
    expect(state().ctx.phase).toBe('play');
    endTurn();
    expect(state().ctx.phase).toBe('play');
    endTurn();
    expect(state().ctx.phase).toBe('game-end');
  });

  test('no turn moves are allowed once the game has ended', () => {
    setUp(GAME_END_TIES);
    endTurn();
    endTurn();
    const before = state().ctx;
    endTurnMove();
    expect(state().ctx).toEqual(before);
  });
});
