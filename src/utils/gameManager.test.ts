/**
 * gameManager tests: saves after moves, turns and phase changes, new game metadata,
 * BYOD seats (join, order, colors, removal), bot seats, and save conflicts between devices.
 */

import { vi, describe, test, expect, beforeAll, beforeEach } from 'vitest';
import {
  saveGameState,
  loadGameState,
  createNewGame,
  getCachedLastModified,
  onSaveConflict,
  onSaveMerged,
  updateLastModifiedCache,
  getCurrentGameCode,
  gameExists,
  SeatAssignmentError,
  getGameMetadata,
  updateGameMetadata,
  assignPlayerSeat,
  updatePlayerName,
  isHost,
  getNumPlayersJoined,
  allPlayersJoined,
  assignPlayerIDs,
  getDevicePlayerID,
  getDeviceSeat,
  getPlayerSeats,
  addBotSeat,
  removeBotSeat,
  isBotSeat,
  BOT_SEAT_PREFIX,
  orderedSeatKeys,
  seatColors,
  setSeatOrder,
  removePlayerSeat,
  chooseSeatColor,
  getListedPlayerNames,
} from './gameManager';
import { PLAYER_AVATAR_COLORS } from './playerAvatar';
import type { GameMetadata } from './gameManager';
import { useGameStore, type GameContext, type GameState, type PlayerProps } from '../stores/gameStore';
import {
  generateStartingContract,
  generatePrivateContract,
  claimHubCity,
  claimRegionalOffice,
} from '../stores/gameActions';
import { endTurn as endTurnEvent } from '../stores/events';
import { checkPhaseTransition } from '../stores/phaseManager';
import { setStorageAdapter } from './storage';
import { MemoryStorageAdapter } from './storage/memoryStorageAdapter.testHelper';
import { newPlayerProps, startingPlayerBoard } from '../stores/playerDefaults';

const TEST_HOST_DEVICE = 'test-host-device';
const memoryAdapter = new MemoryStorageAdapter();

beforeAll(() => {
  setStorageAdapter(memoryAdapter);
});

beforeEach(() => {
  localStorage.clear();
  memoryAdapter.clear();
  useGameStore.getState().resetState();
  vi.clearAllMocks();
});

describe('gameManager', () => {
  describe('1. Moves save the state they produce', () => {
    test('generateStartingContract saves only the state after the turn advances', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
      const saveSpy = vi.spyOn(memoryAdapter, 'saveGame');
      saveSpy.mockClear();

      generateStartingContract(['New York', 'Philadelphia']);
      await new Promise((resolve) => setTimeout(resolve, 0));

      // Two async saves could land out of order, leaving the cities chosen but the turn unchanged.
      const savedCtxs = saveSpy.mock.calls.map((call) => call[1] as unknown as { ctx: GameContext });
      expect(savedCtxs.length).toBeGreaterThan(0);
      for (const { ctx } of savedCtxs) expect(ctx.currentPlayer).toBe('1');
      const saved = await loadGameState(gameCode);
      expect(saved!.ctx.currentPlayer).toBe('1');
      saveSpy.mockRestore();
    });

    test('the last setup player’s cities save only the state after the turn advances into play', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
      generateStartingContract(['New York', 'Philadelphia']);
      await new Promise((resolve) => setTimeout(resolve, 0));
      const saveSpy = vi.spyOn(memoryAdapter, 'saveGame');
      saveSpy.mockClear();

      generateStartingContract(['Boston', 'Portland ME']);
      await new Promise((resolve) => setTimeout(resolve, 0));

      const { ctx: finalCtx } = useGameStore.getState();
      expect(finalCtx.phase).toBe('play');
      const savedCtxs = saveSpy.mock.calls.map((call) => (call[1] as unknown as { ctx: GameContext }).ctx);
      expect(savedCtxs.length).toBeGreaterThan(0);
      for (const ctx of savedCtxs) {
        expect(ctx.phase).toBe('play');
        expect(ctx.currentPlayer).toBe(finalCtx.currentPlayer);
        expect(ctx.turn).toBe(finalCtx.turn);
      }
      const saved = await loadGameState(gameCode);
      expect(saved!.ctx.currentPlayer).toBe(finalCtx.currentPlayer);
      saveSpy.mockRestore();
    });

    test('generatePrivateContract adds a contract and saves it', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      useGameStore.setState({
        G: {
          ...useGameStore.getState().G,
          players: [
            ['0', { ...startingPlayerBoard(), name: 'Player 0', activeCities: ['New York', 'Philadelphia'], hubCity: null, regionalOffice: null }],
            ['1', { ...startingPlayerBoard(), name: 'Player 1', activeCities: [] as string[], hubCity: null, regionalOffice: null }],
          ],
        },
        ctx: {
          ...useGameStore.getState().ctx,
          phase: 'play',
          currentPlayer: '0',
        },
      });
      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      const { G: initialG } = useGameStore.getState();
      const initialContractCount = initialG.contracts.length;

      generatePrivateContract();

      const savedState = await loadGameState(gameCode);
      expect(savedState != null).toBe(true);
      expect(savedState!.G.contracts.length).toBe(initialContractCount + 1);
    });

    test('claimHubCity sets the hub, makes it active, and saves it', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      useGameStore.setState({
        G: {
          ...useGameStore.getState().G,
          players: [
            ['0', { ...startingPlayerBoard(), name: 'Player 0', activeCities: ['New York', 'Philadelphia'], hubCity: null, regionalOffice: null }],
            ['1', { ...startingPlayerBoard(), name: 'Player 1', activeCities: [] as string[], hubCity: null, regionalOffice: null }],
          ],
        },
        ctx: {
          ...useGameStore.getState().ctx,
          phase: 'play',
          currentPlayer: '0',
        },
      });
      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      claimHubCity('Chicago');

      const savedState = await loadGameState(gameCode);
      expect(savedState != null).toBe(true);
      const player0 = savedState!.G.players.find(([id]) => id === '0');
      expect(player0).toBeDefined();
      expect(player0![1].hubCity).toBe('Chicago');
      expect(savedState!.G.players[0][1].activeCities).toContain('Chicago');
    });

    test('second player cannot claim hub city already claimed by another player', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      useGameStore.setState({
        G: {
          ...useGameStore.getState().G,
          players: [
            ['0', { ...startingPlayerBoard(), name: 'Player 0', activeCities: ['New York', 'Chicago'], hubCity: 'Chicago' as const, regionalOffice: null }],
            ['1', { ...startingPlayerBoard(), name: 'Player 1', activeCities: ['Philadelphia'], hubCity: null, regionalOffice: null }],
          ],
        },
        ctx: {
          ...useGameStore.getState().ctx,
          phase: 'play',
          currentPlayer: '1',
        },
      });
      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      claimHubCity('Chicago'); // Player 1 tries to claim Chicago (already hub of Player 0)

      const savedState = await loadGameState(gameCode);
      expect(savedState != null).toBe(true);
      const player1 = savedState!.G.players.find(([id]) => id === '1');
      expect(player1).toBeDefined();
      expect(player1![1].hubCity).toBeNull();
      const player0 = savedState!.G.players.find(([id]) => id === '0');
      expect(player0![1].hubCity).toBe('Chicago');
    });

    test('claimRegionalOffice sets the office and saves it', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      useGameStore.setState({
        G: {
          ...useGameStore.getState().G,
          players: [
            ['0', { ...startingPlayerBoard(), name: 'Player 0', activeCities: ['New York'], hubCity: null, regionalOffice: null }],
            ['1', { ...startingPlayerBoard(), name: 'Player 1', activeCities: [] as string[], hubCity: null, regionalOffice: null }],
          ],
        },
        ctx: {
          ...useGameStore.getState().ctx,
          phase: 'play',
          currentPlayer: '0',
        },
      });
      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      claimRegionalOffice('NW');

      const savedState = await loadGameState(gameCode);
      expect(savedState != null).toBe(true);
      const player0 = savedState!.G.players.find(([id]) => id === '0');
      expect(player0).toBeDefined();
      expect(player0![1].regionalOffice).toBe('NW');
    });

    test('second player cannot claim same regional office', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      useGameStore.setState({
        G: {
          ...useGameStore.getState().G,
          players: [
            ['0', { ...startingPlayerBoard(), name: 'Player 0', activeCities: ['New York'], hubCity: null, regionalOffice: 'NW' as const }],
            ['1', { ...startingPlayerBoard(), name: 'Player 1', activeCities: [] as string[], hubCity: null, regionalOffice: null }],
          ],
        },
        ctx: {
          ...useGameStore.getState().ctx,
          phase: 'play',
          currentPlayer: '1',
        },
      });
      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      claimRegionalOffice('NW'); // Player 1 tries to claim NW (already claimed by Player 0)

      const savedState = await loadGameState(gameCode);
      expect(savedState != null).toBe(true);
      const player1 = savedState!.G.players.find(([id]) => id === '1');
      expect(player1).toBeDefined();
      expect(player1![1].regionalOffice).toBeNull();
    });
  });

  describe('2. Ending a turn saves the next turn', () => {
    test('state persists after turn wraps to new round', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      useGameStore.setState({
        ctx: {
          ...useGameStore.getState().ctx,
          currentPlayer: '1',
          playOrderPos: 1,
          turn: 5,
        },
      });
      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      const initialTurn = useGameStore.getState().ctx.turn;

      endTurnEvent();

      const savedState = await loadGameState(gameCode);
      expect(savedState != null).toBe(true);

      expect(savedState!.ctx.turn).toBe(initialTurn + 1);
      expect(savedState!.ctx.currentPlayer).toBe('0');
      expect(savedState!.ctx.playOrderPos).toBe(0);
    });
  });

  describe('3. A phase change saves the new phase', () => {
    test('state persists after phase transition from setup to play', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      useGameStore.setState({
        G: {
          ...useGameStore.getState().G,
          contracts: [
            {
              id: 'c1',
              destinationKey: 'New York',
              commodity: 'coal',
              type: 'private',
              playerID: '0',
              fulfilled: false,
              creationTime: 0,
              turnsHeld: null,
            },
            {
              id: 'c2',
              destinationKey: 'Chicago',
              commodity: 'wood',
              type: 'private',
              playerID: '1',
              fulfilled: false,
              creationTime: 0,
              turnsHeld: null,
            },
          ],
        },
        ctx: {
          ...useGameStore.getState().ctx,
          phase: 'setup',
          currentPlayer: '1',
          playOrderPos: 1,
        },
      });
      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      const transitioned = checkPhaseTransition(
        useGameStore.getState().G,
        useGameStore.getState().ctx
      );

      expect(transitioned).toBe(true);

      const savedState = await loadGameState(gameCode);
      expect(savedState != null).toBe(true);
      expect(savedState!.ctx.phase).toBe('play');
    });
  });

  describe('4. Edge cases and error handling', () => {
    test('handles loading non-existent game gracefully', async () => {
      const nonExistentCode = 'XXXX';
      const state = await loadGameState(nonExistentCode);
      expect(state).toBeNull();
    });

    test('handles invalid game code format', async () => {
      const invalidCode = 'invalid';
      const result = await saveGameState(
        invalidCode,
        {} as Parameters<typeof saveGameState>[1],
        {} as Parameters<typeof saveGameState>[2]
      );
      expect(result).toBe(false);
    });

    test('handles corrupted state data gracefully', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      memoryAdapter.setRawState(gameCode, { G: 'invalid', ctx: 'invalid' });

      const loadedState = await loadGameState(gameCode);
      expect(loadedState).toBeNull();
    });

    test('state serialization filters internal properties', async () => {
      const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

      useGameStore.setState({
        ctx: {
          ...useGameStore.getState().ctx,
          _internalProp: 'should not be saved',
        } as GameContext & { _internalProp?: string },
      });
      await saveGameState(gameCode, useGameStore.getState().G, useGameStore.getState().ctx);

      const reloadedState = await loadGameState(gameCode);
      expect(reloadedState!.ctx.phase).toBe(useGameStore.getState().ctx.phase);
      expect(reloadedState!.ctx).not.toHaveProperty('_internalProp');
    });
  });

  describe('5. New game metadata', () => {
    test('createNewGame records the host seat and byod mode', async () => {
      const gameCode = await createNewGame({ hostDeviceId: 'host-1', hostPlayerName: ' Ada ' });

      expect(await gameExists(gameCode)).toBe(true);

      const metadata = (await getGameMetadata(gameCode)) as GameMetadata | null;
      expect(metadata).toBeDefined();
      expect(metadata!.gameMode).toBe('byod');
      expect(metadata!.hostDeviceId).toBe('host-1');
      // The state's version comes from the server, not the device's clock in the metadata.
      expect(metadata!.lastModified).toBeUndefined();
      expect(getCachedLastModified(gameCode)).toBe(await memoryAdapter.getLastModified(gameCode));
      expect(metadata!.playerSeats!['host-1'].playerName).toBe('Ada');
    });

    test('createNewGame defaults the host name to Host', async () => {
      const gameCode = await createNewGame({ hostDeviceId: 'host-1' });
      const metadata = (await getGameMetadata(gameCode)) as GameMetadata | null;
      expect(metadata!.playerSeats!['host-1'].playerName).toBe('Host');
    });

    test('createNewGame requires hostDeviceId', async () => {
      await expect(createNewGame({ hostDeviceId: '' })).rejects.toThrow(
        'New games require a hostDeviceId'
      );
    });

    test('new games start in waiting_for_players and become the current game', async () => {
      const gameCode = await createNewGame({ hostDeviceId: 'host-1', numPlayers: 4 });
      const state = await loadGameState(gameCode);
      expect(state!.ctx.phase).toBe('waiting_for_players');
      expect(state!.ctx.numPlayers).toBe(4);
      expect(getCurrentGameCode()).toBe(gameCode);
    });
  });

  describe('6. BYOD Player Seat Assignment', () => {
    const testDeviceId = 'test-device-uuid-1234';
    const testDeviceId2 = 'test-device-uuid-5678';
    const testDeviceId3 = 'test-device-uuid-9999';

    describe('getGameMetadata and updateGameMetadata', () => {
      test('getGameMetadata returns null for non-existent game', async () => {
        const metadata = await getGameMetadata('XXXXX');
        expect(metadata).toBeNull();
      });

      test('getGameMetadata returns metadata for existing game', async () => {
        const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
        const metadata = await getGameMetadata(gameCode);
        expect(metadata).toBeDefined();
        expect(metadata!.gameMode).toBe('byod');
      });

      test('updateGameMetadata merges with existing metadata', async () => {
        const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        const result = await updateGameMetadata(gameCode, { customField: 'test' });
        expect(result).toBe(true);

        const metadata = (await getGameMetadata(gameCode)) as (GameMetadata & {
          customField?: string;
        }) | null;
        expect(metadata).toBeDefined();
        expect(metadata!.customField).toBe('test');
        expect(metadata!.gameMode).toBe('byod');
      });

      test('updateGameMetadata returns false for non-existent game', async () => {
        const result = await updateGameMetadata('XXXXX', { test: true });
        expect(result).toBe(false);
      });
    });

    describe('assignPlayerSeat', () => {
      let gameCode: string;

      beforeEach(async () => {
        gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        await updateGameMetadata(gameCode, {
          gameMode: 'byod',
          hostDeviceId: testDeviceId,
          playerSeats: {
            [testDeviceId]: {
              joinedAt: new Date().toISOString(),
              playerName: 'Host Player',
            },
          },
          lastModified: new Date().toISOString(),
        });
      });

      test('assigns seat to new device', async () => {
        const result = await assignPlayerSeat(gameCode, testDeviceId2);

        expect(result.success).toBe(true);
        expect(result.seat).toBeDefined();
        expect(result.seat!.joinedAt).toBeDefined();
        expect(result.seat!.playerName).toBe('Guest 1');

        const metadata = (await getGameMetadata(gameCode)) as GameMetadata | null;
        const seats = metadata!.playerSeats ?? {};
        expect(seats[testDeviceId2]).toBeDefined();
      });

      test('assigns "Guest" without number for 2-player game', async () => {
        const twoPlayerCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        await updateGameMetadata(twoPlayerCode, {
          gameMode: 'byod',
          hostDeviceId: testDeviceId,
          playerSeats: {
            [testDeviceId]: {
              joinedAt: new Date().toISOString(),
              playerName: 'Host',
            },
          },
          lastModified: new Date().toISOString(),
        });

        const state = await loadGameState(twoPlayerCode);
        state!.ctx.numPlayers = 2;
        await saveGameState(twoPlayerCode, state!.G, state!.ctx);

        const result = await assignPlayerSeat(twoPlayerCode, testDeviceId2);

        expect(result.success).toBe(true);
        expect(result.seat!.playerName).toBe('Guest');
      });

      test('assigns sequential guest numbers for 3+ player games', async () => {
        const result1 = await assignPlayerSeat(gameCode, testDeviceId2);
        expect(result1.success).toBe(true);
        expect(result1.seat!.playerName).toBe('Guest 1');

        const result2 = await assignPlayerSeat(gameCode, testDeviceId3);
        expect(result2.success).toBe(true);
        expect(result2.seat!.playerName).toBe('Guest 2');
      });

      test('returns existing seat for reconnection', async () => {
        const result = await assignPlayerSeat(gameCode, testDeviceId);

        expect(result.success).toBe(true);
        expect(result.seat!.playerName).toBe('Host Player');
      });

      test('returns error for non-existent game', async () => {
        const result = await assignPlayerSeat('XXXXX', testDeviceId2);

        expect(result.success).toBe(false);
        expect(result.error).toBe(SeatAssignmentError.GAME_NOT_FOUND);
      });

      test('returns error for game with unsupported mode', async () => {
        const legacyCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
        await updateGameMetadata(legacyCode, { gameMode: 'legacy' });

        const result = await assignPlayerSeat(legacyCode, testDeviceId2);

        expect(result.success).toBe(false);
        expect(result.error).toBe(SeatAssignmentError.WRONG_GAME_MODE);
      });

      test('returns error when game is full', async () => {
        await assignPlayerSeat(gameCode, testDeviceId2);
        await assignPlayerSeat(gameCode, testDeviceId3);

        const result = await assignPlayerSeat(gameCode, 'fourth-device');

        expect(result.success).toBe(false);
        expect(result.error).toBe(SeatAssignmentError.GAME_FULL);
      });

      test('returns error when game has started', async () => {
        await assignPlayerSeat(gameCode, testDeviceId2);
        await assignPlayerSeat(gameCode, testDeviceId3);

        const metadata = (await getGameMetadata(gameCode)) as GameMetadata | null;
        expect(metadata).toBeDefined();
        expect(metadata!.playerSeats).toBeDefined();
        Object.keys(metadata!.playerSeats!).forEach((deviceId, index) => {
          metadata!.playerSeats![deviceId].playerID = String(index);
        });
        await updateGameMetadata(gameCode, { playerSeats: metadata!.playerSeats });

        const result = await assignPlayerSeat(gameCode, 'new-device');

        expect(result.success).toBe(false);
        expect(result.error).toBe(SeatAssignmentError.GAME_STARTED);
      });
    });

    describe('updatePlayerName', () => {
      let gameCode: string;

      beforeEach(async () => {
        gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        await updateGameMetadata(gameCode, {
          gameMode: 'byod',
          hostDeviceId: testDeviceId,
          playerSeats: {
            [testDeviceId]: {
              joinedAt: new Date().toISOString(),
              playerName: '',
            },
          },
          lastModified: new Date().toISOString(),
        });
      });

      test('updates player name successfully', async () => {
        const result = await updatePlayerName(gameCode, testDeviceId, 'Alice');

        expect(result.success).toBe(true);

        const metadata = (await getGameMetadata(gameCode)) as GameMetadata | null;
        expect(metadata!.playerSeats![testDeviceId].playerName).toBe('Alice');
      });

      test('returns error for device not in game', async () => {
        const result = await updatePlayerName(
          gameCode,
          'not-joined-device',
          'Bob');

        expect(result.success).toBe(false);
        expect(result.error).toBe(SeatAssignmentError.NOT_JOINED);
      });

      test('returns error for non-existent game', async () => {
        const result = await updatePlayerName('XXXXX', testDeviceId, 'Alice');

        expect(result.success).toBe(false);
        expect(result.error).toBe(SeatAssignmentError.GAME_NOT_FOUND);
      });
    });

    describe('isHost', () => {
      let gameCode: string;

      beforeEach(async () => {
        gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        await updateGameMetadata(gameCode, {
          gameMode: 'byod',
          hostDeviceId: testDeviceId,
          playerSeats: {},
          lastModified: new Date().toISOString(),
        });
      });

      test('returns true for host device', async () => {
        const result = await isHost(gameCode, testDeviceId);
        expect(result).toBe(true);
      });

      test('returns false for non-host device', async () => {
        const result = await isHost(gameCode, testDeviceId2);
        expect(result).toBe(false);
      });

      test('returns false for non-existent game', async () => {
        const result = await isHost('XXXXX', testDeviceId);
        expect(result).toBe(false);
      });
    });

    describe('getNumPlayersJoined and allPlayersJoined', () => {
      let gameCode: string;

      beforeEach(async () => {
        gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        await updateGameMetadata(gameCode, {
          gameMode: 'byod',
          hostDeviceId: testDeviceId,
          playerSeats: {
            [testDeviceId]: {
              joinedAt: new Date().toISOString(),
              playerName: 'Host',
            },
          },
          lastModified: new Date().toISOString(),
        });
      });

      test('getNumPlayersJoined returns correct counts', async () => {
        const counts = await getNumPlayersJoined(gameCode);

        expect(counts != null).toBe(true);
        expect(counts!.joined).toBe(1);
        expect(counts!.total).toBe(3);
      });

      test('allPlayersJoined returns false when not all joined', async () => {
        const result = await allPlayersJoined(gameCode);
        expect(result).toBe(false);
      });

      test('allPlayersJoined returns true when all joined', async () => {
        await assignPlayerSeat(gameCode, testDeviceId2);
        await assignPlayerSeat(gameCode, testDeviceId3);

        const result = await allPlayersJoined(gameCode);
        expect(result).toBe(true);
      });
    });

    describe('assignPlayerIDs', () => {
      let gameCode: string;

      beforeEach(async () => {
        gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        await updateGameMetadata(gameCode, {
          gameMode: 'byod',
          hostDeviceId: testDeviceId,
          playerSeats: {
            [testDeviceId]: {
              joinedAt: new Date().toISOString(),
              playerName: 'Host',
            },
            [testDeviceId2]: {
              joinedAt: new Date().toISOString(),
              playerName: 'Player 2',
            },
            [testDeviceId3]: {
              joinedAt: new Date().toISOString(),
              playerName: 'Player 3',
            },
          },
          lastModified: new Date().toISOString(),
        });
      });

      test('assigns playerIDs to all joined players', async () => {
        const result = await assignPlayerIDs(gameCode, testDeviceId);

        expect(result.success).toBe(true);
        expect(result.assignments).toBeDefined();

        const assignedIDs = Object.values(result.assignments!);
        expect(assignedIDs.length).toBe(3);
        expect(new Set(assignedIDs).size).toBe(3);
        expect(assignedIDs).toContain('0');
        expect(assignedIDs).toContain('1');
        expect(assignedIDs).toContain('2');

        const metadata = (await getGameMetadata(gameCode)) as GameMetadata | null;
        const seats = metadata!.playerSeats ?? {};
        Object.keys(seats).forEach((deviceId) => {
          expect(seats[deviceId].playerID).toBeDefined();
        });
      });

      test('returns error if caller is not host', async () => {
        const result = await assignPlayerIDs(gameCode, testDeviceId2);

        expect(result.success).toBe(false);
        expect(result.error).toBe(SeatAssignmentError.NOT_HOST);
      });

      test('returns error if not all players joined', async () => {
        const metadata = (await getGameMetadata(gameCode)) as GameMetadata | null;
        if (!metadata?.playerSeats) throw new Error('expected metadata');
        delete metadata.playerSeats[testDeviceId3];
        await updateGameMetadata(gameCode, { playerSeats: metadata.playerSeats });

        const result = await assignPlayerIDs(gameCode, testDeviceId);

        expect(result.success).toBe(false);
      });

      test('returns error if playerIDs already assigned', async () => {
        await assignPlayerIDs(gameCode, testDeviceId);

        const result = await assignPlayerIDs(gameCode, testDeviceId);

        expect(result.success).toBe(false);
        expect(result.error).toBe(SeatAssignmentError.GAME_STARTED);
      });
    });

    describe('getDevicePlayerID and getDeviceSeat', () => {
      let gameCode: string;

      beforeEach(async () => {
        gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        await updateGameMetadata(gameCode, {
          gameMode: 'byod',
          hostDeviceId: testDeviceId,
          playerSeats: {
            [testDeviceId]: {
              joinedAt: '2026-01-01T00:00:00.000Z',
              playerName: 'Host',
              playerID: '2',
            },
            [testDeviceId2]: {
              joinedAt: '2026-01-01T00:01:00.000Z',
              playerName: 'Player 2',
              playerID: '0',
            },
          },
          lastModified: new Date().toISOString(),
        });
      });

      test('getDevicePlayerID returns assigned playerID', async () => {
        const playerID = await getDevicePlayerID(gameCode, testDeviceId);
        expect(playerID).toBe('2');

        const playerID2 = await getDevicePlayerID(gameCode, testDeviceId2);
        expect(playerID2).toBe('0');
      });

      test('getDevicePlayerID returns null for device not in game', async () => {
        const playerID = await getDevicePlayerID(gameCode, 'not-joined');
        expect(playerID).toBeNull();
      });

      test('getDeviceSeat returns full seat information', async () => {
        const seat = await getDeviceSeat(gameCode, testDeviceId);

        expect(seat != null).toBe(true);
        expect(seat!.joinedAt).toBe('2026-01-01T00:00:00.000Z');
        expect(seat!.playerName).toBe('Host');
        expect(seat!.playerID).toBe('2');
      });

      test('getDeviceSeat returns null for device not in game', async () => {
        const seat = await getDeviceSeat(gameCode, 'not-joined');
        expect(seat).toBeNull();
      });
    });

    describe('getPlayerSeats', () => {
      let gameCode: string;

      beforeEach(async () => {
        gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

        await updateGameMetadata(gameCode, {
          gameMode: 'byod',
          hostDeviceId: testDeviceId,
          playerSeats: {
            [testDeviceId]: {
              joinedAt: '2026-01-01T00:00:00.000Z',
              playerName: 'Host',
            },
            [testDeviceId2]: {
              joinedAt: '2026-01-01T00:01:00.000Z',
              playerName: 'Player 2',
            },
          },
          lastModified: new Date().toISOString(),
        });
      });

      test('returns all player seats', async () => {
        const seats = await getPlayerSeats(gameCode);

        expect(seats != null).toBe(true);
        expect(Object.keys(seats!).length).toBe(2);
        expect(seats![testDeviceId]).toBeDefined();
        expect(seats![testDeviceId2]).toBeDefined();
      });

      test('returns empty object for game with no seats', async () => {
        const emptyCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
        await updateGameMetadata(emptyCode, { playerSeats: {} });

        const seats = await getPlayerSeats(emptyCode);
        expect(seats).toEqual({});
      });

      test('returns null for non-existent game', async () => {
        const seats = await getPlayerSeats('XXXXX');
        expect(seats).toBeNull();
      });
    });
  });
});

describe('9. Bot seats (playtest)', () => {
  const guestDevice = 'guest-device';
  let gameCode: string;

  beforeEach(async () => {
    gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE, numPlayers: 3 });
  });

  test('host adds a bot to an open seat', async () => {
    const result = await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Avery', strategy: 'builder' });

    expect(result.success).toBe(true);
    expect(result.seatKey!.startsWith(BOT_SEAT_PREFIX)).toBe(true);
    expect(result.seat).toMatchObject({ playerName: 'Avery 🤖', bot: { name: 'Avery', strategy: 'builder' } });

    const seats = await getPlayerSeats(gameCode);
    expect(seats![result.seatKey!]).toMatchObject({ playerName: 'Avery 🤖' });
    expect(isBotSeat(seats![result.seatKey!])).toBe(true);
    expect(isBotSeat(seats![TEST_HOST_DEVICE])).toBe(false);
  });

  test('only the host can add a bot', async () => {
    await assignPlayerSeat(gameCode, guestDevice);
    const result = await addBotSeat(gameCode, guestDevice, { name: 'Avery', strategy: 'builder' });
    expect(result).toEqual({ success: false, error: SeatAssignmentError.NOT_HOST });
  });

  test('rejects a bot without a name or strategy', async () => {
    const result = await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: ' ', strategy: 'builder' });
    expect(result).toEqual({ success: false, error: SeatAssignmentError.INVALID_BOT });
  });

  test('rejects a bot when every seat is filled', async () => {
    await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Avery', strategy: 'builder' });
    await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Sage', strategy: 'merchant' });
    const result = await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Quinn', strategy: 'express' });
    expect(result).toEqual({ success: false, error: SeatAssignmentError.GAME_FULL });
  });

  test('bots fill seats: humans cannot join a full game and all seats get playerIDs', async () => {
    await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Avery', strategy: 'builder' });
    await assignPlayerSeat(gameCode, guestDevice);

    expect(await allPlayersJoined(gameCode)).toBe(true);
    expect((await assignPlayerSeat(gameCode, 'late-device')).error).toBe(SeatAssignmentError.GAME_FULL);

    const started = await assignPlayerIDs(gameCode, TEST_HOST_DEVICE);
    expect(started.success).toBe(true);
    expect(Object.keys(started.assignments!)).toHaveLength(3);
    expect(new Set(Object.values(started.assignments!))).toEqual(new Set(['0', '1', '2']));
  });

  test('host removes a bot seat, which reopens it', async () => {
    const added = await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Avery', strategy: 'builder' });
    const result = await removeBotSeat(gameCode, TEST_HOST_DEVICE, added.seatKey!);

    expect(result).toEqual({ success: true });
    expect(Object.keys((await getPlayerSeats(gameCode))!)).toEqual([TEST_HOST_DEVICE]);
  });

  test('cannot remove a human seat or a missing seat', async () => {
    await assignPlayerSeat(gameCode, guestDevice);
    expect(await removeBotSeat(gameCode, TEST_HOST_DEVICE, guestDevice)).toEqual({
      success: false,
      error: SeatAssignmentError.NOT_A_BOT,
    });
    expect(await removeBotSeat(gameCode, TEST_HOST_DEVICE, `${BOT_SEAT_PREFIX}missing`)).toEqual({
      success: false,
      error: SeatAssignmentError.NOT_JOINED,
    });
  });

  test('only the host can remove a bot', async () => {
    const added = await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Avery', strategy: 'builder' });
    await assignPlayerSeat(gameCode, guestDevice);
    expect(await removeBotSeat(gameCode, guestDevice, added.seatKey!)).toEqual({
      success: false,
      error: SeatAssignmentError.NOT_HOST,
    });
  });

  test('bots cannot be added or removed after the game starts', async () => {
    const added = await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Avery', strategy: 'builder' });
    await assignPlayerSeat(gameCode, guestDevice);
    await assignPlayerIDs(gameCode, TEST_HOST_DEVICE);

    expect((await removeBotSeat(gameCode, TEST_HOST_DEVICE, added.seatKey!)).error).toBe(
      SeatAssignmentError.GAME_STARTED
    );
    // Make room so the only failure reason is that the game started
    const seats = (await getPlayerSeats(gameCode))!;
    delete seats[guestDevice];
    await updateGameMetadata(gameCode, { playerSeats: seats });
    expect(
      (await addBotSeat(gameCode, TEST_HOST_DEVICE, { name: 'Sage', strategy: 'merchant' })).error
    ).toBe(SeatAssignmentError.GAME_STARTED);
  });

  test('returns GAME_NOT_FOUND for an unknown game', async () => {
    const result = await addBotSeat('XXXXX', TEST_HOST_DEVICE, { name: 'Avery', strategy: 'builder' });
    expect(result).toEqual({ success: false, error: SeatAssignmentError.GAME_NOT_FOUND });
  });
});

describe('10. Saves and metadata changes from several devices', () => {
  test('saves made back to back all land, in order', async () => {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
    const { G, ctx } = (await loadGameState(gameCode))!;

    // Not awaited one by one: moves save in the background, so the next save starts before the last lands.
    const results = await Promise.all([1, 2, 3].map((turn) => saveGameState(gameCode, G, { ...ctx, turn })));

    expect(results).toEqual([true, true, true]);
    expect((await loadGameState(gameCode))!.ctx.turn).toBe(3);
  });

  test('a save based on an old version does not overwrite a newer save, and listeners get the stored state', async () => {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
    const { G, ctx } = (await loadGameState(gameCode))!;
    const listener = vi.fn();
    const stop = onSaveConflict(listener);

    // Another device saves turn 7 first.
    const other = await memoryAdapter.saveGame(gameCode, { G, ctx: { ...ctx, turn: 7 } } as never, getCachedLastModified(gameCode));
    expect(other.success).toBe(true);

    expect(await saveGameState(gameCode, G, { ...ctx, turn: 1 })).toBe(false);
    stop();

    expect((await loadGameState(gameCode))!.ctx.turn).toBe(7);
    expect(listener).toHaveBeenCalledTimes(1);
    const [code, state, lastModified] = listener.mock.calls[0];
    expect(code).toBe(gameCode);
    expect(state.ctx.turn).toBe(7);
    expect(lastModified).toBe(other.lastModified);
  });

  test('when a queued save is refused, later saves from the same state are dropped instead of overwriting the winner', async () => {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
    const { G, ctx } = (await loadGameState(gameCode))!;
    // Catch up the way App does: put the stored state in place and record its version.
    const stop = onSaveConflict((code, _state, lastModified) => updateLastModifiedCache(code, lastModified));

    // Another device saves turn 7 first.
    await memoryAdapter.saveGame(gameCode, { G, ctx: { ...ctx, turn: 7 } } as never, getCachedLastModified(gameCode));

    // Two moves on this device, both made from the old state, queue before the first is refused.
    const results = await Promise.all([
      saveGameState(gameCode, G, { ...ctx, turn: 1 }),
      saveGameState(gameCode, G, { ...ctx, turn: 2 }),
    ]);
    stop();

    expect(results).toEqual([false, false]);
    expect((await loadGameState(gameCode))!.ctx.turn).toBe(7);
  });

  test('a save made after catching up with another device lands', async () => {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
    const { G, ctx } = (await loadGameState(gameCode))!;
    const stop = onSaveConflict((code, _state, lastModified) => updateLastModifiedCache(code, lastModified));

    await memoryAdapter.saveGame(gameCode, { G, ctx: { ...ctx, turn: 7 } } as never, getCachedLastModified(gameCode));
    expect(await saveGameState(gameCode, G, { ...ctx, turn: 1 })).toBe(false);
    expect(await saveGameState(gameCode, G, { ...ctx, turn: 8 })).toBe(true);
    stop();

    expect((await loadGameState(gameCode))!.ctx.turn).toBe(8);
  });

  test('the cached version never moves back', async () => {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
    updateLastModifiedCache(gameCode, '2099-01-01T00:00:00.005Z');
    updateLastModifiedCache(gameCode, '2099-01-01T00:00:00.002Z');
    expect(getCachedLastModified(gameCode)).toBe('2099-01-01T00:00:00.005Z');
  });

  test('a metadata change does not make the next state save a conflict', async () => {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE, numPlayers: 3 });
    const { G, ctx } = (await loadGameState(gameCode))!;

    await assignPlayerSeat(gameCode, 'guest-1');

    expect(await saveGameState(gameCode, G, { ...ctx, turn: 1 })).toBe(true);
  });

  test('two devices joining at the same moment both get seats', async () => {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE, numPlayers: 3 });

    const [a, b] = await Promise.all([assignPlayerSeat(gameCode, 'guest-a'), assignPlayerSeat(gameCode, 'guest-b')]);

    expect(a.success && b.success).toBe(true);
    const seats = (await getPlayerSeats(gameCode))!;
    expect(Object.keys(seats).sort()).toEqual(['guest-a', 'guest-b', TEST_HOST_DEVICE].sort());
    expect(new Set([seats['guest-a'].playerName, seats['guest-b'].playerName]).size).toBe(2);
  });

  test('a device joining at the same moment as the last free seat fills gets GAME_FULL', async () => {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE, numPlayers: 2 });

    const results = await Promise.all([assignPlayerSeat(gameCode, 'guest-a'), assignPlayerSeat(gameCode, 'guest-b')]);

    expect(results.filter((r) => r.success)).toHaveLength(1);
    expect(results.filter((r) => r.error === SeatAssignmentError.GAME_FULL)).toHaveLength(1);
    expect(Object.keys((await getPlayerSeats(gameCode))!)).toHaveLength(2);
  });

  test('createNewGame draws another code when one is taken, without touching the existing game', async () => {
    const createSpy = vi.spyOn(memoryAdapter, 'createGame');
    createSpy.mockResolvedValueOnce({ success: false, codeTaken: true });

    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });

    expect(createSpy).toHaveBeenCalledTimes(2);
    expect(createSpy.mock.calls[1][0]).toBe(gameCode);
    expect(getCurrentGameCode()).toBe(gameCode);
    createSpy.mockRestore();
  });
});

describe('11. Seat order and colors (waiting screen)', () => {
  const [GOLD, RED, BLUE, GREEN, PURPLE] = PLAYER_AVATAR_COLORS;
  let gameCode: string;

  async function metadata(): Promise<GameMetadata> {
    return (await getGameMetadata(gameCode)) as unknown as GameMetadata;
  }

  beforeEach(async () => {
    gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE, numPlayers: 4 });
    await assignPlayerSeat(gameCode, 'ana');
    await assignPlayerSeat(gameCode, 'ben');
  });

  test('seats join at the end of the order, each in the first free color', async () => {
    const m = await metadata();
    expect(orderedSeatKeys(m)).toEqual([TEST_HOST_DEVICE, 'ana', 'ben']);
    expect(seatColors(m)).toEqual({ [TEST_HOST_DEVICE]: GOLD, ana: RED, ben: BLUE });
  });

  test('seats from before seat order and colors keep join order and get free colors', () => {
    const old = {
      playerSeats: {
        b: { joinedAt: '2026-01-02T00:00:00Z', playerName: 'B' },
        a: { joinedAt: '2026-01-01T00:00:00Z', playerName: 'A', color: BLUE },
        c: { joinedAt: '2026-01-03T00:00:00Z', playerName: 'C', color: BLUE },
      },
    };
    expect(orderedSeatKeys(old)).toEqual(['a', 'b', 'c']);
    expect(seatColors(old)).toEqual({ a: BLUE, b: GOLD, c: RED });
  });

  test('the host sets the seat order, and the lobby lists names in it', async () => {
    expect(await setSeatOrder(gameCode, TEST_HOST_DEVICE, ['ben', TEST_HOST_DEVICE, 'ana'])).toEqual({ success: true });
    const m = await metadata();
    expect(orderedSeatKeys(m)).toEqual(['ben', TEST_HOST_DEVICE, 'ana']);
    await updatePlayerName(gameCode, 'ben', 'Ben');
    await updatePlayerName(gameCode, 'ana', 'Ana');
    await updatePlayerName(gameCode, TEST_HOST_DEVICE, 'Hana');
    expect(getListedPlayerNames({ playerNames: [], metadata: (await metadata()) as unknown as Record<string, unknown> })).toEqual([
      'Ben',
      'Hana',
      'Ana',
    ]);
  });

  test('a stale order keeps seats it leaves out and drops seats that are gone', async () => {
    await setSeatOrder(gameCode, TEST_HOST_DEVICE, ['ben', 'gone', 'ana']);
    expect(orderedSeatKeys(await metadata())).toEqual(['ben', 'ana', TEST_HOST_DEVICE]);
  });

  test('reordering and removing keep the colors of seats from before colors were stored', async () => {
    const m = await metadata();
    const seats = Object.fromEntries(
      Object.entries(m.playerSeats!).map(([key, seat]) => [key, { joinedAt: seat.joinedAt, playerName: seat.playerName }])
    );
    await updateGameMetadata(gameCode, { playerSeats: seats, seatOrder: [TEST_HOST_DEVICE, 'ana', 'ben'] });
    await setSeatOrder(gameCode, TEST_HOST_DEVICE, ['ben', 'ana', TEST_HOST_DEVICE]);
    expect(seatColors(await metadata())).toEqual({ [TEST_HOST_DEVICE]: GOLD, ana: RED, ben: BLUE });
    await removePlayerSeat(gameCode, TEST_HOST_DEVICE, 'ben');
    expect(seatColors(await metadata())).toEqual({ [TEST_HOST_DEVICE]: GOLD, ana: RED });
  });

  test('only the host can set the order', async () => {
    expect(await setSeatOrder(gameCode, 'ana', ['ana'])).toEqual({ success: false, error: SeatAssignmentError.NOT_HOST });
  });

  test('the game starts in seat order with each seat\'s color', async () => {
    await assignPlayerSeat(gameCode, 'cleo');
    await setSeatOrder(gameCode, TEST_HOST_DEVICE, ['cleo', 'ben', TEST_HOST_DEVICE, 'ana']);
    const started = await assignPlayerIDs(gameCode, TEST_HOST_DEVICE);
    expect(started.assignments).toEqual({ cleo: '0', ben: '1', [TEST_HOST_DEVICE]: '2', ana: '3' });
    const seats = (await metadata()).playerSeats!;
    expect(seats.cleo).toMatchObject({ playerID: '0', color: GREEN });
    expect(seats.ben).toMatchObject({ playerID: '1', color: BLUE });
  });

  test('the host removes a player, who can join again at the end', async () => {
    expect(await removePlayerSeat(gameCode, TEST_HOST_DEVICE, 'ana')).toEqual({ success: true });
    expect(orderedSeatKeys(await metadata())).toEqual([TEST_HOST_DEVICE, 'ben']);
    expect((await assignPlayerSeat(gameCode, 'ana')).success).toBe(true);
    expect(orderedSeatKeys(await metadata())).toEqual([TEST_HOST_DEVICE, 'ben', 'ana']);
  });

  test('the host cannot remove their own seat, and others cannot remove seats', async () => {
    expect((await removePlayerSeat(gameCode, TEST_HOST_DEVICE, TEST_HOST_DEVICE)).error).toBe(SeatAssignmentError.NOT_ALLOWED);
    expect((await removePlayerSeat(gameCode, 'ana', 'ben')).error).toBe(SeatAssignmentError.NOT_HOST);
  });

  test('no seat changes once the game has started', async () => {
    await assignPlayerSeat(gameCode, 'cleo');
    await assignPlayerIDs(gameCode, TEST_HOST_DEVICE);
    expect((await setSeatOrder(gameCode, TEST_HOST_DEVICE, ['ana'])).error).toBe(SeatAssignmentError.GAME_STARTED);
    expect((await removePlayerSeat(gameCode, TEST_HOST_DEVICE, 'ana')).error).toBe(SeatAssignmentError.GAME_STARTED);
    expect((await chooseSeatColor(gameCode, 'ana', PURPLE)).error).toBe(SeatAssignmentError.GAME_STARTED);
  });

  test('choosing a free color takes it', async () => {
    expect(await chooseSeatColor(gameCode, 'ana', PURPLE)).toEqual({ success: true });
    expect(seatColors(await metadata()).ana).toBe(PURPLE);
  });

  test('choosing a taken color moves its owner to the first free color', async () => {
    const result = await chooseSeatColor(gameCode, 'ben', GOLD);
    expect(result).toEqual({ success: true, displaced: { seatKey: TEST_HOST_DEVICE, color: GREEN, swapped: false } });
    expect(seatColors(await metadata())).toEqual({ [TEST_HOST_DEVICE]: GREEN, ana: RED, ben: GOLD });
  });

  test('with no free color, choosing a taken color swaps', async () => {
    // Five colors, so fill a five-seat table
    gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE, numPlayers: 5 });
    for (const device of ['ana', 'ben', 'cleo', 'dev']) await assignPlayerSeat(gameCode, device);

    const result = await chooseSeatColor(gameCode, 'dev', RED);
    expect(result).toEqual({ success: true, displaced: { seatKey: 'ana', color: PURPLE, swapped: true } });
    expect(seatColors(await metadata())).toMatchObject({ ana: PURPLE, dev: RED });
  });

  test('rejects a color outside the palette, or a device without a seat', async () => {
    expect((await chooseSeatColor(gameCode, 'ana', '#123456')).error).toBe(SeatAssignmentError.INVALID_COLOR);
    expect((await chooseSeatColor(gameCode, 'nobody', PURPLE)).error).toBe(SeatAssignmentError.NOT_JOINED);
  });
});

describe('11. Cargo recorded off turn merges with the current player\'s saves', () => {
  /** A game in play with two players, saved and loaded the way a device starts. */
  async function gameInPlay(): Promise<{ gameCode: string; G: GameState; ctx: GameContext }> {
    const gameCode = await createNewGame({ hostDeviceId: TEST_HOST_DEVICE });
    const loaded = (await loadGameState(gameCode))!;
    const G = { ...loaded.G, players: [['0', newPlayerProps('Ada')], ['1', newPlayerProps('Ben')]] } as GameState;
    const ctx = { ...loaded.ctx, phase: 'play' } as GameContext;
    expect(await saveGameState(gameCode, G, ctx)).toBe(true);
    return { gameCode, G, ctx };
  }
  const withCargo = (G: GameState, id: string, cargo: PlayerProps['cargo']): GameState => ({
    ...G,
    players: G.players.map(([pid, p]) => (pid === id ? [pid, { ...p, cargo }] : [pid, p])) as GameState['players'],
  });
  const cargoOf = (G: GameState, id: string) => G.players.find(([pid]) => pid === id)![1].cargo;

  test("a move saved after another player recorded cargo keeps both, and merge listeners hear of it", async () => {
    const { gameCode, G, ctx } = await gameInPlay();
    const merged = vi.fn();
    const stop = onSaveMerged(merged);

    // Player 1's device records cargo first.
    await memoryAdapter.saveGame(gameCode, { G: withCargo(G, '1', ['wine', null]), ctx } as never, getCachedLastModified(gameCode));

    expect(await saveGameState(gameCode, G, { ...ctx, turn: 1 })).toBe(true);
    stop();

    const stored = (await loadGameState(gameCode))!;
    expect(stored.ctx.turn).toBe(1);
    expect(cargoOf(stored.G, '1')).toEqual(['wine', null]);
    expect(merged).toHaveBeenCalledTimes(1);
    const [, made, saved] = merged.mock.calls[0];
    expect(made.ctx.turn).toBe(1);
    expect(cargoOf(made.G, '1')).toEqual([null, null]);
    expect(cargoOf(saved.G, '1')).toEqual(['wine', null]);
  });

  test('cargo recorded off turn after the current player moved keeps the move', async () => {
    const { gameCode, G, ctx } = await gameInPlay();

    // The current player's device saves turn 5 first.
    await memoryAdapter.saveGame(gameCode, { G, ctx: { ...ctx, turn: 5 } } as never, getCachedLastModified(gameCode));

    expect(await saveGameState(gameCode, withCargo(G, '1', ['wine', null]), ctx)).toBe(true);

    const stored = (await loadGameState(gameCode))!;
    expect(stored.ctx.turn).toBe(5);
    expect(cargoOf(stored.G, '1')).toEqual(['wine', null]);
  });

  test('saves queued behind a merged save keep the other player\'s cargo', async () => {
    const { gameCode, G, ctx } = await gameInPlay();

    await memoryAdapter.saveGame(gameCode, { G: withCargo(G, '1', ['wine', null]), ctx } as never, getCachedLastModified(gameCode));

    // Two moves on this device, both made before it heard of the cargo.
    const results = await Promise.all([
      saveGameState(gameCode, G, { ...ctx, turn: 1 }),
      saveGameState(gameCode, G, { ...ctx, turn: 2 }),
    ]);
    expect(results).toEqual([true, true]);

    const stored = (await loadGameState(gameCode))!;
    expect(stored.ctx.turn).toBe(2);
    expect(cargoOf(stored.G, '1')).toEqual(['wine', null]);
  });

  test('a save that fails after merging still lets the next save carry both its move and the cargo', async () => {
    const { gameCode, G, ctx } = await gameInPlay();
    await memoryAdapter.saveGame(gameCode, { G: withCargo(G, '1', ['wine', null]), ctx } as never, getCachedLastModified(gameCode));

    // The first save is refused (merged), then its retry fails without reaching storage.
    const saveGame = memoryAdapter.saveGame.bind(memoryAdapter);
    let calls = 0;
    const spy = vi.spyOn(memoryAdapter, 'saveGame').mockImplementation(async (...args) => {
      calls += 1;
      return calls === 2 ? { success: false } : saveGame(...args);
    });
    const results = await Promise.all([
      saveGameState(gameCode, withCargo(G, '0', ['coal', null]), { ...ctx, turn: 1 }),
      saveGameState(gameCode, withCargo(G, '0', ['coal', null]), { ...ctx, turn: 2 }),
    ]);
    spy.mockRestore();

    expect(results).toEqual([false, true]);
    const stored = (await loadGameState(gameCode))!;
    expect(stored.ctx.turn).toBe(2);
    expect(cargoOf(stored.G, '0')).toEqual(['coal', null]);
    expect(cargoOf(stored.G, '1')).toEqual(['wine', null]);
  });

  test('a merged save is not reported once a newer state from another device is known', async () => {
    const { gameCode, G, ctx } = await gameInPlay();
    await memoryAdapter.saveGame(gameCode, { G: withCargo(G, '1', ['wine', null]), ctx } as never, getCachedLastModified(gameCode));
    const merged = vi.fn();
    const stop = onSaveMerged(merged);

    // Realtime brings a newer state before the merged save's answer arrives.
    const saveGame = memoryAdapter.saveGame.bind(memoryAdapter);
    let calls = 0;
    const spy = vi.spyOn(memoryAdapter, 'saveGame').mockImplementation(async (...args) => {
      const result = await saveGame(...args);
      if (++calls === 2) updateLastModifiedCache(gameCode, '2099-01-01T00:00:00.000Z');
      return result;
    });
    expect(await saveGameState(gameCode, G, { ...ctx, turn: 1 })).toBe(true);
    spy.mockRestore();
    stop();

    expect(calls).toBe(2);
    expect(merged).not.toHaveBeenCalled();
  });
});
