/// <reference types="@testing-library/jest-dom" />
/**
 * Stage 4 round report (docs/PLAYER_APP_REDESIGN_PLAN.md): the sheet, and when it opens by
 * itself on this device.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { act, cleanup, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import { moneyValue, type Contract } from '../Contract';
import { formatMoney } from '../utils/money';
import { newPlayerProps } from '../stores/playerDefaults';
import type { GameContext, GameState, PlayerProps, RoundReport } from '../stores/gameStore';
import { useRoundReport } from '../hooks/useRoundReport';
import { WoodAndSteelState } from '../Board';
import { GameProvider } from '../providers/GameProvider';
import { useGameStore } from '../stores/gameStore';
import { PlayerToolbar } from './PlayerToolbar';
import { RoundReportSheet } from './RoundReportSheet';

const report = (overrides: Partial<RoundReport> = {}): RoundReport => ({
  round: 2,
  routesAdded: { 'Erie Railroad': ['Cleveland-Detroit'] },
  marketExpired: [{ id: 'x', commodity: 'cattle', destinationKey: 'Boston' }],
  marketAdded: [{ id: 'n', commodity: 'wine', destinationKey: 'Denver' }],
  marketLastRound: [],
  ...overrides,
});

const lastRound: Contract = {
  id: 'l',
  commodity: 'coal',
  destinationKey: 'Atlanta',
  type: 'market',
  fulfilled: false,
  playerID: null,
  creationTime: 0,
  turnsHeld: null,
  roundsLeft: 1,
};

const G = {
  contracts: [lastRound],
  players: [
    ['0', newPlayerProps('Ada')],
    ['1', newPlayerProps('Bo')],
  ],
  independentRailroads: {
    'Erie Railroad': {
      name: 'Erie Railroad',
      routes: [
        { key: 'Cleveland-Pittsburgh', addedInRound: 1 },
        { key: 'Cleveland-Detroit', addedInRound: 2 },
      ],
    },
  },
} as GameState;

const ctx: GameContext = {
  phase: 'play',
  currentPlayer: '0',
  numPlayers: 2,
  playOrder: ['0', '1'],
  playOrderPos: 0,
  turn: 6,
  round: 3,
};

describe('RoundReportSheet', () => {
  test('shows each railroad that grew on its own map, the market changes, and who starts next', () => {
    render(
      <RoundReportSheet playerID="0" report={report()} G={G} ctx={ctx} autoOpen onAutoOpenChange={() => {}} onClose={() => {}} />
    );
    expect(screen.getByRole('heading', { name: 'End of round 2' })).toBeInTheDocument();
    expect(screen.getByText('Erie Railroad')).toBeInTheDocument();
    expect(screen.getByText(/2 routes · \$/)).toBeInTheDocument();
    expect(
      screen.getByRole('img', {
        name: 'Erie Railroad: existing routes Cleveland – Pittsburgh; new route Cleveland – Detroit',
      })
    ).toBeInTheDocument();
    expect(screen.getByText('New: Cleveland – Detroit')).toBeInTheDocument();
    expect(within(screen.getByText('Cattle to Boston').parentElement!).getByText('Expired')).toBeInTheDocument();
    expect(screen.getByText('New: Wine to Denver')).toBeInTheDocument();
    // A new market contract shows its face value, not what it would pay the viewing player.
    expect(
      within(screen.getByText('New: Wine to Denver').parentElement!).getByText(
        formatMoney(moneyValue({ commodity: 'wine', destinationKey: 'Denver' }))
      )
    ).toBeInTheDocument();
    expect(within(screen.getByText('Coal to Atlanta').parentElement!).getByText('Last round')).toBeInTheDocument();
    expect(screen.getByText('Round 3 starts with')).toBeInTheDocument();
    expect(screen.getByText('Ada')).toBeInTheDocument();
  });

  test('says when no railroad grew, and leaves out an empty market section', () => {
    render(
      <RoundReportSheet
        playerID="0"
        report={report({ routesAdded: {}, marketExpired: [], marketAdded: [] })}
        G={{ ...G, contracts: [] }}
        ctx={ctx}
        autoOpen
        onAutoOpenChange={() => {}}
        onClose={() => {}}
      />
    );
    expect(screen.getByText('No independent railroads grew.')).toBeInTheDocument();
    expect(screen.queryByText('Market')).not.toBeInTheDocument();
  });

  describe('debt service', () => {
    const show = (round: number, ada: Partial<PlayerProps> = {}, debtService?: RoundReport['debtService']) => {
      const game = { ...G, players: [['0', { ...newPlayerProps('Ada'), ...ada }], ['1', newPlayerProps('Bo')]] } as GameState;
      render(
        <RoundReportSheet
          playerID="0"
          report={report({ round, ...(debtService && { debtService }) })}
          G={game}
          ctx={{ ...ctx, round: round + 1 }}
          autoOpen
          onAutoOpenChange={() => {}}
          onClose={() => {}}
        />
      );
      return screen.getByRole('region', { name: 'Debt service' });
    };
    const isHighlighted = (box: HTMLElement) => box.querySelector('.debtService--due') !== null;

    test('comes before the independent railroads, and says when it is next due and what the player would pay', () => {
      const box = show(2, { debt: 20000 });
      expect(box.compareDocumentPosition(screen.getByText('Erie Railroad')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      expect(box).toHaveTextContent('Next due: the end of round 5.');
      expect(box).toHaveTextContent('At your current debt: $2K.');
      expect(isHighlighted(box)).toBe(false);
    });

    test('stands out when the round starting now ends with it, with a warning only for a player who is short', () => {
      const box = show(4, { debt: 30000, cash: 1000 });
      expect(box).toHaveTextContent('Due at the end of round 5.');
      expect(box).toHaveTextContent("You're $2K short.");
      expect(isHighlighted(box)).toBe(true);
    });

    test('a player with the cash, or without debt, gets no warning', () => {
      expect(show(4, { debt: 30000, cash: 3000 })).not.toHaveTextContent('short');
      cleanup();
      expect(show(4, { cash: 0 })).toHaveTextContent("You have no debt, so you'd pay nothing.");
    });

    test('says a player is bankrupt and choosing, then what they sold and what it changed', () => {
      const bankrupt = { paid: 3000, borrowed: 0, shortfall: 2000 };
      expect(show(9, {}, { '1': bankrupt })).toHaveTextContent('Bo is bankrupt: −5 railroad ties. Choosing segments to sell.');
      cleanup();
      const box = show(9, {}, {
        '1': {
          ...bankrupt,
          borrowed: 5000,
          sold: [{ key: 'Boise-Portland', value: 4000 }],
          cutOff: [{ city: 'Milwaukee', nearest: ['Chicago', 'Des Moines'] }],
          westCoastLost: true,
        },
      });
      expect(box).not.toHaveTextContent('Choosing');
      expect(within(box).getByRole('list', { name: 'Segments Bo sold' })).toHaveTextContent('$4K');
      expect(box).toHaveTextContent('Erase it from the map.');
      expect(box).toHaveTextContent('An engine in Milwaukee must move to Chicago or Des Moines.');
      expect(box).toHaveTextContent('$5K went on Bo’s debt.');
      expect(box).toHaveTextContent('Bo lost the West Coast bonus. Nobody will score it.');
    });

    test('after round 5, lists what everyone paid, and says the next is after round 9', () => {
      const box = show(5, {}, { '0': { paid: 0, borrowed: 0 }, '1': { paid: 3000, borrowed: 5000 } });
      expect(box).toHaveTextContent('Charged at the end of round 5');
      expect(within(box).getByText('Ada').parentElement).toHaveTextContent('Ada$0');
      expect(within(box).getByText('Bo').parentElement).toHaveTextContent('Bo$3K');
      expect(within(box).getAllByText(/Borrowed/)).toHaveLength(1);
      expect(box).toHaveTextContent('Borrowed $5K to pay it.');
      expect(box).toHaveTextContent('Next due: the end of round 9, and every round after.');
      expect(isHighlighted(box)).toBe(false);
    });

    test('after round 8, and again after each round from 9', () => {
      expect(show(8)).toHaveTextContent('Due at the end of round 9, and every round after.');
      cleanup();
      const box = show(9, {}, { '0': { paid: 1000, borrowed: 0 } });
      expect(box).toHaveTextContent('Due again at the end of round 10.');
      expect(isHighlighted(box)).toBe(true);
    });
  });

  test('its switch turns opening after every round off and on', () => {
    const onAutoOpenChange = vi.fn();
    render(
      <RoundReportSheet playerID="0" report={report()} G={G} ctx={ctx} autoOpen onAutoOpenChange={onAutoOpenChange} onClose={() => {}} />
    );
    const toggle = screen.getByRole('switch', { name: 'Open this after every round' });
    expect(toggle).toBeChecked();
    fireEvent.click(toggle);
    expect(onAutoOpenChange).toHaveBeenCalledWith(false);
  });

  test('round 0 is the start-of-game report: every railroad with its starting routes, who goes first, no debt service, no switch', () => {
    render(
      <RoundReportSheet
        playerID="0"
        report={report({ round: 0, routesAdded: {}, marketExpired: [], marketAdded: [] })}
        G={{ ...G, contracts: [] }}
        ctx={{ ...ctx, round: 1 }}
        autoOpen
        onAutoOpenChange={() => {}}
        onClose={() => {}}
      />
    );
    expect(screen.getByRole('heading', { name: 'Start of game' })).toBeInTheDocument();
    expect(screen.getByText('Erie Railroad')).toBeInTheDocument();
    expect(
      screen.getByRole('img', { name: 'Erie Railroad: starting routes Cleveland – Pittsburgh, Cleveland – Detroit' })
    ).toBeInTheDocument();
    // No route count or price in a starting railroad's header.
    expect(screen.queryByText(/routes? · \$/)).not.toBeInTheDocument();
    expect(screen.getByText('Going first')).toBeInTheDocument();
    expect(screen.getByText('Ada')).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Debt service' })).not.toBeInTheDocument();
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
  });
});

describe('useRoundReport', () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => window.localStorage.clear());

  test('opens a new report with news by itself, once', () => {
    const { result, rerender } = renderHook(({ r }) => useRoundReport(r, 'ABCDE'), {
      initialProps: { r: undefined as RoundReport | undefined },
    });
    expect(result.current.isOpen).toBe(false);
    rerender({ r: report() });
    expect(result.current.isOpen).toBe(true);
    expect(result.current.unseen).toBe(false);
    act(() => result.current.close());
    rerender({ r: report() });
    expect(result.current.isOpen).toBe(false);
  });

  test('opens again when a bankrupt player sells track', () => {
    const charge = { paid: 3000, borrowed: 0, shortfall: 2000 };
    const { result, rerender } = renderHook(({ r }) => useRoundReport(r, 'ABCDE'), {
      initialProps: { r: report({ debtService: { '0': charge } }) },
    });
    act(() => result.current.close());
    rerender({ r: report({ debtService: { '0': { ...charge, sold: [] } } }) });
    expect(result.current.isOpen).toBe(true);
  });

  test('opening by itself closes Loans, so the money strip can open Loans over the report', () => {
    useGameStore.getState().resetState(2);
    useGameStore.setState((s) => ({ ctx: { ...s.ctx, phase: 'play', currentPlayer: '1', playOrder: ['0', '1'], playOrderPos: 1 } }));
    render(
      <GameProvider playerID="0">
        <WoodAndSteelState gameManager={{ currentGameCode: 'ABCDE' }} />
      </GameProvider>
    );
    const strip = within(screen.getByRole('group', { name: 'Your money' })).getByRole('button');
    fireEvent.click(strip);
    expect(screen.getByRole('dialog', { name: 'Loans' })).toBeInTheDocument();
    act(() => useGameStore.setState((s) => ({ G: { ...s.G, roundReport: report() } })));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.queryByRole('dialog', { name: 'Loans' })).toBeNull();
    expect(strip).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(strip);
    expect(screen.getByRole('dialog', { name: 'Loans' })).toBeInTheDocument();
    expect(screen.getAllByRole('dialog')).toHaveLength(2);
  });

  test('with the switch off, leaves a new report unseen until it is opened', () => {
    const { result, rerender } = renderHook(({ r }) => useRoundReport(r, 'ABCDE'), {
      initialProps: { r: undefined as RoundReport | undefined },
    });
    act(() => result.current.setAutoOpen(false));
    rerender({ r: report() });
    expect(result.current.isOpen).toBe(false);
    expect(result.current.unseen).toBe(true);
    act(() => result.current.open());
    expect(result.current.isOpen).toBe(true);
    expect(result.current.unseen).toBe(false);
    expect(window.localStorage.getItem('woodAndSteel.roundReport.autoOpen')).toBe('false');
  });

  test('opens a report whose only news is a market contract entering its last round', () => {
    const { result } = renderHook(() =>
      useRoundReport(
        report({
          routesAdded: {},
          marketExpired: [],
          marketAdded: [],
          marketLastRound: [{ id: 'l', commodity: 'coal', destinationKey: 'Atlanta' }],
        }),
        'ABCDE'
      )
    );
    expect(result.current.isOpen).toBe(true);
  });

  test("doesn't open a report with no news, and doesn't flag it", () => {
    const { result } = renderHook(() =>
      useRoundReport(report({ routesAdded: {}, marketExpired: [], marketAdded: [] }), 'ABCDE')
    );
    expect(result.current.isOpen).toBe(false);
    expect(result.current.unseen).toBe(false);
  });

  test('opens the start-of-game report even with the switch off', () => {
    window.localStorage.setItem('woodAndSteel.roundReport.autoOpen', 'false');
    const { result } = renderHook(() =>
      useRoundReport(report({ round: 0, routesAdded: {}, marketExpired: [], marketAdded: [] }), 'ABCDE')
    );
    expect(result.current.isOpen).toBe(true);
    expect(result.current.unseen).toBe(false);
  });

  test('remembers per game which report this device has seen', () => {
    window.localStorage.setItem('woodAndSteel.roundReport.seen.ABCDE', '2');
    const { result } = renderHook(() => useRoundReport(report(), 'ABCDE'));
    expect(result.current.isOpen).toBe(false);
    const other = renderHook(() => useRoundReport(report(), 'FGHJK'));
    expect(other.result.current.isOpen).toBe(true);
  });
});

describe('round label', () => {
  test('shows the round, opens the report, and has a dot while one is unseen', () => {
    const onOpen = vi.fn();
    const { container } = render(
      <PlayerToolbar
        G={G}
        ctx={{ ...ctx, currentPlayer: '1' }}
        playerID="0"
        startingContractExists
        currentPhase="play"
        onOpenRoundReport={onOpen}
        roundReportUnseen
      />
    );
    const label = screen.getByRole('button', { name: 'Round 3, new round report' });
    expect(container.querySelector('.playerToolbar__roundDot')).not.toBeNull();
    fireEvent.click(label);
    expect(onOpen).toHaveBeenCalled();
  });

  test('is disabled before the first report', () => {
    render(<PlayerToolbar G={G} ctx={ctx} playerID="0" startingContractExists currentPhase="play" />);
    expect(screen.getByRole('button', { name: 'Round 3' })).toBeDisabled();
  });
});
