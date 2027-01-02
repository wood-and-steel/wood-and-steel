/// <reference types="@testing-library/jest-dom" />
/**
 * The Stage 2 sheets (docs/PLAYER_APP_REDESIGN_PLAN.md): the delivery receipt shows only the
 * lines that apply; Loans shows when debt service is due, what a
 * loan costs and only the repayments the rules allow; Build track in a game that doesn't record track
 * (see buyTrackSheet.test.tsx for one that does) refuses more than the cash.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { cleanup, createEvent, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { moneyValue, railroadTieValue, type Contract } from '../Contract';
import { newPlayerProps } from '../stores/playerDefaults';
import type { PlayerProps } from '../stores/gameStore';
import type { Moves } from '../stores/moves';
import { DeliveryReceipt } from './DeliveryReceipt';
import { LoansSheet } from './LoansSheet';
import { ActionsSheet } from './ActionsSheet';
import { EnginesPanel } from './EnginesPanel';
import { formatMoney } from '../utils/money';
import { RadioOption, Sheet } from './Sheet';
import { EditPlaytestDialog } from './EditPlaytestDialog';
import { ENGINE_TYPES } from '../rules/playerBoard';
import { UPGRADE_KEYS, UPGRADE_NAMES, UPGRADE_PRICES } from '../rules/rulesData';

const player = (props: Partial<PlayerProps> = {}): PlayerProps => ({ ...newPlayerProps('Ada'), ...props });
const noPlan = { segments: [], setSegments: () => {} };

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

describe('DeliveryReceipt', () => {
  test('with no bonuses, shows the value and the total only', () => {
    const c = contract();
    render(<DeliveryReceipt canAct playerID="0" contract={c} player={player()} ties={3} onDeliver={() => true} onClose={() => {}} />);
    expect(screen.getByText('Contract value')).toBeInTheDocument();
    expect(screen.queryByText('Debt service')).toBeNull();
    expect(screen.queryByText('Upgraded Stations')).toBeNull();
    expect(screen.queryByRole('radiogroup')).toBeNull();
    expect(screen.getByText('To your cash').nextSibling).toHaveTextContent(`+${formatMoney(moneyValue(c))}`);
    expect(screen.getByRole('button', { name: 'Deliver and choose a new contract' })).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Coal · Available in:' })).toHaveTextContent('Atlanta, Butte, Calgary');
  });

  test("counts a Commodities Exchange's extra tie, on a line of its own", () => {
    const c = contract();
    const base = railroadTieValue(c);
    const receipt = (holder: PlayerProps) => (
      <DeliveryReceipt canAct playerID="0" contract={c} player={holder} ties={3} onDeliver={() => true} onClose={() => {}} />
    );
    const { rerender } = render(receipt(player()));
    expect(screen.queryByText('Ties with your Exchange')).toBeNull();
    expect(screen.getByText('Railroad ties').nextSibling).toHaveTextContent(`3 → ${3 + base}`);
    rerender(receipt(player({ upgrades: ['commodities-exchange'], exchangeCommodity: 'coal' })));
    expect(screen.getByText('Ties with your Exchange').nextSibling).toHaveTextContent(`${base} + 1`);
    expect(screen.getByText('Railroad ties').nextSibling).toHaveTextContent(`3 → ${4 + base}`);
  });

  test("off the player's turn, Deliver is disabled but the map still opens; it enables when their turn comes", () => {
    const onDeliver = vi.fn(() => true);
    const props = { playerID: '0', contract: contract(), player: player(), ties: 3, onDeliver, onClose: () => {} };
    const { rerender } = render(<DeliveryReceipt {...props} canAct={false} />);
    const deliver = screen.getByRole('button', { name: 'Deliver and choose a new contract' });
    expect(deliver).toBeDisabled();
    fireEvent.click(deliver);
    expect(onDeliver).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Map of where Coal is available' }));
    expect(screen.getByRole('dialog', { name: 'Coal · Available in' })).toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog', { name: 'Coal · Available in' })).getByRole('button', { name: 'Close' }));

    rerender(<DeliveryReceipt {...props} canAct />);
    expect(screen.getByRole('button', { name: 'Deliver and choose a new contract' })).toBeEnabled();
  });

  test('asks which engine delivered only when they pay differently, and shows the bonus lines', () => {
    const onDeliver = vi.fn(() => true);
    const c = contract({ type: 'market' });
    render(
      <DeliveryReceipt canAct playerID="0"
        contract={c}
        player={player({ engines: ['prairie', 'mountain'], upgrades: ['upgraded-stations'] })}
        ties={0}
        onDeliver={onDeliver}
        onClose={() => {}}
      />
    );
    const engines = screen.getByRole('radiogroup', { name: 'Delivering engine' });
    expect(screen.queryByText(/×1⅓/)).toBeNull();
    fireEvent.click(within(engines).getByRole('radio', { name: /Mountain/ }));
    expect(screen.getByText('4-8-2 Mountain ×1⅓')).toBeInTheDocument();
    expect(screen.getByText('Upgraded Stations')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Deliver' }));
    expect(onDeliver).toHaveBeenCalledWith(1);
  });

  test('takes no debt service, and never blocks a delivery for cash', () => {
    const c = contract({ destinationKey: 'Chicago', commodity: 'cotton' });
    render(
      <DeliveryReceipt canAct playerID="0" contract={c} player={player({ cash: 0, debt: 200000 })} ties={0} onDeliver={() => true} onClose={() => {}} />
    );
    expect(screen.queryByText('Debt service')).toBeNull();
    expect(screen.getByText('To your cash').nextSibling).toHaveTextContent(`+${formatMoney(moneyValue(c))}`);
    expect(screen.getByRole('button', { name: /Deliver/ })).toBeEnabled();
  });
});

describe('LoansSheet', () => {
  test('borrowing steps by $5K and shows cash, debt and debt service before and after', () => {
    const onBorrow = vi.fn(() => true);
    render(<LoansSheet round={3} player={player({ debt: 10000 })} isMyTurn onBorrow={onBorrow} onRepay={() => true} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Borrow $5K more' }));
    expect(screen.getByText('Debt service').nextSibling).toHaveTextContent('$1K → $2K');
    fireEvent.click(screen.getByRole('button', { name: 'Borrow $10K' }));
    expect(onBorrow).toHaveBeenCalledWith(10000);
  });

  test.each([
    [3, 5],
    [5, 5],
    [6, 9],
    [9, 9],
    [14, 14],
  ])('in round %i, says debt service is next due at the end of round %i', (round, next) => {
    render(<LoansSheet round={round} player={player()} isMyTurn={false} onBorrow={() => true} onRepay={() => true} onClose={() => {}} />);
    expect(screen.getByText(/^Debt service is due at the end of round 5, then round 9 and every following round\./)).toHaveTextContent(`Next: end of round ${next}.`);
    expect(screen.getByText(/you go bankrupt: you lose 5 railroad ties and must sell track to cover the difference/)).toBeInTheDocument();
    expect(screen.queryByText(/Central|Western/)).toBeNull();
  });

  test('offers only the repayments the rules allow', () => {
    const { unmount } = render(
      <LoansSheet round={3} player={player({ debt: 15000 })} isMyTurn onBorrow={() => true} onRepay={() => true} onClose={() => {}} />
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Repay' }));
    expect(screen.getByText('Repaying opens once your debt reaches $20K.')).toBeInTheDocument();
    unmount();

    // $25K of debt: $10K at most, to stay at the $15K floor.
    render(<LoansSheet round={3} player={player({ debt: 25000, cash: 50000 })} isMyTurn onBorrow={() => true} onRepay={() => true} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Repay' }));
    const more = screen.getByRole('button', { name: 'Repay $5K more' });
    fireEvent.click(more);
    expect(more).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(more);
    expect(screen.getByRole('button', { name: 'Repay $10K' })).toBeInTheDocument();
  });

  test('repaying steps by $5K up to $25K and shows cash, debt and debt service before and after', () => {
    const onRepay = vi.fn(() => true);
    render(<LoansSheet round={3} player={player({ debt: 60000, cash: 50000 })} isMyTurn onBorrow={() => true} onRepay={onRepay} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('tab', { name: 'Repay' }));
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'Repay $5K more' }));
    const panel = within(screen.getByRole('tabpanel', { name: 'Repay' }));
    expect(panel.getByText('Cash').nextSibling).toHaveTextContent('$50K → $25K');
    expect(panel.getByText('Debt').nextSibling).toHaveTextContent('$60K → $35K');
    expect(panel.getByText('Debt service').nextSibling).toHaveTextContent('$6K → $3K');
    fireEvent.click(screen.getByRole('button', { name: 'Repay $25K' }));
    expect(onRepay).toHaveBeenCalledWith(25000);
  });

  test('borrowing stops at $25K', () => {
    render(<LoansSheet round={3} player={player()} isMyTurn onBorrow={() => true} onRepay={() => true} onClose={() => {}} />);
    for (let i = 0; i < 6; i++) fireEvent.click(screen.getByRole('button', { name: 'Borrow $5K more' }));
    expect(screen.getByRole('button', { name: 'Borrow $25K' })).toBeInTheDocument();
  });

  test('tabs are one Tab stop; the arrow keys move between them, and the amount is said as it changes', () => {
    render(<LoansSheet round={3} player={player()} isMyTurn onBorrow={() => true} onRepay={() => true} onClose={() => {}} />);
    const borrow = screen.getByRole('tab', { name: 'Borrow' });
    const repay = screen.getByRole('tab', { name: 'Repay' });
    expect(screen.getByRole('tablist', { name: 'Borrow or repay' })).toBeInTheDocument();
    expect(borrow).toHaveAttribute('tabindex', '0');
    expect(repay).toHaveAttribute('tabindex', '-1');
    borrow.focus();
    fireEvent.keyDown(borrow, { key: 'ArrowRight' });
    expect(repay).toHaveAttribute('aria-selected', 'true');
    expect(repay).toHaveFocus();
    fireEvent.keyDown(repay, { key: 'ArrowRight' });
    expect(borrow).toHaveFocus();
    fireEvent.keyDown(borrow, { key: 'End' });
    expect(repay).toHaveFocus();
    fireEvent.keyDown(repay, { key: 'Home' });
    expect(borrow).toHaveAttribute('aria-selected', 'true');

    const amount = screen.getByText('$5K', { selector: 'output' });
    expect(amount).toHaveAttribute('aria-live', 'polite');
    fireEvent.click(screen.getByRole('button', { name: 'Borrow $5K more' }));
    expect(amount).toHaveTextContent('$10K');
  });

  test('off turn, it only shows the numbers', () => {
    render(<LoansSheet round={3} player={player()} isMyTurn={false} onBorrow={() => true} onRepay={() => true} onClose={() => {}} />);
    expect(screen.queryByRole('button', { name: 'Borrow $5K' })).toBeNull();
    expect(screen.getByText('You can borrow on your turn.')).toBeInTheDocument();
  });
});

describe('ActionsSheet', () => {
  // Started before the app recorded track, so Build track takes a typed amount.
  const G = { contracts: [], players: [['0', player({ track: undefined })]], independentRailroads: {} } as never;

  test.each([
    [undefined, true],
    [[{ kind: 'borrow', amount: 5000 }], true],
    [[{ kind: 'borrow', amount: 5000 }, { kind: 'runTrains', lines: [] }], false],
  ])('notes that runs without a delivery are missing, unless Run trains is listed %#', (turnActions, shown) => {
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={{ ...(G as object), turnActions } as never}
        playerID="0"
        player={player()}
        moves={{} as Moves}
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    expect(screen.queryAllByText('Running trains does not show here if nothing was delivered.')).toHaveLength(shown ? 1 : 0);
  });

  test('Build track focuses the amount, takes thousands, and refuses more than the cash', () => {
    const payForTrack = vi.fn(() => true);
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player()}
        moves={{ payForTrack } as unknown as Moves}
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Build track/ }));
    const input = screen.getByRole('textbox', { name: "What did this turn's track cost?" });
    expect(input).toHaveFocus();
    expect(input).toHaveAttribute('inputmode', 'numeric');
    expect(input).toHaveAccessibleDescription('In thousands of dollars.');
    fireEvent.change(input, { target: { value: '18' } });
    expect(screen.getByRole('button', { name: 'Pay $18K' })).toBeDisabled();
    expect(screen.getByText('Not enough cash')).toHaveClass('sheet__warning');
    // Said, not only shown.
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('status')).toHaveTextContent('More than your cash.');
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(payForTrack).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Pay $7K' }));
    expect(payForTrack).toHaveBeenCalledWith(7000);
  });

  test('refusing more than the cash, and Pay comes back once Loans has added enough', () => {
    const sheet = (cash: number) => (
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player({ cash })}
        moves={{ payForTrack: () => true } as unknown as Moves}
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    const { rerender } = render(sheet(10000));
    fireEvent.click(screen.getByRole('button', { name: /Build track/ }));
    fireEvent.change(screen.getByRole('textbox', { name: "What did this turn's track cost?" }), { target: { value: '18' } });
    expect(screen.getByRole('button', { name: 'Pay $18K' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Loans' })).toBeNull();
    rerender(sheet(20000));
    expect(screen.getByRole('button', { name: 'Pay $18K' })).toBeEnabled();
    expect(screen.queryByText('Not enough cash')).toBeNull();
  });

  test("an engine the player is short for shows the shortfall, and Buy is disabled", () => {
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player({ cash: 0 })}
        moves={{} as Moves}
        initialView="engine"
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    // Opened straight on Buy engine, so there's no Back.
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    expect(screen.getByRole('button', { name: /^Buy / })).toBeDisabled();
    expect(screen.getAllByText(/short$/).length).toBeGreaterThan(0);
    expect(screen.queryByRole('button', { name: 'Loans' })).toBeNull();
  });

  test('Buy engine starts on the first purchase for the engine tapped, affordable or not', () => {
    const chosen = (engineSlot: 0 | 1 | undefined, engines: PlayerProps['engines'], cash: number) => {
      const { unmount } = render(
        <ActionsSheet
          trackPlan={noPlan}
          G={G}
          playerID="0"
          player={player({ engines, cash })}
          moves={{} as Moves}
          initialView="engine"
          engineSlot={engineSlot}
          onNewPrivateContract={() => {}}
          onClose={() => {}}
        />
      );
      const text = screen.getAllByRole('radio').find((r) => (r as HTMLInputElement).checked)!.closest('label')!.textContent!.replace(/\s+/g, ' ');
      unmount();
      return text;
    };
    expect(chosen(0, ['prairie', 'american'], 50000)).toMatch(/trades in your.*Prairie/);
    expect(chosen(1, ['prairie', 'american'], 50000)).toMatch(/Mogul.*trades in your.*American/);
    expect(chosen(1, ['american', null], 0)).toMatch(/Mogul.*on your empty/);
    // Nothing better for a Challenger, so the first they can afford.
    expect(chosen(0, ['challenger', null], 50000)).toMatch(/American.*on your empty/);
  });

  test('off turn, Buy engine can be looked at and chosen from, but Buy is disabled', () => {
    const buyEngine = vi.fn(() => true);
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player({ engines: ['american', null], cash: 20000 })}
        moves={{ buyEngine } as unknown as Moves}
        initialView="engine"
        canAct={false}
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    const options = within(screen.getByRole('radiogroup', { name: 'Engine to buy' })).getAllByRole('radio');
    expect(options).toHaveLength(2);
    fireEvent.click(options[1]);
    expect(options[1]).toBeChecked();
    const buy = screen.getByRole('button', { name: /^Buy / });
    expect(buy).toBeDisabled();
    fireEvent.click(buy);
    expect(buyEngine).not.toHaveBeenCalled();
  });

  test("Enter in the track field pays, and doesn't submit the game page's form (+M or End Turn)", () => {
    const payForTrack = vi.fn(() => true);
    const onSubmit = vi.fn((e: { preventDefault: () => void }) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <button type="submit" name="marketContract">
          +M
        </button>
        <ActionsSheet
          trackPlan={noPlan}
          G={G}
          playerID="0"
          player={player()}
          moves={{ payForTrack } as unknown as Moves}
          onNewPrivateContract={() => {}}
          onClose={() => {}}
        />
      </form>
    );
    fireEvent.click(screen.getByRole('button', { name: /Build track/ }));
    const input = screen.getByRole('textbox', { name: "What did this turn's track cost?" });
    fireEvent.change(input, { target: { value: '4' } });
    expect(input.closest('form')).toBeNull();
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(payForTrack).toHaveBeenCalledWith(4000);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  test('lists engine purchases with their price and what they trade in, and buys the one chosen', () => {
    const buyEngine = vi.fn(() => true);
    const onClose = vi.fn();
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player({ engines: ['american', null], cash: 20000 })}
        moves={{ buyEngine } as unknown as Moves}
        onNewPrivateContract={() => {}}
        onClose={onClose}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Buy engine/ }));
    const options = within(screen.getByRole('radiogroup', { name: 'Engine to buy' })).getAllByRole('radio');
    // A Mogul on the empty token, or one trading in the American. No second American.
    expect(options).toHaveLength(2);
    expect(screen.getAllByText(/^\$[57]K$/)).toHaveLength(2);
    // The first affordable one starts chosen.
    expect(options[0]).toBeChecked();
    // The light or dark token is shown as the engine picture, named for screen readers.
    const tradeIn = screen.getByText(/trades in your/);
    expect(tradeIn).toHaveTextContent(/trades in your\s*4-4-0 American/);
    expect(within(tradeIn).getByRole('img', { name: 'Light' })).toBeInTheDocument();
    const empty = screen.getAllByText(/on your empty/)[0];
    expect(within(empty).getByRole('img', { name: 'Dark' })).toBeInTheDocument();
    expect(empty).toHaveTextContent(/token/);
    // The distance is the number and the segments picture, read out as "3 segments".
    expect(tradeIn).toHaveTextContent(/\d segments/);
    // Choosing an engine doesn't buy it; the Buy button does.
    const emptyOption = options.find((o) => o.closest('label')!.textContent!.includes('on your empty'))!;
    fireEvent.click(emptyOption);
    expect(buyEngine).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /^Buy / }));
    expect(buyEngine).toHaveBeenCalledWith(1, 'mogul');
    expect(onClose).toHaveBeenCalled();
  });

  test('Buy engine from the menu has Back to the Actions menu', () => {
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player()}
        moves={{} as Moves}
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Buy engine/ }));
    expect(screen.getByRole('heading', { name: 'Buy engine' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(screen.getByRole('button', { name: /Discard and draw new contract/ })).toHaveTextContent(
      'Replace your private contract'
    );
  });

  test('Upgrades lists the cheapest first, with Back to the Actions menu', () => {
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player()}
        moves={{} as Moves}
        onNewPrivateContract={() => {}}
        initialView="upgrade"
        onClose={() => {}}
      />
    );
    const sheet = screen.getByRole('dialog', { name: 'Upgrades' });
    const names = Array.from(sheet.querySelectorAll('.sheet__listItem .sheet__row > span:first-child')).map(
      (el) => el.textContent
    );
    const prices = names.map((name) => UPGRADE_PRICES[UPGRADE_KEYS.find((key) => UPGRADE_NAMES[key] === name)!]);
    expect(prices).toHaveLength(UPGRADE_KEYS.length);
    expect(prices).toEqual([...prices].sort((a, b) => a - b));
    fireEvent.click(within(sheet).getByRole('button', { name: 'Back' }));
    expect(screen.getByRole('dialog', { name: 'Actions' })).toBeInTheDocument();
  });
});

describe('EnginesPanel', () => {
  test("tapping an engine's name opens Buy engine; cargo shows its icon and name", () => {
    const onBuyEngine = vi.fn();
    render(
      <EnginesPanel
        player={player({ engines: ['john-bull', 'mogul'], cargo: ['coal', null] })}
        playerID="0"
        canEdit
        onSetCargo={() => true}
        onBuyEngine={onBuyEngine}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '2-4-0 John Bull' }));
    expect(onBuyEngine).toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Light engine cargo: Coal' })).toHaveTextContent('Coal');
    expect(screen.getByRole('button', { name: 'Dark engine cargo: none' })).toHaveTextContent('Set cargo');
  });

  test('picks cargo from a sheet of commodities by group, with their icons', () => {
    const onSetCargo = vi.fn(() => true);
    render(
      <EnginesPanel
        player={player({ engines: ['john-bull', 'mogul'], cargo: ['coal', null] })}
        playerID="0"
        canEdit
        onSetCargo={onSetCargo}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Light engine cargo: Coal' }));
    const sheet = screen.getByRole('dialog', { name: 'Light 2-4-0 John Bull cargo' });
    expect(within(sheet).getByRole('heading')).toHaveTextContent('2-4-0 John Bull cargo');
    expect(within(within(sheet).getByRole('heading')).getByRole('img', { name: 'Light' })).toBeInTheDocument();
    const groups = within(sheet).getAllByRole('group').map((g) => g.getAttribute('aria-label'));
    expect(groups).toEqual(['Metals', 'Mined goods', 'Crops', 'Finished goods', 'Livestock']);
    expect(within(sheet).getByRole('button', { name: 'Coal' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(within(sheet).getByRole('button', { name: 'Wine' }));
    expect(onSetCargo).toHaveBeenLastCalledWith(0, 'wine');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Light engine cargo: Coal' }));
    fireEvent.click(screen.getByRole('button', { name: 'Clear cargo' }));
    expect(onSetCargo).toHaveBeenLastCalledWith(0, null);
  });

  test("a cargo picker left open when the turn ends doesn't come back next turn", () => {
    const props = { player: player(), playerID: '0', onSetCargo: () => true };
    const { rerender } = render(<EnginesPanel {...props} canEdit />);
    fireEvent.click(screen.getByRole('button', { name: /Light engine cargo/ }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    rerender(<EnginesPanel {...props} canEdit={false} />);
    expect(screen.queryByRole('dialog')).toBeNull();
    rerender(<EnginesPanel {...props} canEdit />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  test('without onBuyEngine, engine names are plain text', () => {
    render(<EnginesPanel player={player()} playerID="0" canEdit={false} onSetCargo={() => true} />);
    expect(screen.queryByRole('button')).toBeNull();
  });

  test('shows the Service Yard bonus apart from the distance, on engines it helps', () => {
    const p = player({ engines: ['consolidation', 'mogul'], upgrades: ['service-yard'] });
    render(<EnginesPanel player={p} playerID="0" canEdit={false} onSetCargo={() => true} />);
    expect(screen.getByRole('group', { name: 'Light engine' })).toHaveTextContent('4 + 1 segments');
    expect(screen.getByRole('group', { name: 'Dark engine' })).toHaveTextContent('· 3 segments');
    expect(screen.queryByText(/Service Yard/)).toBeNull();
  });
});

describe('Sheet', () => {
  function Harness() {
    const [open, setOpen] = React.useState(false);
    return (
      <>
        <button type="button" onClick={() => setOpen(true)}>
          Open
        </button>
        <button type="button">End Turn</button>
        {open && (
          <Sheet title="Loans" onClose={() => setOpen(false)}>
            <button type="button">Borrow</button>
          </Sheet>
        )}
      </>
    );
  }

  test('takes focus, keeps Tab inside, and gives focus back to its opener when it closes', async () => {
    render(<Harness />);
    const opener = screen.getByRole('button', { name: 'Open' });
    opener.focus();
    fireEvent.click(opener);
    expect(screen.getByRole('dialog', { name: 'Loans' }).contains(document.activeElement)).toBe(true);

    const close = screen.getByRole('button', { name: 'Close' });
    const borrow = screen.getByRole('button', { name: 'Borrow' });
    borrow.focus();
    fireEvent.keyDown(borrow, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(borrow);

    fireEvent.click(close);
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });

  test("Tab reaches the money strip's Loans button from a sheet, and nothing else outside it", () => {
    render(
      <>
        <button type="button">End Turn</button>
        <div data-sheet-reachable>
          <button type="button">Loans</button>
        </div>
        <Sheet title="Actions" onClose={() => {}}>
          <button type="button">Buy engine</button>
        </Sheet>
      </>
    );
    const loans = screen.getByRole('button', { name: 'Loans', hidden: true });
    const close = screen.getByRole('button', { name: 'Close' });
    const buy = screen.getByRole('button', { name: 'Buy engine' });
    buy.focus();
    fireEvent.keyDown(buy, { key: 'Tab' });
    expect(document.activeElement).toBe(loans);
    fireEvent.keyDown(loans, { key: 'Tab' });
    expect(document.activeElement).toBe(close);
    fireEvent.keyDown(close, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(loans);
    fireEvent.keyDown(loans, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(buy);
  });

  test('everything behind the sheet but the money strip is inert, until the sheet closes', async () => {
    function InertHarness() {
      const [open, setOpen] = React.useState(true);
      return (
        <div data-testid="app">
          <button type="button">End Turn</button>
          <div data-sheet-reachable data-testid="strip">
            <button type="button">Loans</button>
          </div>
          {open && (
            <Sheet title="Actions" onClose={() => setOpen(false)}>
              <button type="button">Buy engine</button>
            </Sheet>
          )}
        </div>
      );
    }
    render(<InertHarness />);
    const endTurn = screen.getByRole('button', { name: 'End Turn', hidden: true });
    expect(endTurn).toHaveAttribute('inert');
    expect(screen.getByTestId('strip')).not.toHaveAttribute('inert');
    expect(screen.getByTestId('app')).not.toHaveAttribute('inert');
    expect(screen.getByRole('dialog', { name: 'Actions' })).not.toHaveAttribute('inert');
    expect(screen.getByRole('dialog', { name: 'Actions' })).not.toHaveAttribute('aria-modal');
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(endTurn).not.toHaveAttribute('inert');
  });

  test('a radio group is one Tab stop, at its checked option', () => {
    render(
      <Sheet title="Deliver" onClose={() => {}}>
        <RadioOption name="engine" checked={false} onSelect={() => {}}>
          Light engine
        </RadioOption>
        <RadioOption name="engine" checked onSelect={() => {}}>
          Dark engine
        </RadioOption>
        <button type="button">Deliver</button>
      </Sheet>
    );
    const close = screen.getByRole('button', { name: 'Close' });
    close.focus();
    fireEvent.keyDown(close, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Dark engine' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab' });
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Deliver' }));
    fireEvent.keyDown(document.activeElement!, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: 'Dark engine' }));
  });

  test('Tab and Shift+Tab skip controls hidden with visibility: hidden, which cannot take focus', () => {
    render(
      <Sheet title="Exchange" onClose={() => {}}>
        <button type="button">Coal</button>
        <button type="button" data-testid="hidden-map">
          Coal map
        </button>
        <button type="button">Wood</button>
      </Sheet>
    );
    // As the Exchange picker hides a map icon until its commodity is selected, hovered or focused.
    screen.getByTestId('hidden-map').style.visibility = 'hidden';
    const coal = screen.getByRole('button', { name: 'Coal' });
    const wood = screen.getByRole('button', { name: 'Wood' });
    wood.focus();
    fireEvent.keyDown(wood, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(coal);
    fireEvent.keyDown(coal, { key: 'Tab' });
    expect(document.activeElement).toBe(wood);
  });

  function StackHarness() {
    const [actions, setActions] = React.useState(false);
    const [loans, setLoans] = React.useState(false);
    return (
      <>
        <button type="button" onClick={() => setActions(true)}>
          Actions
        </button>
        <button type="button" onClick={() => setLoans(true)}>
          Loans in the money strip
        </button>
        {actions && (
          <Sheet title="Actions" onClose={() => setActions(false)}>
            <button type="button">Buy engine</button>
          </Sheet>
        )}
        {loans && (
          <Sheet title="Loans" onClose={() => setLoans(false)}>
            <button type="button">Borrow</button>
          </Sheet>
        )}
      </>
    );
  }

  /** Drags a finger down the sheet, one move per 20px and `msPerMove`, and lets go. */
  const swipe = (target: Element, { by, x = 0, msPerMove = 50 }: { by: number; x?: number; msPerMove?: number }) => {
    const steps = Math.max(1, Math.round(Math.abs(by) / 20));
    const at = (i: number) => ({ clientX: 100 + (x * i) / steps, clientY: 300 + (by * i) / steps });
    const fire = (type: 'touchStart' | 'touchMove' | 'touchEnd', i: number, time: number) => {
      const point = at(i);
      const event = createEvent[type](target, { touches: type === 'touchEnd' ? [] : [point], changedTouches: [point] });
      Object.defineProperty(event, 'timeStamp', { value: time });
      fireEvent(target, event);
      return event;
    };
    fire('touchStart', 0, 0);
    let move: Event | undefined;
    for (let i = 1; i <= steps; i++) move = fire('touchMove', i, i * msPerMove);
    fire('touchEnd', steps, steps * msPerMove);
    return move!;
  };

  const renderSwipeable = (onClose?: () => void, edge?: 'bottom' | 'top') => {
    render(<Sheet title="Test" onClose={onClose} edge={edge}><p>Body</p></Sheet>);
    const content = screen.getByRole('dialog').firstElementChild as HTMLElement;
    Object.defineProperty(content, 'offsetHeight', { value: 400 });
    return { content, body: screen.getByText('Body') };
  };

  describe('swiping to close', () => {
    beforeEach(() => { vi.useFakeTimers(); });
    afterEach(() => {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    });

    test('a long swipe closes the sheet once it has slid away', () => {
      const onClose = vi.fn();
      const { body } = renderSwipeable(onClose);
      expect(swipe(body, { by: 200 }).defaultPrevented).toBe(true);
      expect(onClose).not.toHaveBeenCalled();
      vi.runAllTimers();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('a short flick closes it; the same distance slowly springs back', () => {
      const onClose = vi.fn();
      const { content, body } = renderSwipeable(onClose);
      swipe(body, { by: 60 });
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
      expect(content).not.toHaveClass('sheet--dragging');
      swipe(body, { by: 60, msPerMove: 16 });
      vi.runAllTimers();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('swiping up, sideways, or while scrolled down is left to the browser', () => {
      const onClose = vi.fn();
      const { content, body } = renderSwipeable(onClose);
      expect(swipe(body, { by: -200 }).defaultPrevented).toBe(false);
      expect(swipe(body, { by: 100, x: 200 }).defaultPrevented).toBe(false);
      content.scrollTop = 50;
      expect(swipe(body, { by: 200 }).defaultPrevented).toBe(false);
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
    });

    test('swiping inside a scroll area in the sheet never closes it, even at its top', () => {
      const onClose = vi.fn();
      const { body } = renderSwipeable(onClose);
      body.style.overflowY = 'auto';
      Object.defineProperty(body, 'clientHeight', { value: 200 });
      Object.defineProperty(body, 'scrollHeight', { value: 500, configurable: true });
      expect(swipe(body, { by: 200 }).defaultPrevented).toBe(false);
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
      // With nothing to scroll, it's like the rest of the sheet
      Object.defineProperty(body, 'scrollHeight', { value: 200 });
      swipe(body, { by: 200 });
      vi.runAllTimers();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    test('a sheet from the top closes on a swipe up instead, unless there is more to scroll to', () => {
      const onClose = vi.fn();
      const { content, body } = renderSwipeable(onClose, 'top');
      expect(swipe(body, { by: 200 }).defaultPrevented).toBe(false);
      // More below: the swipe scrolls
      content.style.overflowY = 'auto';
      Object.defineProperty(content, 'clientHeight', { value: 400 });
      Object.defineProperty(content, 'scrollHeight', { value: 500 });
      expect(swipe(body, { by: -200 }).defaultPrevented).toBe(false);
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
      // Scrolled to the end: it closes
      content.scrollTop = 100;
      expect(swipe(body, { by: -200 }).defaultPrevented).toBe(true);
      expect(content.style.getPropertyValue('--sheet-drag-y')).toBe('-200px');
      vi.runAllTimers();
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    /** One touch event with these fingers down, each at [x, y]. */
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', target: Element, fingers: [number, number][], init = {}) => {
      const points = fingers.map(([clientX, clientY]) => ({ clientX, clientY }));
      const event = createEvent[type](target, { touches: points, changedTouches: [{ clientX: 100, clientY: 500 }], ...init });
      fireEvent(target, event);
      return event;
    };

    test('a shaky tap clicks exactly once, though its move kept the browser from scrolling', () => {
      const onClose = vi.fn();
      const onClick = vi.fn();
      render(<Sheet title="Test" onClose={onClose}><button onClick={onClick}><span>Buy</span></button><input aria-label="Amount" /></Sheet>);
      const target = screen.getByText('Buy');
      touch('touchStart', target, [[100, 300]]);
      expect(touch('touchMove', target, [[100, 303]]).defaultPrevented).toBe(true);
      // Canceled, so the browser adds no click of its own
      expect(touch('touchEnd', target, []).defaultPrevented).toBe(true);
      expect(onClick).toHaveBeenCalledTimes(1);

      // A field needs the browser's own tap
      const field = screen.getByLabelText('Amount');
      touch('touchStart', field, [[100, 300]]);
      expect(touch('touchMove', field, [[100, 303]]).defaultPrevented).toBe(false);
      expect(touch('touchEnd', field, []).defaultPrevented).toBe(false);
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
    });

    test('does nothing while the page is zoomed in', () => {
      vi.stubGlobal('visualViewport', { scale: 2 });
      const onClose = vi.fn();
      expect(swipe(renderSwipeable(onClose).body, { by: 200 }).defaultPrevented).toBe(false);
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
    });

    test('still follows and finishes when the touched element is removed mid-swipe', () => {
      const onClose = vi.fn();
      const { content, body } = renderSwipeable(onClose);
      touch('touchStart', body, [[100, 300]]);
      touch('touchMove', body, [[100, 350]]);
      body.remove();
      touch('touchMove', body, [[100, 500]]);
      expect(content.style.getPropertyValue('--sheet-drag-y')).toBe('200px');
      touch('touchEnd', body, []);
      expect(content).not.toHaveClass('sheet--dragging');
      vi.runAllTimers();
      expect(onClose).toHaveBeenCalledTimes(1);
      content.append(body); // Back where React expects it, for unmounting
    });

    test('flicking back up keeps the sheet open, even past the closing distance', () => {
      const onClose = vi.fn();
      const { content, body } = renderSwipeable(onClose);
      const at = (type: 'touchStart' | 'touchMove' | 'touchEnd', y: number, time: number) => {
        const point = { clientX: 100, clientY: y };
        const event = createEvent[type](body, { touches: type === 'touchEnd' ? [] : [point], changedTouches: [point] });
        Object.defineProperty(event, 'timeStamp', { value: time });
        fireEvent(body, event);
      };
      at('touchStart', 300, 0);
      at('touchMove', 600, 500);
      at('touchMove', 540, 540);
      at('touchMove', 480, 580);
      at('touchEnd', 480, 580);
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
      expect(content).not.toHaveClass('sheet--dragging');
    });

    test('a touch the browser is already scrolling with is left to it', () => {
      const onClose = vi.fn();
      const { content, body } = renderSwipeable(onClose);
      touch('touchStart', body, [[100, 300]]);
      touch('touchMove', body, [[100, 350]], { cancelable: false });
      touch('touchMove', body, [[100, 500]]);
      expect(content).not.toHaveClass('sheet--dragging');
      touch('touchEnd', body, []);
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
    });

    test('a second finger ends the swipe, even one that landed off the sheet', () => {
      const onClose = vi.fn();
      const { content, body } = renderSwipeable(onClose);
      // Seen on a move
      touch('touchStart', body, [[100, 300]]);
      touch('touchMove', body, [[100, 400]]);
      expect(content).toHaveClass('sheet--dragging');
      touch('touchMove', body, [[100, 500], [50, 50]]);
      expect(content).not.toHaveClass('sheet--dragging');
      touch('touchEnd', body, []);
      // Seen only when the first finger lifts
      touch('touchStart', body, [[100, 300]]);
      touch('touchMove', body, [[100, 500]]);
      touch('touchEnd', body, [[50, 50]]);
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
      expect(content).not.toHaveClass('sheet--dragging');
    });

    test('does nothing on a sheet with no onClose, or one floating mid-screen', () => {
      const { content, body } = renderSwipeable();
      expect(swipe(body, { by: 200 }).defaultPrevented).toBe(false);
      expect(content).not.toHaveClass('sheet--dismissing');
      cleanup();

      vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('min-width') }));
      const onClose = vi.fn();
      swipe(renderSwipeable(onClose).body, { by: 200 });
      vi.runAllTimers();
      expect(onClose).not.toHaveBeenCalled();
    });
  });

  test('Escape on a sheet over another dialog closes only the sheet', () => {
    const onDialogEscape = vi.fn();
    document.addEventListener('keydown', onDialogEscape);
    const onClose = vi.fn();
    render(
      <Sheet title="Loans" onClose={onClose}>
        <button type="button">Borrow</button>
      </Sheet>
    );
    fireEvent.keyDown(screen.getByRole('button', { name: 'Borrow' }), { key: 'Escape' });
    document.removeEventListener('keydown', onDialogEscape);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onDialogEscape).not.toHaveBeenCalled();
  });

  test('Loans opens over another sheet; Escape closes only Loans, and focus goes back into the sheet below', async () => {
    render(<StackHarness />);
    const opener = screen.getByRole('button', { name: 'Actions' });
    opener.focus();
    fireEvent.click(opener);
    const buy = screen.getByRole('button', { name: 'Buy engine' });
    buy.focus();

    fireEvent.click(screen.getByRole('button', { name: 'Loans in the money strip', hidden: true }));
    expect(screen.getByRole('dialog', { name: 'Loans' }).contains(document.activeElement)).toBe(true);

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Loans' })).toBeNull();
    expect(screen.getByRole('dialog', { name: 'Actions' })).toBeInTheDocument();
    await waitFor(() => expect(document.activeElement).toBe(buy));

    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Actions' })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(opener));
  });
});

describe('EditPlaytestDialog player board', () => {
  test('is a dialog named for its title that Escape and its Close button close', () => {
    const G = { contracts: [], players: [['0', player()]], independentRailroads: {} } as never;
    const ctx = { phase: 'play', currentPlayer: '0' } as never;
    const onClose = vi.fn();
    render(<EditPlaytestDialog isOpen onClose={onClose} G={G} ctx={ctx} moves={{} as Moves} />);
    expect(screen.getByRole('dialog', { name: 'Edit Playtest' })).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement!, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  test('saves only the fields edited, so money changed meanwhile (by Loans over it) is kept', () => {
    const G = (cash: number, debt: number) =>
      ({ contracts: [], players: [['0', { ...player(), cash, debt }]], independentRailroads: {} }) as never;
    const ctx = { phase: 'play', currentPlayer: '0' } as never;
    const setPlayerBoard = vi.fn(() => true);
    const moves = { setPlayerBoard } as unknown as Moves;
    const { rerender } = render(<EditPlaytestDialog isOpen onClose={() => {}} G={G(10000, 0)} ctx={ctx} moves={moves} />);
    fireEvent.change(screen.getByLabelText('Player board:'), { target: { value: '0' } });
    rerender(<EditPlaytestDialog isOpen onClose={() => {}} G={G(15000, 5000)} ctx={ctx} moves={moves} />);
    fireEvent.change(screen.getByRole('combobox', { name: 'Light engine:' }), { target: { value: ENGINE_TYPES[1].id } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Player Board' }));
    expect(setPlayerBoard).toHaveBeenCalledWith('0', { engines: [ENGINE_TYPES[1].id, null] });
  });

  test('forgets the chosen player when closed, so reopening shows current values, not stale ones', () => {
    const G = (cash: number) =>
      ({ contracts: [], players: [['0', { ...player(), cash }]], independentRailroads: {} }) as never;
    const ctx = { phase: 'play', currentPlayer: '0' } as never;
    const moves = {} as Moves;
    const { rerender } = render(<EditPlaytestDialog isOpen onClose={() => {}} G={G(10000)} ctx={ctx} moves={moves} />);
    fireEvent.change(screen.getByLabelText('Player board:'), { target: { value: '0' } });
    expect(screen.getByLabelText('Cash ($K):')).toHaveValue('10');

    rerender(<EditPlaytestDialog isOpen={false} onClose={() => {}} G={G(4000)} ctx={ctx} moves={moves} />);
    rerender(<EditPlaytestDialog isOpen onClose={() => {}} G={G(4000)} ctx={ctx} moves={moves} />);
    expect(screen.getByLabelText('Player board:')).toHaveValue('');
    expect(screen.queryByLabelText('Cash ($K):')).toBeNull();
    fireEvent.change(screen.getByLabelText('Player board:'), { target: { value: '0' } });
    expect(screen.getByLabelText('Cash ($K):')).toHaveValue('4');
  });

  test('can skip the sale of a bankrupt player, and only of one', () => {
    const debtService = { '0': { paid: 1000, borrowed: 0, shortfall: 3000 }, '1': { paid: 1000, borrowed: 0 } };
    const G = { contracts: [], players: [['0', player()], ['1', player()]], independentRailroads: {}, roundReport: { debtService } } as never;
    const ctx = { phase: 'bankruptcy', currentPlayer: '0' } as never;
    const setPlayerBoard = vi.fn(() => true);
    render(<EditPlaytestDialog isOpen onClose={() => {}} G={G} ctx={ctx} moves={{ setPlayerBoard } as unknown as Moves} />);
    fireEvent.change(screen.getByLabelText('Player board:'), { target: { value: '1' } });
    expect(screen.queryByRole('checkbox', { name: /Skip selling/ })).toBeNull();
    fireEvent.change(screen.getByLabelText('Player board:'), { target: { value: '0' } });
    fireEvent.click(screen.getByRole('checkbox', { name: 'Skip selling track and add $5K to their debt' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save Player Board' }));
    expect(setPlayerBoard).toHaveBeenCalledWith('0', { skipSale: true });
  });
});

describe('EditPlaytestDialog cities', () => {
  const setPlayerBoard = vi.fn(() => true);
  const dialog = (activeCities: string[]) => {
    const G = {
      contracts: [],
      players: [
        ['0', { ...player(), name: 'Ada', activeCities: ['Boston', 'New York'] }],
        ['1', { ...player(), name: 'Ben', activeCities, track: undefined }],
      ],
      independentRailroads: {},
    } as never;
    const ctx = { phase: 'play', currentPlayer: '0' } as never;
    return <EditPlaytestDialog isOpen onClose={() => {}} G={G} ctx={ctx} moves={{ setPlayerBoard } as unknown as Moves} />;
  };
  const choose = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save Player Board' }));
  beforeEach(() => setPlayerBoard.mockClear());

  test("corrects any player's cities, keeping their order and one delivered to meanwhile", () => {
    const { rerender } = render(dialog(['Norfolk', 'Raleigh', 'Atlanta']));
    choose('Player board:', '1');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Raleigh' }));
    expect(screen.getByRole('group', { name: 'Cities:' })).toHaveFocus();
    choose('Add city:', 'Boston'); // Another player's city: players can share one
    expect(screen.getByRole('group', { name: 'Cities:' })).toHaveTextContent('NorfolkAtlantaBoston');
    rerender(dialog(['Norfolk', 'Raleigh', 'Atlanta', 'Tampa']));
    save();
    expect(setPlayerBoard).toHaveBeenCalledWith('1', { activeCities: ['Norfolk', 'Atlanta', 'Tampa', 'Boston'] });
  });

  test('works without recorded track, and keeps the last city', () => {
    render(dialog(['Norfolk']));
    choose('Player board:', '1');
    expect(screen.queryByLabelText('Add track:')).toBeNull();
    expect(screen.getByRole('button', { name: 'Remove Norfolk' })).toBeDisabled();
  });

  test('comes before the contract form, which is last', () => {
    render(dialog(['Norfolk']));
    const board = screen.getByLabelText('Player board:');
    expect(board.compareDocumentPosition(screen.getByLabelText('Commodity:'))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

describe('EditPlaytestDialog track', () => {
  const START = 'New York-Philadelphia';
  const setPlayerBoard = vi.fn(() => true);
  const dialog = (track: string[] | undefined) => {
    const G = {
      contracts: [],
      players: [['0', { ...player(), name: 'Ada', track }]],
      independentRailroads: { Erie: { name: 'Erie', routes: [{ key: 'Cleveland-Pittsburgh', addedInRound: 0 }] } },
    } as never;
    const ctx = { phase: 'play', currentPlayer: '0' } as never;
    return <EditPlaytestDialog isOpen onClose={() => {}} G={G} ctx={ctx} moves={{ setPlayerBoard } as unknown as Moves} />;
  };
  const choosePlayer = () => fireEvent.change(screen.getByLabelText('Player board:'), { target: { value: '0' } });
  const add = (key: string) => fireEvent.change(screen.getByLabelText('Add track:'), { target: { value: key } });
  const save = () => fireEvent.click(screen.getByRole('button', { name: 'Save Player Board' }));
  beforeEach(() => setPlayerBoard.mockClear());

  test('adds and removes segments, and keeps track bought while the dialog was open', () => {
    const { rerender } = render(dialog([START, 'Boston-New York']));
    choosePlayer();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Boston – New York' }));
    expect(screen.getByRole('group', { name: 'Track:' })).toHaveFocus();
    add('Philadelphia-Pittsburgh');
    expect(screen.getByRole('group', { name: 'Track:' })).toHaveTextContent('New York – PhiladelphiaPhiladelphia – Pittsburgh');
    rerender(dialog([START, 'Boston-New York', 'New York-Syracuse']));
    save();
    expect(setPlayerBoard).toHaveBeenCalledWith('0', { track: [START, 'New York-Syracuse', 'Philadelphia-Pittsburgh'] });
  });

  test("offers only segments the player doesn't have and no railroad owns, including one just removed", () => {
    render(dialog([START, 'Boston-New York']));
    choosePlayer();
    const offered = () => Array.from((screen.getByLabelText('Add track:') as HTMLSelectElement).options).map((o) => o.value);
    expect(offered()).toContain('Philadelphia-Pittsburgh');
    expect(offered()).not.toContain(START);
    expect(offered()).not.toContain('Cleveland-Pittsburgh');
    fireEvent.click(screen.getByRole('button', { name: 'Remove Boston – New York' }));
    add('Boston-New York');
    save();
    expect(setPlayerBoard).not.toHaveBeenCalled(); // Back to where it started
  });

  test('the last segment stays until there is another, since a player always has track', () => {
    render(dialog([START]));
    choosePlayer();
    expect(screen.getByRole('button', { name: 'Remove New York – Philadelphia' })).toBeDisabled();
    add('Boston-New York');
    fireEvent.click(screen.getByRole('button', { name: 'Remove New York – Philadelphia' }));
    save();
    expect(setPlayerBoard).toHaveBeenCalledWith('0', { track: ['Boston-New York'] });
  });

  test("isn't offered in games that don't record track", () => {
    render(dialog(undefined));
    choosePlayer();
    expect(screen.queryByLabelText('Add track:')).toBeNull();
    expect(screen.getByLabelText('Cash ($K):')).toBeInTheDocument();
  });
});

describe('Buy upgrade', () => {
  test('says why Buy is disabled in text the button points to, not only in a tooltip', () => {
    const G = { contracts: [], players: [['0', player({ cash: 100000 })]], independentRailroads: {} } as never;
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player({ cash: 100000 })}
        moves={{} as Moves}
        initialView="upgrade"
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: new RegExp(UPGRADE_NAMES.hub) }));
    const buy = screen.getByRole('button', { name: new RegExp(`^Buy ${UPGRADE_NAMES.hub} for`) });
    expect(buy).toBeDisabled();
    expect(buy).not.toHaveAttribute('title');
    expect(buy).toHaveAccessibleDescription('Choose a city for the Hub.');
  });

  test("a Railyard asks for a city, leaving out other players'", () => {
    const buyUpgrade = vi.fn(() => true);
    const me = player({ cash: 100000, activeCities: ['Boston', 'Chicago'] });
    const other = player({ upgrades: ['railyard'], railyardCity: 'Chicago' });
    const G = { contracts: [], players: [['0', me], ['1', other]], independentRailroads: {} } as never;
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={me}
        moves={{ buyUpgrade } as unknown as Moves}
        initialView="upgrade"
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: new RegExp(UPGRADE_NAMES.railyard) }));
    const city = screen.getByLabelText('City for your Railyard');
    expect(within(city).queryByRole('option', { name: 'Chicago' })).toBeNull();
    fireEvent.change(city, { target: { value: 'Boston' } });
    fireEvent.click(screen.getByRole('button', { name: new RegExp(`^Buy ${UPGRADE_NAMES.railyard} for`) }));
    expect(buyUpgrade).toHaveBeenCalledWith('railyard', 'Boston');
  });
});

describe('Buy independent railroad', () => {
  const G = {
    contracts: [],
    players: [['0', player()]],
    independentRailroads: {
      Erie: { name: 'Erie', routes: [{ key: 'Albany-Buffalo', addedInRound: 0 }, { key: 'Buffalo-Erie', addedInRound: 2 }] },
      Reading: {
        name: 'Reading',
        routes: ['A-B', 'B-C', 'C-D', 'D-E'].map((key) => ({ key, addedInRound: 0 })),
      },
    },
  } as never;

  test('lists each railroad with the cities it connects, buys one on a tap, and shows the shortfall when short', () => {
    const acquireIndependentRailroad = vi.fn(() => true);
    const onClose = vi.fn();
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player({ cash: 10000 })}
        moves={{ acquireIndependentRailroad } as unknown as Moves}
        onNewPrivateContract={() => {}}
        onClose={onClose}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Buy independent railroad/ }));
    expect(screen.getByRole('dialog', { name: 'Buy independent railroad' })).toBeInTheDocument();
    expect(screen.getByText('Albany, Buffalo, Erie')).toBeInTheDocument();
    expect(screen.getByText('A, B, C, D, E')).toBeInTheDocument();

    // Reading is 4 routes at $3K: $12K against $10K cash.
    expect(screen.getByText(/\$2K short$/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Reading/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Loans' })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /^Erie/ }));
    expect(acquireIndependentRailroad).toHaveBeenCalledWith('Erie');
    expect(onClose).toHaveBeenCalled();
  });

  test('Back returns to the Actions menu', () => {
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={player()}
        moves={{} as Moves}
        initialView="railroad"
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: /Back/ }));
    expect(screen.getByRole('dialog', { name: 'Actions' })).toBeInTheDocument();
  });
});
