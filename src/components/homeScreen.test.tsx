/// <reference types="@testing-library/jest-dom" />
/**
 * Stage 3 Home (docs/PLAYER_APP_REDESIGN_PLAN.md): contracts and the market as rows valued for
 * the viewing player, the claim sheet with its optional cargo, another player's card, and the
 * money strip, and the toolbar's players and turn strips.
 */
import React from 'react';
import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { moneyValue, railroadTieValue, type Contract } from '../Contract';
import { newPlayerProps } from '../stores/playerDefaults';
import type { GameContext, GameState, PlayerProps } from '../stores/gameStore';
import { formatMoney, formatMoneyChange } from '../utils/money';
import { deliveryBreakdown } from '../rules/finance';
import { ContractRows } from './ContractRows';
import { ClaimSheet } from './ClaimSheet';
import { PlayerSheet } from './PlayerSheet';
import { PlayerToolbar } from './PlayerToolbar';
import { MoneyStrip } from './MoneyStrip';
import { PlayerBoard } from './PlayerBoard';

const player = (props: Partial<PlayerProps> = {}): PlayerProps => ({ ...newPlayerProps('Ada'), ...props });

const contract = (props: Partial<Contract> = {}): Contract => ({
  id: 'k1',
  commodity: 'coal',
  destinationKey: 'Boston',
  type: 'private',
  fulfilled: false,
  playerID: '0',
  creationTime: 0,
  turnsHeld: 0,
  ...props,
});

describe('ContractRows', () => {
  test('shows what the contract pays, whatever the player owes', () => {
    const central = contract({ destinationKey: 'Chicago', commodity: 'cotton' });
    render(<ContractRows contracts={[central]} player={player({ debt: 100000 })} emptyText="" />);
    // Without onSelect, a row is text in a list, not a button.
    const row = within(screen.getByRole('list')).getByRole('listitem');
    expect(within(row).getByText(formatMoney(moneyValue(central)), { selector: 'strong' })).toBeInTheDocument();
    expect(row).not.toHaveTextContent(/debt service/i);
  });

  test("shows a Commodities Exchange's extra tie apart from the contract's own", () => {
    const exchange = player({ upgrades: ['commodities-exchange'], exchangeCommodity: 'coal' });
    const coal = contract({ id: 'a' });
    const base = railroadTieValue(coal);
    const ties = (contracts: Contract[], holder?: PlayerProps) => {
      const { container, unmount } = render(<ContractRows contracts={contracts} player={holder} emptyText="" keepOrder />);
      const shown = [...container.querySelectorAll('.contractRow__ties')].map((e) => e.textContent);
      unmount();
      return shown;
    };
    const word = (n: number) => (n === 1 ? 'tie' : 'ties');
    expect(ties([coal, contract({ id: 'b', commodity: 'wood' })], exchange)[0]).toBe(`${base} + 1 ties`);
    expect(ties([contract({ id: 'b', commodity: 'wood' })], exchange)[0]).not.toContain('+');
    expect(ties([coal], player())).toEqual([`${base} ${word(base)}`]);
    // A delivered contract shows what it earned then, whatever the player owns now.
    expect(ties([{ ...coal, fulfilled: true, exchangeTies: 1 }])).toEqual([`${base} + 1 ties`]);
    expect(ties([{ ...coal, fulfilled: true }], exchange)).toEqual([`${base} ${word(base)}`]);
  });

  test('marks a claimed market contract and an expiring open one', () => {
    render(
      <ContractRows
        contracts={[
          contract({ id: 'm1', type: 'market', playerID: '0' }),
          contract({ id: 'm2', type: 'market', playerID: null, commodity: 'wood', roundsLeft: 2 }),
          contract({ id: 'm3', type: 'market', playerID: null, commodity: 'wine', roundsLeft: 1 }),
        ]}
        player={player()}
       
        emptyText=""
      />
    );
    const row = (name: RegExp) => screen.getAllByRole('listitem').find((li) => name.test(li.textContent ?? ''))!;
    expect(within(row(/Coal to Boston/)).getByText('Market')).toBeInTheDocument();
    expect(row(/Wood to Boston/)).toHaveTextContent('Expires in 2 rounds');
    expect(row(/Wine to Boston/)).toHaveTextContent('Last round before it expires');
  });

  test('tapping a row selects it at once; without onSelect, and fulfilled, rows are not clickable', () => {
    const onSelect = vi.fn();
    render(
      <ContractRows
        contracts={[contract(), contract({ id: 'k2', commodity: 'wood', fulfilled: true })]}
        player={player()}
        onSelect={onSelect}
        emptyText=""
      />
    );
    // A fulfilled contract is text, not a disabled button.
    expect(screen.queryByRole('button', { name: /Wood to Boston/ })).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(2);
    expect(screen.queryByText(/Delivered/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Coal to Boston/ }));
    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ id: 'k1' }));
    expect(screen.queryByRole('menu')).toBeNull();
  });

  test('says so when there are none', () => {
    render(<ContractRows contracts={[]} emptyText="No contracts right now." />);
    expect(screen.getByText('No contracts right now.')).toBeInTheDocument();
  });
});

describe('ClaimSheet', () => {
  const market = contract({ id: 'm1', type: 'market', playerID: null, commodity: 'lead', destinationKey: 'Boston' });

  test('suggests an engine with no cargo recorded, and can claim without recording', () => {
    const onClaim = vi.fn(() => true);
    render(
      <ClaimSheet canAct playerID="0" ties={3}
        contract={market}
        player={player({ engines: ['american', 'mogul'], cargo: ['coal', null] })}
        refusal={null}
        onClaim={onClaim}
        onClose={() => {}}
      />
    );
    const options = screen.getByRole('radiogroup', { name: 'Record cargo' });
    expect(within(options).getByRole('radio', { name: /Dark\s*2-6-0 Mogul/ })).toBeChecked();
    expect(within(options).getByRole('radio', { name: /Light\s*4-4-0 American.*Coal/ })).not.toBeChecked();
    expect(within(options).getByRole('radio', { name: /Dark\s*2-6-0 Mogul.*No cargo/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Claim contract' }));
    expect(onClaim).toHaveBeenLastCalledWith(1);
    fireEvent.click(within(options).getByRole('radio', { name: "Don't record cargo" }));
    fireEvent.click(screen.getByRole('button', { name: 'Claim contract' }));
    expect(onClaim).toHaveBeenLastCalledWith(undefined);
  });

  test("off the player's turn, Claim is disabled; it enables when their turn comes", () => {
    const onClaim = vi.fn(() => true);
    const props = { playerID: '0', ties: 3, contract: market, player: player(), refusal: null, onClaim, onClose: () => {} };
    const { rerender } = render(<ClaimSheet {...props} canAct={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Claim contract' }));
    expect(screen.getByRole('button', { name: 'Claim contract' })).toBeDisabled();
    expect(onClaim).not.toHaveBeenCalled();
    rerender(<ClaimSheet {...props} canAct />);
    expect(screen.getByRole('button', { name: 'Claim contract' })).toBeEnabled();
  });

  test('shows where the commodity is available, also when the claim is refused', () => {
    const { rerender } = render(
      <ClaimSheet canAct playerID="0" ties={3} contract={market} player={player()} refusal={null} onClaim={() => true} onClose={() => {}} />
    );
    expect(screen.getByRole('group', { name: 'Lead · Available in:' })).toHaveTextContent('Butte, Calgary');
    rerender(
      <ClaimSheet canAct playerID="0" ties={3} contract={market} player={player()} refusal="No" onClaim={() => true} onClose={() => {}} />
    );
    expect(screen.getByRole('group', { name: 'Lead · Available in:' })).toBeInTheDocument();
  });

  test('suggests the engine already carrying the commodity, and says so', () => {
    const onClaim = vi.fn(() => true);
    render(
      <ClaimSheet canAct playerID="0" ties={3}
        contract={market}
        player={player({ engines: ['mogul', 'american'], cargo: ['lead', null] })}
        refusal={null}
        onClaim={onClaim}
        onClose={() => {}}
      />
    );
    const options = screen.getByRole('radiogroup', { name: 'Record cargo' });
    expect(within(options).getByRole('radio', { name: /Light\s*2-6-0 Mogul.*Lead/ })).toBeChecked();
    expect(within(options).getByRole('radio', { name: /Dark\s*4-4-0 American/ })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: 'Claim contract' }));
    expect(onClaim).toHaveBeenLastCalledWith(0);
  });

  test('explains why it can’t be claimed instead of offering to', () => {
    render(
      <ClaimSheet canAct playerID="0" ties={3}
        contract={market}
        player={player()}
        refusal="Claiming market contracts needs a Mogul or better."
        onClaim={() => true}
        onClose={() => {}}
      />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('needs a Mogul');
    expect(screen.getByRole('alert')).toHaveClass('sheet__message');
    expect(screen.queryByRole('button', { name: 'Claim contract' })).toBeNull();
  });

  test('counts the bonus of the engine picked for the cargo, and none without cargo', () => {
    const owner = player({ engines: ['prairie', 'mountain'], cargo: [null, null] });
    render(<ClaimSheet canAct playerID="0" ties={3} contract={market} player={owner} refusal={null} onClaim={() => true} onClose={() => {}} />);
    const options = screen.getByRole('radiogroup', { name: 'Record cargo' });
    const shows = (engine: 'prairie' | 'mountain' | null) => {
      const { total } = deliveryBreakdown(owner, market, engine);
      expect(screen.getByText('To your cash').nextSibling).toHaveTextContent(formatMoneyChange(total));
      expect(screen.getByText('Cash').nextSibling).toHaveTextContent(formatMoney(owner.cash + total));
    };

    expect(within(options).getByRole('radio', { name: /Prairie/ })).toBeChecked();
    expect(screen.queryByText(/×1⅓/)).toBeNull();
    shows('prairie');

    fireEvent.click(within(options).getByRole('radio', { name: /Mountain/ }));
    expect(screen.getByText('4-8-2 Mountain ×1⅓')).toBeInTheDocument();
    shows('mountain');

    fireEvent.click(within(options).getByRole('radio', { name: "Don't record cargo" }));
    expect(screen.queryByText(/×1⅓/)).toBeNull();
    shows(null);
  });

  test('summarizes the delivery, with cash and ties before and after', () => {
    const central = contract({ id: 'm2', type: 'market', playerID: null, commodity: 'cotton', destinationKey: 'Chicago' });
    render(
      <ClaimSheet canAct playerID="0" ties={3} contract={central} player={player({ debt: 10000 })} refusal={null} onClaim={() => true} onClose={() => {}} />
    );
    const value = moneyValue(central);
    expect(screen.getByText('Contract value').nextSibling).toHaveTextContent(formatMoney(value));
    expect(screen.queryByText('Debt service')).toBeNull();
    expect(screen.getByText('To your cash').nextSibling).toHaveTextContent(formatMoneyChange(value));
    expect(screen.getByText('Railroad ties')).toBeInTheDocument();
  });

  test('says when an expiring contract leaves the market, also when it can’t be claimed', () => {
    const expiring = { ...market, roundsLeft: 2 };
    const { rerender } = render(
      <ClaimSheet canAct playerID="0" ties={3} contract={expiring} player={player()} refusal={null} onClaim={() => true} onClose={() => {}} />
    );
    expect(screen.getByText(/to fulfill it\. Contract will expire and be removed from the market in 2 rounds\./)).toBeInTheDocument();
    rerender(
      <ClaimSheet canAct playerID="0" ties={3} contract={{ ...market, roundsLeft: 1 }} player={player()} refusal="No." onClaim={() => true} onClose={() => {}} />
    );
    expect(screen.getByRole('alert')).toHaveTextContent('No. Contract will expire and be removed from the market in 1 round.');
  });
});

describe('PlayerSheet', () => {
  const ben = (props: Partial<PlayerProps> = {}) =>
    player({
      name: 'Ben',
      cash: 8000,
      debt: 15000,
      engines: ['american', 'mogul'],
      cargo: ['grain', null],
      upgrades: ['upgraded-stations', 'railyard'],
      hubCity: 'Atlanta',
      ...props,
    });

  test("shows another player's standing, engines, contracts (private and claimed), upgrades and fulfilled contracts", () => {
    const G = {
      players: [['1', ben()]],
      contracts: [
        contract({ id: 'p1', playerID: '1', commodity: 'cotton', destinationKey: 'Boston' }),
        contract({ id: 'm1', type: 'market', playerID: '1', commodity: 'imports', destinationKey: 'Richmond' }),
        contract({ id: 'f1', playerID: '1', fulfilled: true }),
      ],
      independentRailroads: {},
    } as unknown as GameState;
    render(<PlayerSheet G={G} playerID="1" onClose={() => {}} />);
    const sheet = screen.getByRole('dialog', { name: 'Ben' });
    // Groups, not landmarks: a dialog's parts don't belong in the landmark list.
    expect(within(sheet).queryAllByRole('region')).toEqual([]);
    const section = (name: string) => within(sheet).getByRole('group', { name });
    const standing = section('Standing');
    expect(within(standing).getByText('$8K')).toBeInTheDocument();
    expect(within(standing).getByText('$15K')).toBeInTheDocument();
    expect(within(standing).getByText('Delivered').nextElementSibling).toHaveTextContent('1');
    expect(sheet).not.toHaveTextContent(/debt service/i);
    const train = section('Trains');
    expect(within(train).getByText('Grain')).toBeInTheDocument();
    expect(within(train).getByText('No cargo')).toBeInTheDocument();
    // Another player's contracts are text to read, not buttons.
    const contracts = section('Contracts');
    expect(within(contracts).queryAllByRole('button')).toEqual([]);
    expect(within(contracts).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      expect.stringMatching(/^Cotton to Boston/),
      expect.stringMatching(/^Imports to Richmond/),
    ]);
    const delivered = section('Delivered');
    expect(within(delivered).getAllByRole('listitem')).toHaveLength(1);
    expect(within(sheet).getByText('Hub · Atlanta')).toBeInTheDocument();
    expect(within(sheet).getByText('Railyard')).toBeInTheDocument();
  });

  test('without money (setup), hides cash and debt', () => {
    const G = { players: [['1', ben()]], contracts: [], independentRailroads: {} } as unknown as GameState;
    render(<PlayerSheet G={G} playerID="1" showMoney={false} onClose={() => {}} />);
    const standing = screen.getByRole('group', { name: 'Standing' });
    expect(within(standing).queryByText('Cash')).toBeNull();
    expect(within(standing).queryByText('Debt')).toBeNull();
    expect(within(standing).queryByText('$8K')).toBeNull();
    expect(within(standing).getByText('Ties')).toBeInTheDocument();
  });
});

describe('PlayerToolbar', () => {
  test("lists each other player's ties, not their money, and opens their card when pressed", () => {
    const onOpenPlayer = vi.fn();
    const G = {
      players: [
        ['0', player({ name: 'Ada' })],
        ['1', player({ name: 'Ben', cash: 21000, debt: 15000 })],
      ],
      contracts: [contract({ id: 'f1', playerID: '1', fulfilled: true })],
      independentRailroads: {},
    } as unknown as GameState;
    const ctx = { phase: 'play', currentPlayer: '0', playOrder: ['0', '1'], playOrderPos: 0, numPlayers: 2, turn: 1, round: 1 } as GameContext;
    render(<PlayerToolbar G={G} ctx={ctx} playerID="0" startingContractExists currentPhase="play" onOpenPlayer={onOpenPlayer} />);
    const ben = screen.getByRole('button', { name: /^Ben, \d+ ties?\. Show their board$/ });
    expect(ben).not.toHaveTextContent('$');
    fireEvent.click(ben);
    expect(onOpenPlayer).toHaveBeenCalledWith('1');
    expect(screen.queryByRole('button', { name: '+M' })).toBeNull();
  });

  const table = (currentPlayer: string, debt = 0) => ({
    G: {
      players: [
        ['0', player({ name: 'Ada', cash: 14000, debt })],
        ['1', player({ name: 'Ben' })],
        ['2', player({ name: 'Cy' })],
      ],
      contracts: [contract({ id: 'f1', playerID: '0', fulfilled: true })],
      independentRailroads: {},
    } as unknown as GameState,
    ctx: { phase: 'play', currentPlayer, playOrder: ['1', '0', '2'], playOrderPos: 0, numPlayers: 3, turn: 1, round: 1 } as GameContext,
  });

  test('lists every player in play order, the viewer included', () => {
    const { G, ctx } = table('1');
    render(<PlayerToolbar G={G} ctx={ctx} playerID="0" startingContractExists currentPhase="play" />);
    const seats = document.querySelectorAll('.playerToolbar__seat');
    expect(Array.from(seats).map((seat) => seat.getAttribute('aria-label'))).toEqual([
      'Ben, 0 ties, current turn. Show their board',
      'You, 1 tie',
      'Cy, 0 ties. Show their board',
    ]);
  });

  test("says whose turn it is off the player's turn, and shows Undo, Actions and End Turn on it", () => {
    const { G, ctx } = table('1');
    const { rerender } = render(<PlayerToolbar G={G} ctx={ctx} playerID="0" startingContractExists currentPhase="play" />);
    expect(screen.getByText("Ben's turn")).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'End Turn' })).toBeNull();
    rerender(<PlayerToolbar G={G} ctx={{ ...ctx, currentPlayer: '0' }} playerID="0" startingContractExists currentPhase="play" />);
    expect(screen.queryByText("Ben's turn")).toBeNull();
    expect(screen.getByRole('button', { name: 'Undo all actions this turn' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Actions' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'End Turn' })).toBeInTheDocument();
  });

  test("in setup, says whose turn it is and shows no turn buttons", () => {
    const { G, ctx } = table('0');
    render(<PlayerToolbar G={G} ctx={{ ...ctx, phase: 'setup' }} playerID="0" startingContractExists={false} currentPhase="setup" />);
    expect(screen.getByText('Your turn')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'End Turn' })).toBeNull();
    expect(screen.queryByRole('button', { name: /^Round/ })).toBeNull();
  });
});

describe('MoneyStrip', () => {
  test('shows cash and debt, even with no debt, and the whole strip opens and closes Loans', () => {
    const onToggleLoans = vi.fn();
    const strip = (isLoansOpen: boolean) => (
      <MoneyStrip player={player({ cash: 14000 })} showMoney isLoansOpen={isLoansOpen} onToggleLoans={onToggleLoans} />
    );
    const { rerender } = render(strip(false));
    const money = screen.getByRole('group', { name: 'Your money' });
    expect(money).toHaveTextContent('Cash $14K');
    expect(money).toHaveTextContent('$0K debt');
    const button = within(money).getByRole('button', { name: 'Cash $14K Loans $0K debt' });
    expect(money.children).toHaveLength(1);
    expect(button).toHaveAttribute('aria-expanded', 'false');
    fireEvent.click(within(button).getByText('$14K'));
    expect(onToggleLoans).toHaveBeenCalledTimes(1);
    rerender(strip(true));
    expect(button).toHaveAttribute('aria-expanded', 'true');
    fireEvent.click(button);
    expect(onToggleLoans).toHaveBeenCalledTimes(2);
  });

  test("in setup, shows the player's name instead of money", () => {
    render(<MoneyStrip player={player()} showMoney={false} isLoansOpen={false} onToggleLoans={() => {}} />);
    expect(within(screen.getByRole('group', { name: 'Your money' })).getByText('Ada')).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('PlayerBoard (Home)', () => {
  test('lists the player’s train and contracts, then the market, upgrades and fulfilled contracts', () => {
    const G = {
      players: [['0', player({ hubCity: 'Boston' })]],
      contracts: [
        contract({ id: 'p1' }),
        contract({ id: 'm1', type: 'market', playerID: null, commodity: 'wine' }),
        contract({ id: 'f1', fulfilled: true, commodity: 'wood' }),
      ],
      independentRailroads: {},
    } as unknown as GameState;
    const ctx = { phase: 'play', currentPlayer: '0', playOrder: ['0'], playOrderPos: 0, numPlayers: 1, turn: 1, round: 1 } as GameContext;
    render(
      <PlayerBoard
        G={G}
        ctx={ctx}
        playerID="0"
        startingContractExists
        currentPhase="play"
        onToggleFulfilled={() => {}}
        onClaimContract={() => {}}
      />
    );
    // Each section is named by its heading.
    const sections = screen.getAllByRole('region').map((r) => document.getElementById(r.getAttribute('aria-labelledby')!)?.textContent);
    expect(sections).toEqual(['Your trains', 'Your contracts', 'Market', 'Upgrades', 'Delivered']);
    expect(screen.getByRole('heading', { level: 2, name: 'Market' })).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Market' })).getByText('Wine to Boston')).toBeInTheDocument();
    expect(within(screen.getByRole('region', { name: 'Upgrades' })).getByText('Hub · Boston')).toBeInTheDocument();
  });

  test('leaves out upgrades and fulfilled contracts until the player has either', () => {
    const ctx = { phase: 'play', currentPlayer: '0', playOrder: ['0'], playOrderPos: 0, numPlayers: 1, turn: 1, round: 1 } as GameContext;
    const board = (props: Partial<PlayerProps>, contracts: Contract[]) => (
      <PlayerBoard
        G={{ players: [['0', player(props)]], contracts, independentRailroads: {} } as unknown as GameState}
        ctx={ctx}
        playerID="0"
        startingContractExists
        currentPhase="play"
        onToggleFulfilled={() => {}}
      />
    );
    const regions = () => screen.getAllByRole('region').map((r) => document.getElementById(r.getAttribute('aria-labelledby')!)?.textContent);
    const { rerender } = render(board({}, [contract()]));
    expect(regions()).toEqual(['Your trains', 'Your contracts', 'Market']);
    rerender(board({}, [contract({ fulfilled: true })]));
    expect(regions()).toEqual(['Your trains', 'Your contracts', 'Market', 'Upgrades', 'Delivered']);
    rerender(board({ upgrades: ['timetable'] }, []));
    expect(regions()).toEqual(['Your trains', 'Your contracts', 'Market', 'Upgrades', 'Delivered']);
  });

  test('lists expiring market contracts first, soonest to expire at the top', () => {
    const market = (id: string, commodity: string, creationTime: number, roundsLeft?: number) =>
      contract({ id, type: 'market', playerID: null, commodity, creationTime, roundsLeft });
    // Creation times run opposite to expiry, so the rows can't just be oldest first.
    const G = {
      players: [['0', player()]],
      contracts: [market('m1', 'fish', 4), market('m2', 'coal', 2, 3), market('m3', 'wine', 1), market('m4', 'wood', 3, 1)],
      independentRailroads: {},
    } as unknown as GameState;
    const ctx = { phase: 'play', currentPlayer: '0', playOrder: ['0'], playOrderPos: 0, numPlayers: 1, turn: 1, round: 1 } as GameContext;
    render(
      <PlayerBoard
        G={G}
        ctx={ctx}
        playerID="0"
        startingContractExists
        currentPhase="play"
        onToggleFulfilled={() => {}}
        onClaimContract={() => {}}
      />
    );
    const rows = within(screen.getByRole('region', { name: 'Market' })).getAllByRole('button');
    expect(rows.map((r) => r.textContent?.match(/^(\w+) to/)?.[1])).toEqual(['Wood', 'Coal', 'Wine', 'Fish']);
  });
});

describe('Contract rows: ranges and empty states (review fixes)', () => {
  test('shows a range when the player’s engines would pay differently', () => {
    const c = contract();
    const value = moneyValue(c);
    render(<ContractRows contracts={[c]} player={player({ engines: ['mountain', 'prairie'] })} emptyText="" />);
    const bonus = Math.floor((value * 4) / 3 / 1000) * 1000;
    expect(screen.getByTitle('Depends on which engine delivers')).toHaveTextContent(`${formatMoney(value)}–${formatMoney(bonus)}`);
  });

  test("engine names open Buy engine off turn too, but not at game end", () => {
    const onOpenBuyEngine = vi.fn();
    const board = (currentPlayer: string, phase: 'play' | 'game-end') => (
      <PlayerBoard
        G={{ players: [['0', player({ engines: ['american', null] })], ['1', player()]], contracts: [], independentRailroads: {} } as unknown as GameState}
        ctx={{ phase, currentPlayer, playOrder: ['0', '1'], playOrderPos: 0, numPlayers: 2, turn: 1, round: 1 } as GameContext}
        playerID="0"
        startingContractExists
        currentPhase={phase}
        onToggleFulfilled={() => {}}
        onOpenBuyEngine={onOpenBuyEngine}
      />
    );
    const { rerender } = render(board('1', 'play'));
    fireEvent.click(screen.getByRole('button', { name: '4-4-0 American' }));
    expect(onOpenBuyEngine).toHaveBeenLastCalledWith(0);
    fireEvent.click(screen.getByRole('button', { name: 'No engine' }));
    expect(onOpenBuyEngine).toHaveBeenLastCalledWith(1);
    // Off turn, cargo stays read-only.
    expect(screen.queryByRole('button', { name: /engine cargo/ })).toBeNull();
    rerender(board('0', 'game-end'));
    expect(screen.queryByRole('button', { name: '4-4-0 American' })).toBeNull();
  });

  test('an empty market says the market is closed only before anyone owns a Mogul', () => {
    const board = (engines: PlayerProps['engines']) => (
      <PlayerBoard
        G={{ players: [['0', player({ engines })]], contracts: [], independentRailroads: {} } as unknown as GameState}
        ctx={{ phase: 'play', currentPlayer: '0', playOrder: ['0'], playOrderPos: 0, numPlayers: 1, turn: 1, round: 1 } as GameContext}
        playerID="0"
        startingContractExists
        currentPhase="play"
        onToggleFulfilled={() => {}}
      />
    );
    const { rerender } = render(board(['american', null]));
    expect(screen.getByText('The market opens when someone buys a 2-6-0 Mogul.')).toBeInTheDocument();
    rerender(board(['mogul', null]));
    expect(screen.getByText('No open market contracts.')).toBeInTheDocument();
  });
});
