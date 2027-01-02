/// <reference types="@testing-library/jest-dom" />
import React from 'react';
import { vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../app/App';
import { useGameStore, type PlayerProps } from '../stores/gameStore';
import { setStorageAdapter } from '../utils/storage';
import { MemoryStorageAdapter } from '../utils/storage/memoryStorageAdapter.testHelper';
import { commodityIcons } from '../shared/assets/icons';
import type { SerializedState } from '../utils/stateSerialization';
import { acquireIndependentRailroad, buyTrack, setPlayerBoard } from '../stores/gameActions';
import { emptyBoardState } from './boardOps';
import { setBoardStateAdapter } from './boardStateAdapter';
import { moneyValue, railroadTieValue } from '../Contract';
import { CITY_POINTS } from '../data/cityPoints';
import { trackPathD } from '../map/trackPaths';
import { MemoryBoardStateAdapter } from './memoryBoardStateAdapter.testHelper';
import { setBotStatesAdapter } from '../bots/state/botStatesAdapter';
import { MemoryBotStatesAdapter } from '../bots/state/memoryBotStatesAdapter.testHelper';
import { createBotRecord } from '../bots/state/botStates';
import { setBotNarrationPollMs } from './useBotNarration';

const adapter = new MemoryStorageAdapter();
let boardAdapter: MemoryBoardStateAdapter;
let botAdapter: MemoryBotStatesAdapter;

const state = {
  G: {
    contracts: [],
    players: [
      ['0', { name: 'Ada', activeCities: ['Atlanta', 'Charleston', 'Savannah'], hubCity: 'Atlanta', regionalOffice: 'SE', avatarColor: '#f83765' }],
      ['1', { name: 'Ben', activeCities: ['Boston', 'Portland ME'], hubCity: null, regionalOffice: null, avatarColor: '#0e86f4' }],
    ],
    independentRailroads: {
      Erie: {
        name: 'Erie',
        routes: [
          { key: 'Chicago-Cleveland', addedInRound: 0 },
          { key: 'Chicago-Detroit', addedInRound: 1 },
        ],
      },
    },
  },
  ctx: {
    phase: 'play',
    currentPlayer: '1',
    numPlayers: 2,
    playOrder: ['1', '0'],
    playOrderPos: 0,
    turn: 4,
    round: 2,
  },
} as unknown as SerializedState;

async function renderAt(path: string) {
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    );
  });
  return result;
}

describe('BoardApp (/board)', () => {
  beforeEach(async () => {
    adapter.clear();
    setStorageAdapter(adapter);
    boardAdapter = new MemoryBoardStateAdapter();
    setBoardStateAdapter(boardAdapter);
    botAdapter = new MemoryBotStatesAdapter();
    setBotStatesAdapter(botAdapter);
    await adapter.putGame('BCDFG', state, { gameMode: 'byod' });
  });

  describe('bot narration (bots M6)', () => {
    /** Ben (player 1, the current player) is a bot. */
    function writeBen(lines: string[], seenAt: string | null = new Date().toISOString(), turn = 4) {
      const bot = createBotRecord({ name: 'Ben', strategy: 'builder' }, 1);
      botAdapter.write('BCDFG', { version: 1, bots: { '1': { ...bot, log: [{ round: 2, turn, lines }], runnerSeenAt: seenAt } } });
    }

    it('shows the bot’s turn in its tray, and nothing for humans', async () => {
      writeBen(['Built Boston–Syracuse for $3,000', 'Borrowed $5,000']);
      await renderAt('/board?game=BCDFG');
      const narration = await screen.findByRole('region', { name: "Ben's narration" }, { timeout: 3000 });
      expect(within(narration).queryByRole('heading')).not.toBeInTheDocument();
      expect(within(narration).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
        'Built Boston–Syracuse for $3,000',
        'Borrowed $5,000',
      ]);
      expect(screen.queryByRole('region', { name: "Ada's narration" })).not.toBeInTheDocument();
      expect(screen.queryByText("Waiting for the host's app")).not.toBeInTheDocument();
    });

    it('updates live as the bot plays', async () => {
      writeBen(['Borrowed $5,000']);
      await renderAt('/board?game=BCDFG');
      await screen.findByText('Borrowed $5,000', undefined, { timeout: 3000 });
      await act(async () => {
        writeBen(['Borrowed $5,000', 'Bought Upgraded Stations for $10,000']);
        await new Promise((resolve) => setTimeout(resolve, 10));
      });
      expect(await screen.findByText('Bought Upgraded Stations for $10,000', undefined, { timeout: 3000 })).toBeInTheDocument();
    });

    it('says when the host’s app isn’t running the bot', async () => {
      writeBen(['Repaid $5,000 debt'], new Date(Date.now() - 120_000).toISOString(), 3);
      await renderAt('/board?game=BCDFG');
      const narration = await screen.findByRole('region', { name: "Ben's narration" }, { timeout: 3000 });
      expect(within(narration).getByRole('status')).toHaveTextContent("Waiting for the host's app");
      expect(within(narration).getByText('Repaid $5,000 debt')).toBeInTheDocument();
    });

    it('picks up narration without realtime, e.g. when the board opened before the bots’ row existed', async () => {
      setBotNarrationPollMs(30);
      try {
        botAdapter.subscribe = () => () => {};
        await renderAt('/board?game=BCDFG');
        await waitFor(() => expect(screen.getByText('Live')).toBeInTheDocument());
        expect(screen.queryByRole('region', { name: "Ben's narration" })).not.toBeInTheDocument();
        await act(async () => {
          writeBen(['Borrowed $5,000']);
        });
        expect(await screen.findByText('Borrowed $5,000', undefined, { timeout: 3000 })).toBeInTheDocument();
      } finally {
        setBotNarrationPollMs(10_000);
      }
    });

    it('a missing bot_states table only means no narration', async () => {
      botAdapter.load = () => Promise.reject(new Error('The bot_states table does not exist.'));
      const { container } = await renderAt('/board?game=BCDFG');
      await waitFor(() => expect(screen.getByText('Live')).toBeInTheDocument());
      expect(container.querySelectorAll('.boardTray')).toHaveLength(2);
      expect(container.querySelector('.boardBot')).toBeNull();
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });
  });

  it('titles the page with the game code', async () => {
    await renderAt('/board?game=bcdfg');
    await waitFor(() => expect(document.title).toBe('Board BCDFG - Wood & Steel'));
  });

  it('lists games when no code is given', async () => {
    await renderAt('/board');
    expect(await screen.findByRole('link', { name: /BCDFG/ })).toHaveAttribute('href', '/board?game=BCDFG');
  });

  it('shows read-only game state: top bar, indie routes, hub, regional office, trays', async () => {
    const { container } = await renderAt('/board?game=bcdfg');
    await waitFor(() => expect(screen.getByText('Live')).toBeInTheDocument());

    expect(screen.getByRole('link', { name: 'BCDFG' })).toBeInTheDocument();
    expect(screen.getByText('Play')).toBeInTheDocument();
    expect(screen.getByText('2')).toBeInTheDocument(); // ctx.round 2

    expect(container.querySelectorAll('.mapRoute--indie')).toHaveLength(2);
    expect(container.querySelectorAll('.boardMap__hub')).toHaveLength(1);
    expect(container.querySelector('.boardMap__hub title')).toHaveTextContent("Ada's Hub: Atlanta");
    expect(container.querySelector('[data-route="Chicago-Detroit"] title')).toHaveTextContent(
      'Chicago-Detroit · length 2 · Erie'
    );

    // Trays sit in a column beside the map, in play order; the current player is highlighted.
    expect(container.querySelector('.boardMain > .boardMapArea + .boardTrays')).toBe(
      screen.getByRole('complementary', { name: 'Player trays' })
    );
    const trays = container.querySelectorAll('.boardTray');
    expect([...trays].map((t) => t.getAttribute('aria-label'))).toEqual(["Ben's tray", "Ada's tray"]);
    expect(trays[0]).toHaveClass('boardTray--current');
    expect(trays[0].querySelectorAll('.boardToken')).toHaveLength(3);

    // First open seeds board state from G.
    await waitFor(() => expect(screen.getByText('Board saved')).toBeInTheDocument());
    expect(boardAdapter.rows.get('BCDFG')?.state).toMatchObject({
      seeded: true,
      track: { 'Charleston-Savannah': ['0'], 'Boston-Portland ME': ['1'] },
      seenIndependentRailroads: { Erie: ['Chicago-Cleveland', 'Chicago-Detroit'] },
    });
  });

  it("lists each player's unfulfilled private and claimed market contracts", async () => {
    const base = { creationTime: 0, turnsHeld: 0, fulfilled: false };
    const contracts = [
      { ...base, id: 'm1', type: 'market', playerID: '0', commodity: 'coal', destinationKey: 'Boston' },
      { ...base, id: 'p1', type: 'private', playerID: '0', commodity: 'cotton', destinationKey: 'Chicago' },
      { ...base, id: 'p2', type: 'private', playerID: '0', commodity: 'steel', destinationKey: 'Denver', fulfilled: true },
      { ...base, id: 'm2', type: 'market', playerID: null, commodity: 'wood', destinationKey: 'Atlanta' },
    ];
    await adapter.putGame('BCDFG', { ...state, G: { ...state.G, contracts } } as unknown as SerializedState, {
      gameMode: 'byod',
    });
    await renderAt('/board?game=BCDFG');
    const ada = within(await screen.findByRole('region', { name: "Ada's contracts" }));
    const items = ada.getAllByRole('listitem');
    expect(items.map((li) => li.textContent)).toEqual([
      `Cotton to Chicago$${moneyValue(contracts[1]) / 1000}K`,
      `Coal to Boston (M)$${moneyValue(contracts[0]) / 1000}K`,
    ]);
    expect(
      items.map((li) => li.querySelector('.boardContracts__ties')?.getAttribute('alt'))
    ).toEqual([contracts[1], contracts[0]].map((c) => {
      const ties = railroadTieValue(c);
      return `${ties} railroad ${ties === 1 ? 'tie' : 'ties'}`;
    }));
    expect(within(screen.getByRole('region', { name: "Ben's contracts" })).getByText('No contracts')).toBeInTheDocument();

    // Ties earned from fulfilled contracts sit beside each player's name.
    const adaTies = railroadTieValue(contracts[2]);
    const adaTray = screen.getByRole('region', { name: "Ada's tray" });
    expect(adaTray.querySelector('.boardTray__name .boardTray__ties')).toHaveTextContent(String(adaTies));
    expect(screen.getByRole('region', { name: "Ben's tray" }).querySelector('.boardTray__ties')).toHaveTextContent('0');
  });

  it("shows a Commodities Exchange's extra tie on its owner's contracts", async () => {
    const contract = { creationTime: 0, turnsHeld: 0, fulfilled: false, type: 'private', commodity: 'coal', destinationKey: 'Boston' };
    const contracts = [{ ...contract, id: 'a', playerID: '0' }, { ...contract, id: 'b', playerID: '1' }];
    const players = (state.G.players as [string, PlayerProps][]).map(([id, props]) =>
      id === '0' ? [id, { ...props, upgrades: ['commodities-exchange'], exchangeCommodity: 'coal' }] : [id, props]
    );
    await adapter.putGame('BCDFG', { ...state, G: { ...state.G, contracts, players } } as unknown as SerializedState, { gameMode: 'byod' });
    await renderAt('/board?game=BCDFG');
    const base = railroadTieValue(contract);
    const ada = await screen.findByRole('region', { name: "Ada's contracts" });
    expect(ada.querySelector('.boardContracts__tieSum')).toHaveTextContent(`${base} + 1`);
    expect(ada.querySelector('.boardContracts__ties')).toHaveAttribute('alt', `${base + 1} railroad ties`);
    expect(screen.getByRole('region', { name: "Ben's contracts" }).querySelector('.boardContracts__tieSum')).toBeNull();
  });

  it('shows a board error without hiding the game when board state fails to load', async () => {
    boardAdapter.load = () => Promise.reject(new Error('The board_states table does not exist.'));
    const { container } = await renderAt('/board?game=BCDFG');
    expect(await screen.findByRole('alert')).toHaveTextContent('The board_states table does not exist.');
    expect(container.querySelectorAll('.mapRoute--indie')).toHaveLength(2);
  });

  it('zooms in steps up to 400% and back to fit width', async () => {
    await renderAt('/board?game=BCDFG');
    await waitFor(() => expect(screen.getByText('Live')).toBeInTheDocument());
    const zoomIn = screen.getByRole('button', { name: 'Zoom in' });
    fireEvent.click(zoomIn);
    expect(screen.getByText('125%')).toBeInTheDocument();
    for (let i = 0; i < 10; i++) fireEvent.click(zoomIn);
    expect(screen.getByText('400%')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fit width' }));
    expect(screen.getByText('100%')).toBeInTheDocument();
  });

  it('reports a missing game', async () => {
    await renderAt('/board?game=ZZZZZ');
    expect(await screen.findByText('Game "ZZZZZ" was not found.')).toBeInTheDocument();
  });

  describe('track (M3)', () => {
    async function openReadyBoard() {
      const view = await renderAt('/board?game=BCDFG');
      await waitFor(() => expect(screen.getByText('Board saved')).toBeInTheDocument());
      const hit = (key: string) => view.container.querySelector(`[data-route="${key}"]`)!;
      const strokes = (key: string) =>
        [...view.container.querySelectorAll(`[data-track="${key}"] .boardMap__trackStroke`)].map((el) =>
          el.getAttribute('data-owner')
        );
      return { ...view, hit, strokes };
    }

    it('draws seeded starting routes in player colors', async () => {
      const { container, strokes } = await openReadyBoard();
      expect(strokes('Charleston-Savannah')).toEqual(['0']);
      expect(container.querySelector('[data-owner="0"]')).toHaveAttribute('stroke', '#f83765');
    });

    it('claims an unclaimed route for the current player with one click', async () => {
      const { hit, strokes } = await openReadyBoard();
      fireEvent.click(hit('Atlanta-Birmingham'));
      expect(strokes('Atlanta-Birmingham')).toEqual(['1']);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      await waitFor(() => expect(boardAdapter.rows.get('BCDFG')?.state).toMatchObject({ track: { 'Atlanta-Birmingham': ['1'] } }));
    });

    it('opens the popover on a claimed route to toggle a parallel owner and remove all tracks, with the owner locked', async () => {
      const { hit, strokes } = await openReadyBoard();
      fireEvent.click(hit('Charleston-Savannah'));
      const dialog = screen.getByRole('dialog', { name: 'Route Charleston-Savannah' });

      // The current player (Ben) is suggested and focused as a parallel owner.
      const parallel = within(dialog).getByRole('group', { name: 'Parallel' });
      const ben = within(parallel).getByRole('button', { name: 'Ben' });
      expect(ben).toHaveFocus();
      fireEvent.click(ben);
      expect(strokes('Charleston-Savannah')).toEqual(['0', '1']);

      const owner = within(dialog).getByRole('group', { name: 'Owner' });
      expect(within(owner).getByRole('button', { name: 'Ada' })).toBeEnabled();
      expect(within(owner).getByRole('button', { name: 'Ben' })).toBeDisabled();

      // The first click only asks; changing the owners cancels it.
      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove all tracks' }));
      expect(within(dialog).getByRole('button', { name: 'Confirm?' })).toBeInTheDocument();
      expect(strokes('Charleston-Savannah')).toEqual(['0', '1']);
      fireEvent.click(ben);
      expect(strokes('Charleston-Savannah')).toEqual(['0']);

      fireEvent.click(within(dialog).getByRole('button', { name: 'Remove all tracks' }));
      fireEvent.click(within(dialog).getByRole('button', { name: 'Confirm?' }));
      expect(strokes('Charleston-Savannah')).toEqual([]);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it("sets an unclaimed route's owner from the popover, then locks it", async () => {
      const { hit, strokes } = await openReadyBoard();
      fireEvent.click(hit('Atlanta-Birmingham'), { shiftKey: true });
      const dialog = screen.getByRole('dialog');
      expect(within(dialog).getByRole('button', { name: 'Remove all tracks' })).toBeDisabled();
      const owner = within(dialog).getByRole('group', { name: 'Owner' });
      fireEvent.click(within(owner).getByRole('button', { name: 'Ada' }));
      expect(strokes('Atlanta-Birmingham')).toEqual(['0']);
      expect(within(owner).getByRole('button', { name: 'Ben' })).toBeDisabled();
    });

    it("toggles a bot's parallel track like anyone else's", async () => {
      const bot = createBotRecord({ name: 'Ben', strategy: 'builder' }, 1);
      botAdapter.write('BCDFG', { version: 1, bots: { '1': bot } });
      const { hit, strokes } = await openReadyBoard();
      await screen.findByRole('region', { name: "Ben's narration" }, { timeout: 3000 });
      fireEvent.click(hit('Charleston-Savannah'));
      const parallel = within(screen.getByRole('dialog')).getByRole('group', { name: 'Parallel' });
      const ben = within(parallel).getByRole('button', { name: 'Ben' });
      fireEvent.click(ben);
      expect(strokes('Charleston-Savannah')).toEqual(['0', '1']);
      fireEvent.click(ben);
      expect(strokes('Charleston-Savannah')).toEqual(['0']);
    });

    it('shift-click opens the popover on an unclaimed route; Escape closes it', async () => {
      const { hit, strokes } = await openReadyBoard();
      fireEvent.click(hit('Atlanta-Birmingham'), { shiftKey: true });
      expect(strokes('Atlanta-Birmingham')).toEqual([]);
      const dialog = screen.getByRole('dialog');
      expect(within(within(dialog).getByRole('group', { name: 'Parallel' })).getByRole('button', { name: 'Ada' })).toBeDisabled();
      fireEvent.keyDown(window, { key: 'Escape' });
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    it('keeps the center of an indie route clear for the indie', async () => {
      const { container, hit } = await openReadyBoard();
      fireEvent.click(hit('Chicago-Detroit'));
      const stroke = container.querySelector('[data-track="Chicago-Detroit"] .boardMap__trackStroke')!;
      expect(stroke.getAttribute('d')).toBe(trackPathD('Chicago-Detroit', 1));
    });
  });

  describe('recorded track', () => {
    // Ada's and Ben's track in G. Ben is the current player.
    const ADA = ['Charleston-Savannah', 'Boston-New York'];
    const BEN = ['Boston-Portland ME'];

    /** Opens the board on a game that records track, optionally with a board row already stored. */
    async function openRecorded(boardState?: object) {
      const players = (state.G.players as [string, PlayerProps][]).map(([id, p]) => [
        id,
        { ...p, cash: 20000, track: id === '0' ? ADA : BEN },
      ]);
      await adapter.putGame('BCDFG', { ...state, G: { ...state.G, players } } as SerializedState, { gameMode: 'byod' });
      if (boardState) boardAdapter.write('BCDFG', { ...emptyBoardState(), seeded: true, ...boardState });
      const view = await renderAt('/board?game=BCDFG');
      await waitFor(() => expect(screen.getByText('Live')).toBeInTheDocument());
      const { G, ctx, setTurnStartSnapshot } = useGameStore.getState();
      act(() => setTurnStartSnapshot({ G, ctx }));
      const hit = (key: string) => view.container.querySelector(`[data-route="${key}"]`)!;
      /** Every drawn Segment and its owners, center line first. */
      const drawn = () =>
        Object.fromEntries(
          [...view.container.querySelectorAll('[data-track]')].map((g) => [
            g.getAttribute('data-track'),
            [...g.querySelectorAll('.boardMap__trackStroke')].map((el) => el.getAttribute('data-owner')),
          ])
        );
      return { ...view, hit, drawn };
    }
    const saved = () => waitFor(() => expect(screen.getByText('Board saved')).toBeInTheDocument());
    const START = { 'Charleston-Savannah': ['0'], 'Boston-New York': ['0'], 'Boston-Portland ME': ['1'] };

    it("draws each player's track from the game, whatever is stored on the board", async () => {
      const { container, drawn } = await openRecorded({
        track: { 'Boston-New York': ['1'], 'New York-Philadelphia': ['0'], 'Denver-Omaha': ['1', '0'] },
      });
      await saved();
      expect(drawn()).toEqual(START);
      expect(container.querySelector('[data-track="Boston-New York"] [data-owner="0"]')).toHaveAttribute('stroke', '#f83765');
    });

    it('follows a purchase, parallel track included, and Undo', async () => {
      const { drawn, hit, container } = await openRecorded();
      await saved();
      expect(drawn()).toEqual(START);

      act(() => {
        expect(buyTrack(['Boston-New York', 'Boston-Syracuse'])).toBe(true);
      });
      expect(drawn()).toEqual({ ...START, 'Boston-New York': ['0', '1'], 'Boston-Syracuse': ['1'] });
      // Side by side, not on top of each other.
      const lines = [...container.querySelectorAll('[data-track="Boston-New York"] .boardMap__trackStroke')];
      expect(lines.map((el) => el.getAttribute('d'))).toEqual([trackPathD('Boston-New York', 0), trackPathD('Boston-New York', 1)]);
      expect(hit('Boston-New York').querySelector('title')).toHaveTextContent(/Ada · Ben$/);

      act(() => useGameStore.getState().undoCurrentTurn());
      expect(drawn()).toEqual(START);
    });

    it("follows playtest corrections to any player's track, removals included", async () => {
      const { drawn } = await openRecorded();
      await saved();
      act(() => {
        expect(setPlayerBoard('0', { track: ['Charleston-Savannah', 'Denver-Omaha'] })).toBe(true);
      });
      expect(drawn()).toEqual({ 'Charleston-Savannah': ['0'], 'Denver-Omaha': ['0'], 'Boston-Portland ME': ['1'] });
    });

    it('turns an acquired railroad into track once, and back into a railroad on Undo', async () => {
      const { container, drawn } = await openRecorded();
      await saved();
      expect(container.querySelectorAll('.mapRoute--indie')).toHaveLength(2);

      act(() => {
        expect(acquireIndependentRailroad('Erie')).toBe(true);
      });
      const withErie = { ...START, 'Chicago-Cleveland': ['1'], 'Chicago-Detroit': ['1'] };
      expect(drawn()).toEqual(withErie);
      expect(container.querySelectorAll('.mapRoute--indie')).toHaveLength(0);
      await waitFor(() =>
        expect(boardAdapter.rows.get('BCDFG')?.state).toMatchObject({
          track: { 'Chicago-Cleveland': ['1'], 'Chicago-Detroit': ['1'] },
          seenIndependentRailroads: {},
        })
      );
      expect(drawn()).toEqual(withErie);

      act(() => useGameStore.getState().undoCurrentTurn());
      expect(drawn()).toEqual(START);
      expect(container.querySelectorAll('.mapRoute--indie')).toHaveLength(2);
      await waitFor(() =>
        expect(boardAdapter.rows.get('BCDFG')?.state).toMatchObject({
          seenIndependentRailroads: { Erie: ['Chicago-Cleveland', 'Chicago-Detroit'] },
        })
      );
      expect(drawn()).toEqual(START);
    });

    it('has nothing to draw by hand: clicking a route does nothing, and no pop-up lists purchases', async () => {
      const { container, drawn, hit } = await openRecorded();
      await saved();
      const saves = boardAdapter.saves;
      fireEvent.click(hit('Atlanta-Birmingham'));
      fireEvent.click(hit('Charleston-Savannah'));
      fireEvent.click(hit('Atlanta-Birmingham'), { shiftKey: true });
      fireEvent.contextMenu(hit('Charleston-Savannah'));
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
      expect(drawn()).toEqual(START);
      expect(container.querySelector('.boardMap__routeHit--clickable')).toBeNull();

      act(() => {
        buyTrack(['Boston-Syracuse']);
      });
      expect(screen.queryByRole('region', { name: 'Buying track' })).not.toBeInTheDocument();
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(boardAdapter.saves).toBe(saves);
    });

    it('still draws track when the board itself fails to load', async () => {
      boardAdapter.load = () => Promise.reject(new Error('The board_states table does not exist.'));
      const { drawn } = await openRecorded();
      expect(await screen.findByRole('alert')).toBeInTheDocument();
      expect(drawn()).toEqual(START);
    });
  });

  describe('track-buying pop-up', () => {
    async function openReadyBoard() {
      const view = await renderAt('/board?game=BCDFG');
      await waitFor(() =>
        expect(boardAdapter.rows.get('BCDFG')?.state).toMatchObject({ turnStart: { turn: 4, pos: 0, playerID: '1' } })
      );
      const hit = (key: string) => view.container.querySelector(`[data-route="${key}"]`)!;
      const popup = () => screen.queryByRole('region', { name: 'Buying track' });
      const rows = () => within(popup()!).getAllByRole('listitem').map((li) => li.textContent);
      return { ...view, hit, popup, rows };
    }

    it("lists the current player's new track with parallel prices and a total, until it's all toggled off", async () => {
      const { hit, popup, rows } = await openReadyBoard();
      expect(popup()).not.toBeInTheDocument();

      fireEvent.click(hit('Atlanta-Birmingham'));
      expect(within(popup()!).getByRole('heading')).toHaveTextContent('Ben: Buying track');
      expect(rows()).toEqual(['Atlanta–Birmingham$2,000']);

      // Parallel beside Ada's starting route: $2,000 + $1,000.
      fireEvent.click(hit('Charleston-Savannah'));
      const dialog = screen.getByRole('dialog');
      fireEvent.click(within(within(dialog).getByRole('group', { name: 'Parallel' })).getByRole('button', { name: 'Ben' }));
      expect(rows()).toEqual(['Atlanta–Birmingham$2,000', 'Charleston–Savannah (parallel)$3,000']);
      expect(within(popup()!).getByLabelText('Total $5,000')).toBeInTheDocument();

      // Another player's color is not listed.
      fireEvent.click(within(within(dialog).getByRole('group', { name: 'Parallel' })).getByRole('button', { name: 'Ben' }));
      fireEvent.keyDown(window, { key: 'Escape' });
      fireEvent.click(hit('Atlanta-Birmingham'));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Remove all tracks' }));
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Confirm?' }));
      expect(popup()).not.toBeInTheDocument();
    });

    it('goes away when the turn ends', async () => {
      const { hit, popup } = await openReadyBoard();
      fireEvent.click(hit('Atlanta-Birmingham'));
      expect(popup()).toBeInTheDocument();
      act(() => {
        const { ctx } = useGameStore.getState();
        useGameStore.setState({ ctx: { ...ctx, currentPlayer: '0', playOrderPos: 1 } });
      });
      expect(popup()).not.toBeInTheDocument();
    });

    it('saves nothing while this screen lags behind a turn another screen already started', async () => {
      const later = {
        ...emptyBoardState(),
        seeded: true,
        seenIndependentRailroads: { Erie: ['Chicago-Cleveland', 'Chicago-Detroit'] },
        turnStart: { turn: 5, pos: 0, playerID: '1', track: {} },
      };
      boardAdapter.rows.set('BCDFG', { state: later, updatedAt: '2026-01-01T00:00:00.000Z' });
      await renderAt('/board?game=BCDFG');
      await waitFor(() => expect(screen.getByText('Board saved')).toBeInTheDocument());
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 50));
      });
      expect(boardAdapter.saves).toBe(0);
      expect(boardAdapter.rows.get('BCDFG')?.state).toMatchObject({ turnStart: { turn: 5 } });
    });

    it('is not shown for a bot', async () => {
      botAdapter.write('BCDFG', { version: 1, bots: { '1': createBotRecord({ name: 'Ben', strategy: 'builder' }, 1) } });
      const { container, hit, popup } = await openReadyBoard();
      await waitFor(() => expect(container.querySelector('.boardBot')).toBeInTheDocument());
      fireEvent.click(hit('Atlanta-Birmingham'));
      expect(container.querySelector('[data-track="Atlanta-Birmingham"] [data-owner="1"]')).toBeInTheDocument();
      expect(popup()).not.toBeInTheDocument();
    });
  });

  describe('tokens (M4)', () => {
    // jsdom has no layout or PointerEvent: lay the map out at 1/10 scale from (0, 0) and treat
    // everything below y = 500 as the tray column.
    const SCALE = 10;
    const MAP_RECT = { left: 0, top: 0, right: 666, bottom: 417.3, width: 666, height: 417.3, x: 0, y: 0 } as DOMRect;
    const toClient = (city: string) => ({ clientX: CITY_POINTS[city].x / SCALE, clientY: CITY_POINTS[city].y / SCALE });
    const TRAY_POINT = { clientX: 50, clientY: 600 };

    beforeAll(() => {
      if (!window.PointerEvent) {
        (window as unknown as { PointerEvent: typeof MouseEvent }).PointerEvent = class extends MouseEvent {} as typeof MouseEvent;
      }
    });

    beforeEach(() => {
      vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue(MAP_RECT);
      document.elementFromPoint = (_x: number, y: number) =>
        y > 500 ? document.querySelector('[data-token-drop="tray"]') : null;
    });

    afterEach(() => {
      vi.restoreAllMocks();
      delete (document as { elementFromPoint?: unknown }).elementFromPoint;
    });

    async function openReadyBoard() {
      const view = await renderAt('/board?game=BCDFG');
      await waitFor(() => expect(screen.getByText('Board saved')).toBeInTheDocument());
      return view;
    }

    function drag(from: Element, to: { clientX: number; clientY: number }) {
      fireEvent.pointerDown(from, { button: 0, clientX: 1, clientY: 1 });
      fireEvent.pointerMove(window, to);
      fireEvent.pointerUp(window, to);
    }

    it('drags an engine from the tray onto a city, then back to the tray', async () => {
      const { container } = await openReadyBoard();
      const trayToken = () => container.querySelector('.boardTrays [data-token="engine-1-0"]');
      const mapToken = () => container.querySelector('.boardMap [data-token="engine-1-0"]');

      fireEvent.pointerDown(trayToken()!, { button: 0, ...TRAY_POINT });
      fireEvent.pointerMove(window, toClient('Atlanta'));
      expect(container.querySelector('.boardMap__snapTarget')).toBeInTheDocument();
      expect(container.querySelector('.tokenGhost')).toBeInTheDocument();
      fireEvent.pointerUp(window, toClient('Atlanta'));

      expect(mapToken()).toHaveAttribute('data-city', 'Atlanta');
      expect(trayToken()).toBeNull();
      expect(container.querySelector('.tokenGhost')).toBeNull();
      await waitFor(() =>
        expect(boardAdapter.rows.get('BCDFG')?.state).toMatchObject({ engines: { '1': ['Atlanta', null] } })
      );

      drag(mapToken()!, TRAY_POINT);
      expect(mapToken()).toBeNull();
      expect(trayToken()).toBeInTheDocument();
    });

    it('moves a Railyard between cities and cancels a drop away from every city', async () => {
      const { container } = await openReadyBoard();
      const yard = () => container.querySelector('[data-token="railyard-0"]')!;
      drag(yard(), toClient('Denver'));
      expect(yard()).toHaveAttribute('data-city', 'Denver');
      drag(yard(), toClient('Omaha'));
      expect(yard()).toHaveAttribute('data-city', 'Omaha');
      // Pacific Ocean, far from any city: the token stays put.
      drag(yard(), { clientX: 2, clientY: 400 });
      expect(yard()).toHaveAttribute('data-city', 'Omaha');
    });

    it('Escape cancels a drag', async () => {
      const { container } = await openReadyBoard();
      fireEvent.pointerDown(container.querySelector('[data-token="engine-0-1"]')!, { button: 0, ...TRAY_POINT });
      fireEvent.pointerMove(window, toClient('Denver'));
      fireEvent.keyDown(window, { key: 'Escape' });
      fireEvent.pointerUp(window, toClient('Denver'));
      expect(container.querySelector('.boardMap [data-token="engine-0-1"]')).toBeNull();
    });
  });

  describe('player board from G (read-only)', () => {
    type Board = Partial<
      Pick<PlayerProps, 'cash' | 'debt' | 'engines' | 'cargo' | 'upgrades' | 'hubCity' | 'regionalOffice' | 'railyardCity' | 'exchangeCommodity'>
    >;

    /** Saves the game with Ada's and Ben's boards changed, then opens the board app. */
    async function openWith(boards: { ada?: Board; ben?: Board } = {}, boardState?: object) {
      const players = (state.G.players as [string, PlayerProps][]).map(([id, p]) => [
        id,
        { ...p, ...(id === '0' ? boards.ada : boards.ben) },
      ]);
      await adapter.putGame('BCDFG', { ...state, G: { ...state.G, players } } as SerializedState, { gameMode: 'byod' });
      if (boardState) boardAdapter.write('BCDFG', { ...emptyBoardState(), seeded: true, ...boardState });
      await renderAt('/board?game=BCDFG');
      await waitFor(() => expect(screen.getByText('Board saved')).toBeInTheDocument());
    }
    const row = (name: string) => within(screen.getByRole('group', { name }));
    // The inlined segments picture has whitespace of its own.
    const stats = (name: string) =>
      screen.getByRole('group', { name }).querySelector('.boardEngine__stats')?.textContent?.replace(/\s+/g, ' ');
    const upgradeTags = (player: string) => screen.queryByRole('list', { name: `${player}'s upgrades` });

    it('shows a John Bull on the light token and no engine on the dark one for a game saved before money was tracked', async () => {
      await openWith();
      const light = row("Ben's Light engine");
      expect(light.getByText('2-4-0 John Bull')).toBeInTheDocument();
      expect(stats("Ben's Light engine")).toBe('1 segment');
      expect(light.getByLabelText('Cargo: none')).toHaveTextContent('(none)');
      const dark = row("Ben's Dark engine");
      expect(dark.getByText('No engine')).toBeInTheDocument();
      expect(stats("Ben's Dark engine")).toBeUndefined();
      expect(dark.queryByLabelText(/Cargo:/)).toBeNull();
    });

    it("shows each player's engines and recorded cargo, with no controls to change them", async () => {
      await openWith({ ben: { engines: ['mogul', 'american'], cargo: [null, 'cotton'] } });
      expect(row("Ben's Light engine").getByText('2-6-0 Mogul')).toBeInTheDocument();
      expect(row("Ben's Light engine").getByLabelText('Cargo: none')).toBeInTheDocument();
      const dark = row("Ben's Dark engine");
      expect(dark.getByText('4-4-0 American')).toBeInTheDocument();
      const cargo = dark.getByLabelText('Cargo: Cotton');
      expect(cargo.querySelector('img')).toHaveAttribute('src', (commodityIcons as Record<string, string>).cotton);
      expect(screen.getByRole('complementary', { name: 'Player trays' }).querySelectorAll('button[aria-haspopup]')).toHaveLength(0);
    });

    it("shows every player's cash, with debt in parentheses when they have some", async () => {
      await openWith({ ada: { cash: 13000, debt: 15000 }, ben: { cash: 4000 } });
      const money = (player: string) => screen.getByRole('region', { name: `${player}'s tray` }).querySelector('.boardTray__money');
      expect(money('Ada')).toHaveTextContent('$13k ($15k)');
      expect(money('Ben')).toHaveTextContent('$4k');
    });

    it('shows a tag for each upgrade the player owns, the Hub, Railyard and Regional Office included', async () => {
      await openWith({
        ben: {
          upgrades: ['timetable', 'railyard', 'commodities-exchange'],
          exchangeCommodity: 'cotton',
          hubCity: 'Chicago',
          regionalOffice: 'SE',
        },
      });
      const tags = within(upgradeTags('Ben')!).getAllByRole('listitem').map((tag) => tag.textContent);
      expect(tags).toEqual([
        'Hub · Chicago',
        'Timetable',
        'Railyard',
        'Commodities Exchange · Cotton',
        'Regional Office · Southeast',
      ]);
      expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    });

    it("draws a Railyard on the city the game records, where it can't be dragged", async () => {
      await openWith({ ben: { upgrades: ['railyard'], railyardCity: 'Chicago' } }, { railyards: { '0': 'Denver', '1': 'Omaha' } });
      const yard = (id: string) => document.querySelector(`.boardMap [data-token="railyard-${id}"]`)!;
      expect(yard('1')).toHaveAttribute('data-city', 'Chicago');
      expect(yard('1')).not.toHaveClass('boardMap__token--movable');
      expect(yard('0')).toHaveAttribute('data-city', 'Denver');
      expect(yard('0')).toHaveClass('boardMap__token--movable');
      expect(within(upgradeTags('Ben')!).getByText('Railyard · Chicago')).toBeInTheDocument();
    });

    it('shows no upgrades area for a player with none', async () => {
      await openWith({ ada: { upgrades: [], hubCity: null, regionalOffice: null }, ben: { upgrades: ['timetable'] } });
      expect(upgradeTags('Ada')).toBeNull();
      expect(upgradeTags('Ben')).not.toBeNull();
      expect(screen.getByRole('region', { name: "Ada's tray" }).querySelector('.boardUpgrades')).toBeNull();
    });

    it('adds the Service Yard bonus to a Consolidation or better only', async () => {
      await openWith(
        { ada: { engines: ['consolidation', null] }, ben: { engines: ['consolidation', 'mogul'], upgrades: ['service-yard'] } },
        { engines: { '1': ['Atlanta', null] } }
      );
      expect(stats("Ben's Light engine")).toBe('4 + 1 segments·Atlanta');
      expect(stats("Ben's Dark engine")).toBe('3 segments');
      expect(stats("Ada's Light engine")).toBe('4 segments');
    });

    it('keeps a placed token on its row and shows its city', async () => {
      await openWith({}, { engines: { '1': ['Atlanta', null] } });
      const light = screen.getByRole('group', { name: "Ben's Light engine" });
      expect(stats("Ben's Light engine")).toBe('1 segment·Atlanta');
      expect(light.querySelector('.boardToken')).toBeInTheDocument();
      expect(document.querySelector('.boardTrays [data-token="engine-1-0"]')).toBeNull();
    });

    it('shows the city alone for a placed token with no engine type', async () => {
      await openWith({}, { engines: { '1': [null, 'Denver'] } });
      expect(stats("Ben's Dark engine")).toBe('Denver');
    });

    it('follows G as it changes', async () => {
      await openWith();
      act(() => {
        const G = useGameStore.getState().G;
        useGameStore.setState({
          G: { ...G, players: G.players.map(([id, p]) => [id, id === '1' ? { ...p, engines: ['american', null] } : p]) },
        });
      });
      expect(row("Ben's Light engine").getByText('4-4-0 American')).toBeInTheDocument();
    });
  });

  describe('acquisitions (M5)', () => {
    it("converts an acquired railroad's routes to the acquirer's track", async () => {
      const { container } = await renderAt('/board?game=BCDFG');
      await waitFor(() => expect(screen.getByText('Board saved')).toBeInTheDocument());

      // The app's acquire move removes the railroad and adds its cities to the acquirer.
      const { G } = useGameStore.getState();
      act(() => {
        useGameStore.setState({
          G: {
            ...G,
            players: G.players.map(([id, props]) =>
              id === '1' ? [id, { ...props, activeCities: [...props.activeCities, 'Chicago', 'Cleveland', 'Detroit'] }] : [id, props]
            ),
            independentRailroads: {},
          },
        });
      });

      expect(container.querySelectorAll('.mapRoute--indie')).toHaveLength(0);
      expect(container.querySelector('[data-track="Chicago-Cleveland"] [data-owner="1"]')).toBeInTheDocument();
      expect(container.querySelector('[data-track="Chicago-Detroit"] [data-owner="1"]')).toBeInTheDocument();
      await waitFor(() =>
        expect(boardAdapter.rows.get('BCDFG')?.state).toMatchObject({
          track: { 'Chicago-Cleveland': ['1'], 'Chicago-Detroit': ['1'] },
          seenIndependentRailroads: {},
        })
      );
    });
  });
});
