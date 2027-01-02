import { beforeEach, describe, expect, test } from 'vitest';
import type { PlayerProps } from '../../stores/gameStore';
import { useGameStore, type GameState } from '../../stores/gameStore';
import { sellTrack } from '../../stores/gameActions';
import { saveGameState } from '../../utils/gameManager';
import { cityForEngine, trackToSell } from '../heuristic/bankruptcy';
import { contract, makeWorld } from '../engine/world.testHelper';
import { normalizeBotStates } from '../state/botStates';
import { setUpHostGame, type HostGame, type HostGameSpec } from './hostGame.testHelper';
import { moveCutOffEngines, runBotSale } from './runSale';

const LINE = ['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia'];
const player = (props: Partial<PlayerProps>) => ({ name: 'Avery 🤖', activeCities: ['Boston', 'Portland ME'], ...props });

describe('what a bot sells', () => {
  test("track its contract doesn't run on, before track it does", () => {
    const sale = (destinationKey: string, commodity: string) =>
      trackToSell(makeWorld({ players: { '0': player({ track: LINE }) }, contracts: [contract({ commodity, destinationKey })] }), 1000, false);
    // Machinery from Boston to Philadelphia needs everything but Portland ME.
    expect(sale('Philadelphia', 'machinery')).toEqual(['Boston-Portland ME']);
  });

  test('not its last way to the West Coast, if it holds the bonus and has anything else', () => {
    const track = ['Boise-Portland OR', 'Boise-Salt Lake City'];
    const world = makeWorld({ players: { '0': player({ track }) }, board: { track: { [track[0]]: ['0'], [track[1]]: ['0'] }, engines: { '0': ['Boise', null] } } });
    expect(trackToSell(world, 1000, true)).toEqual([track[1]]);
  });

  test('everything it may, when that falls short', () => {
    const world = makeWorld({ players: { '0': player({ track: LINE }) } });
    expect(trackToSell(world, 90000, false)).toHaveLength(2);
  });
});

test('an engine goes to whichever nearest city is closer to where its plan takes it', () => {
  const gone = { city: 'Milwaukee', nearest: ['Chicago', 'Des Moines'] };
  expect(cityForEngine(gone, { destination: 'Omaha', pickup: null })).toBe('Des Moines');
  expect(cityForEngine(gone, null)).toBe('Chicago');
});

describe('settling a bankruptcy', () => {
  let game: HostGame;
  const spec = (debtService: NonNullable<NonNullable<GameState['roundReport']>['debtService']>): HostGameSpec => ({
    phase: 'bankruptcy',
    players: {
      '0': { activeCities: ['Boston', 'Portland ME'], cash: 0, debt: 30000, track: LINE },
      '1': { activeCities: ['Norfolk', 'Raleigh'], cash: 0, debt: 30000, track: ['Norfolk-Raleigh'] },
    },
    contracts: [contract({ commodity: 'machinery', destinationKey: 'Philadelphia' })],
    board: { engines: { '0': ['Portland ME', 'Boston'], '1': ['Norfolk', null] } },
    roundReport: { round: 9, routesAdded: {}, marketExpired: [], marketAdded: [], marketLastRound: [], debtService },
  });
  const pending = { paid: 3000, borrowed: 0, shortfall: 1000 };
  const engines = () => (game.boardAdapter.rows.get(game.code)!.state as { engines: Record<string, unknown> }).engines['0'];

  beforeEach(async () => {
    game = await setUpHostGame(spec({ '0': pending }));
    await game.ports.bots.update((s) => ({ ...s, bots: { ...s.bots, '0': { ...s.bots['0'], log: [{ round: 9, turn: 2, lines: ['Ran trains'] }] } } }));
  });

  test('sells, moves the engine the sale cut off, and says so', async () => {
    await runBotSale(game.ports, '0');
    const { G, ctx } = useGameStore.getState();
    expect(ctx.phase).toBe('play');
    expect(G.players[0][1].track).toEqual(LINE.slice(1));
    expect(engines()).toEqual(['Boston', 'Boston']);
    const { log } = normalizeBotStates(game.botAdapter.rows.get(game.code)!.state).bots['0'];
    expect(log).toEqual([
      { round: 9, turn: 2, lines: ['Ran trains', 'Bankrupt: $1,000 short of debt service', 'Sold Boston–Portland ME', 'Moved light engine from Portland ME to Boston'] },
    ]);
  });

  test('moves the engine later if a reload came right after the sale, and only once', async () => {
    sellTrack('0', ['Boston-Portland ME']);
    await game.ports.game.settle();
    await moveCutOffEngines(game.ports, '0');
    expect(engines()).toEqual(['Boston', 'Boston']);
    const saves = game.botAdapter.saves;
    await moveCutOffEngines(game.ports, '0');
    expect(game.botAdapter.saves).toBe(saves);
  });

  test("sells again when another player's sale was saved first", async () => {
    game = await setUpHostGame(spec({ '0': pending, '1': { ...pending, shortfall: 1000 } }));
    const before = structuredClone({ G: useGameStore.getState().G, ctx: useGameStore.getState().ctx });
    // The bot's first save is refused: the row now has the other player's sale and not the bot's.
    const load = game.storage.loadGame.bind(game.storage);
    let refused = false;
    game.storage.loadGame = async (code: string) => {
      if (!refused && useGameStore.getState().G.roundReport!.debtService!['0'].sold) {
        refused = true;
        useGameStore.setState(before);
        sellTrack('1', []);
        await saveGameState(code, useGameStore.getState().G, useGameStore.getState().ctx);
      }
      return load(code);
    };
    await runBotSale(game.ports, '0');
    expect(refused).toBe(true);
    const { G, ctx } = useGameStore.getState();
    expect(G.roundReport!.debtService!['0'].sold).toBeDefined();
    expect(G.roundReport!.debtService!['1'].sold).toBeDefined();
    expect(ctx.phase).toBe('play');
  });
});
