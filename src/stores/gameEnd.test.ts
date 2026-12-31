/** The end of the game: play moves to game-end only when a round ends with a player at GAME_END_TIES. */
import { beforeEach, describe, expect, test } from 'vitest';
import { GAME_END_TIES } from '../rules/rulesData';
import { endTurn as endTurnMove, setWestCoastFirst } from './gameActions';
import { checkPhaseTransition } from './phaseManager';
import { useGameStore, type PlayerProps } from './gameStore';
import { railroadTieValue, type Contract } from '../Contract';
import { contractTies } from '../utils/ties';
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

  test('the final round charges debt service too, and a loan it forces costs ties in the final score', () => {
    setUp(GAME_END_TIES);
    useGameStore.setState((s) => ({
      G: { ...s.G, players: s.G.players.map(([id, p]) => [id, { ...p, cash: 0, debt: 30000 }]) },
      ctx: { ...s.ctx, round: 12 },
    }));
    endTurn();
    endTurn();
    expect(state().ctx.phase).toBe('game-end');
    const player = state().G.players[1][1];
    expect(player).toMatchObject({ cash: 2000, debt: 35000, automaticLoans: 1 });
    expect(finalScore(state().G.contracts, '1', player).total).toBe(GAME_END_TIES - 2);
    expect(contractTies(state().G.contracts, '1')).toBe(GAME_END_TIES);
  });

  test('ties lost to automatic loans do not put off the end', () => {
    setUp(GAME_END_TIES);
    useGameStore.setState((s) => ({ G: { ...s.G, players: s.G.players.map(([id, p]) => [id, { ...p, automaticLoans: 3 }]) } }));
    endTurn();
    endTurn();
    expect(state().ctx.phase).toBe('game-end');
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
    expect(contractTies(state().G.contracts, '0')).toBe(GAME_END_TIES);
    expect(checkPhaseTransition(state().G, state().ctx, { persist: false })).toBe(false);
    expect(state().ctx.phase).toBe('play');
    endTurn();
    expect(state().ctx.phase).toBe('play');
    endTurn();
    expect(state().ctx.phase).toBe('game-end');
  });

  test('at game end, any player can say who reached the West Coast first, and change it', () => {
    expect(setWestCoastFirst('1')).toBe(false); // not before the game ends
    setUp(GAME_END_TIES);
    endTurn();
    endTurn();
    expect(state().G.westCoastFirst).toBeUndefined();
    expect(setWestCoastFirst('1')).toBe(true);
    expect(state().G.westCoastFirst).toBe('1');
    expect(setWestCoastFirst(null)).toBe(true);
    expect(state().G.westCoastFirst).toBeNull();
    expect(setWestCoastFirst('9')).toBe(false);
    expect(state().G.westCoastFirst).toBeNull();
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
