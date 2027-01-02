/// <reference types="@testing-library/jest-dom" />
/** The sheet a bankrupt player chooses track to sell on (BankruptcySheet), and making the sale again after a refused save. */
import React from 'react';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { printedTrackPrice } from '../rules/track';
import type { GameState, PlayerProps } from '../stores/gameStore';
import { newPlayerProps } from '../stores/playerDefaults';
import { formatMoney } from '../utils/money';
import { BankruptcySale } from './BankruptcySheet';

// $3K at either end of Boston – New York; see the first test.
const LINE = ['Boston-Portland ME', 'Boston-New York', 'New York-Philadelphia'];
const price = (key: string) => printedTrackPrice(key);

const game = (shortfall: number, props: Partial<PlayerProps> = {}): GameState =>
  ({
    contracts: [],
    players: [['0', { ...newPlayerProps('Ada'), cash: 0, debt: 90000, track: LINE, ...props }]],
    independentRailroads: {},
    roundReport: { round: 9, routesAdded: {}, marketExpired: [], marketAdded: [], marketLastRound: [], debtService: { '0': { paid: 9000, borrowed: 0, shortfall } } },
  }) as unknown as GameState;

const show = (G: GameState, onSell: (id: string, keys: string[]) => boolean = () => true) => {
  const view = render(<BankruptcySale G={G} playerID="0" onSell={onSell} />);
  return { ...view, update: (next: GameState) => view.rerender(<BankruptcySale G={next} playerID="0" onSell={onSell} />) };
};
const list = () => screen.queryByRole('list', { name: 'Segments you can sell' });
const names = () => within(list()!).getAllByRole('button').map((b) => b.textContent);
const pick = (name: RegExp) => fireEvent.click(within(list()!).getByRole('button', { name }));
const tally = () => screen.getByRole('list', { name: 'Segments to sell' });
const row = (key: string) => key.replace('-', ' – ') + formatMoney(price(key));

afterEach(cleanup);

describe('the sale sheet', () => {
  test("says what's short, cannot be closed, and lists only what can be sold", () => {
    show(game(1000));
    const sheet = screen.getByRole('dialog', { name: "You're bankrupt" });
    expect(sheet).toHaveTextContent('Debt service was $9K and you had $8K. You lose 5 railroad ties. Sell segments to cover the other $1K.');
    expect(within(sheet).queryByRole('button', { name: /close/i })).toBeNull();
    fireEvent.keyDown(sheet, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(names()).toEqual([row(LINE[0]), row(LINE[2])]);
    expect(screen.getByRole('button', { name: 'Sell segments' })).toBeDisabled();
  });

  test('moves a chosen segment to the tally, offers what that frees, and turns the list off once covered', () => {
    const onSell = vi.fn(() => true);
    show(game(price(LINE[0]) + price(LINE[1])), onSell);
    pick(/Portland ME/);
    expect(names()).toEqual([row(LINE[1]), row(LINE[2])]);
    expect(screen.getByRole('button', { name: `Sell 1 segment for ${formatMoney(price(LINE[0]))}` })).toBeDisabled();
    pick(/Boston – New York/);
    const total = formatMoney(price(LINE[0]) + price(LINE[1]));
    const sell = screen.getByRole('button', { name: `Sell 2 segments for ${total}` });
    expect(sell).toBeEnabled();
    expect(screen.getByText('An engine in Boston or Portland ME must move to New York.')).toBeInTheDocument();
    fireEvent.click(sell);
    expect(onSell).toHaveBeenCalledWith('0', expect.arrayContaining([LINE[0], LINE[1]]));
  });

  test('the list is off while the tally covers the shortfall, and back on once a segment is removed', () => {
    show(game(1000));
    pick(/Portland ME/);
    for (const b of within(list()!).getAllByRole('button')) expect(b).toBeDisabled();
    fireEvent.click(within(tally()).getByRole('button', { name: 'Remove Boston – Portland ME' }));
    expect(screen.queryByRole('list', { name: 'Segments to sell' })).toBeNull();
    for (const b of within(list()!).getAllByRole('button')) expect(b).toBeEnabled();
  });

  test('crosses out a chosen segment the sale no longer needs', () => {
    const track = ['Chicago-Milwaukee', 'Chicago-Cincinnati', 'Atlanta-Cincinnati', 'Atlanta-Raleigh'];
    const ends = [track[0], track[3]].sort((a, b) => price(a) - price(b));
    expect(price(ends[0])).toBeLessThan(price(ends[1]));
    const onSell = vi.fn(() => true);
    show(game(price(ends[1]), { track }), onSell);
    for (const key of ends) pick(new RegExp(key.replace('-', ' – ')));
    const rows = within(tally()).getAllByRole('listitem');
    expect(rows[0].querySelector('s')).toBeNull();
    expect(rows[1].querySelector('s')).toHaveTextContent(ends[0].replace('-', ' – '));
    fireEvent.click(screen.getByRole('button', { name: `Sell 1 segment for ${formatMoney(price(ends[1]))}` }));
    expect(onSell).toHaveBeenCalledWith('0', [ends[1]]);
  });

  test('offers a loan only when nothing is left to sell', () => {
    show(game(6000, { track: [LINE[0]] }));
    expect(list()).toBeNull();
    expect(screen.getByRole('button', { name: 'Borrow $10K' })).toBeEnabled();
    expect(screen.getByText(/nothing else you can sell, so \$10K goes on your debt/)).toBeInTheDocument();
  });
});

describe('a refused save', () => {
  const sold = (G: GameState): GameState => ({
    ...G,
    roundReport: { ...G.roundReport!, debtService: { '0': { ...G.roundReport!.debtService!['0'], sold: [] } } },
  });

  test('makes the same sale again when the game comes back without it', () => {
    const onSell = vi.fn(() => true);
    const G = game(1000);
    const { update } = show(G, onSell);
    pick(/Portland ME/);
    fireEvent.click(screen.getByRole('button', { name: /^Sell 1/ }));
    update(sold(G));
    expect(screen.queryByRole('dialog')).toBeNull();
    update(game(1000)); // Someone else's save went first
    expect(onSell).toHaveBeenCalledTimes(2);
    expect(onSell).toHaveBeenLastCalledWith('0', [LINE[0]]);
  });

  test('asks again if the sale can no longer be made', () => {
    const onSell = vi.fn().mockReturnValueOnce(true).mockReturnValue(false);
    const G = game(1000);
    const { update } = show(G, onSell);
    pick(/Portland ME/);
    fireEvent.click(screen.getByRole('button', { name: /^Sell 1/ }));
    update(sold(G));
    update(game(1000));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    update(game(1000));
    expect(onSell).toHaveBeenCalledTimes(2);
  });
});
