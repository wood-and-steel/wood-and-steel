/// <reference types="@testing-library/jest-dom" />
/**
 * The commodity map: the map icon opens the whole board with the supplying cities marked, over
 * the sheet it was opened from (a contract's sources, the Exchange picker, the private contract
 * offers), and closing it returns to that sheet as it was left. The private offers select first and
 * take with the button at the foot.
 */
import React from 'react';
import { describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import type { Contract } from '../Contract';
import { commodities } from '../data';
import { BOARD_HEIGHT, BOARD_WIDTH, CITY_POINTS } from '../data/cityPoints';
import { boardLabels } from '../map/miniMap';
import { monopolizableCommodities } from '../rules/engines';
import { formatCommodity } from '../rules/playerBoard';
import { UPGRADE_NAMES } from '../rules/rulesData';
import { newPlayerProps } from '../stores/playerDefaults';
import type { Moves } from '../stores/moves';
import { ActionsSheet } from './ActionsSheet';
import { LABEL_SIZE, MARKER_CLEARANCE } from './CommodityMap';
import { DeliveryReceipt } from './DeliveryReceipt';
import { PrivateContractOfferSheet } from './PrivateContractOfferSheet';

const noPlan = { segments: [], setSegments: () => {} };

const offers = vi.hoisted(() => ({
  list: [
    { commodity: 'coal', destinationKey: 'Boston' },
    { commodity: 'lead', destinationKey: 'Chicago' },
  ],
}));

vi.mock('../Contract', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../Contract')>();
  return { ...actual, generatePrivateContractOffers: () => offers.list };
});

const player = () => newPlayerProps('Ada');

const contract: Contract = {
  id: 'k1',
  commodity: 'coal',
  destinationKey: 'Boston',
  type: 'private',
  fulfilled: false,
  playerID: '0',
  creationTime: 0,
  turnsHeld: 0,
};

describe('commodity map', () => {
  test("a contract's sources open the map; its Close, the backdrop and Escape each return to the sheet", () => {
    const onClose = vi.fn();
    render(<DeliveryReceipt canAct playerID="0" contract={contract} player={player()} ties={0} onDeliver={() => true} onClose={onClose} />);
    const sources = screen.getByRole('group', { name: 'Coal · Available in:' });
    const openMap = () => fireEvent.click(within(sources).getByRole('button', { name: 'Map of where Coal is available' }));
    const expectBackOnReceipt = () => {
      expect(screen.queryByRole('img', { name: /^Map of/ })).toBeNull();
      expect(screen.getByRole('button', { name: 'Deliver and choose a new contract' })).toBeInTheDocument();
      expect(onClose).not.toHaveBeenCalled();
    };
    openMap();

    const map = screen.getByRole('dialog', { name: 'Coal · Available in' });
    const coalCities: string[] = commodities.get('coal')!.cities;
    expect(within(map).getByRole('img', { name: `Map of ${coalCities.join(', ')}` })).toBeInTheDocument();
    expect(document.querySelectorAll('.commodityMap__marker')).toHaveLength(coalCities.length);
    // Only a Close button: the map has no Back.
    expect(within(map).queryByRole('button', { name: 'Back' })).toBeNull();

    fireEvent.click(within(map).getByRole('button', { name: 'Close' }));
    expectBackOnReceipt();

    openMap();
    fireEvent.click(screen.getByRole('dialog', { name: 'Coal · Available in' }));
    expectBackOnReceipt();

    openMap();
    fireEvent.keyDown(document, { key: 'Escape' });
    expectBackOnReceipt();
  });

  test("the Exchange picker's map leaves the selection as it was", () => {
    const G = { contracts: [], players: [['0', player()]], independentRailroads: {} } as never;
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={G}
        playerID="0"
        player={{ ...player(), cash: 100000 }}
        moves={{} as Moves}
        initialView="upgrade"
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: new RegExp(UPGRADE_NAMES['commodities-exchange']) }));
    const [first, second] = monopolizableCommodities().map(formatCommodity);
    const picker = screen.getByRole('radiogroup', { name: 'Choose a commodity to monopolize:' });
    fireEvent.click(within(picker).getByRole('radio', { name: first }));
    expect(within(picker).getByRole('radio', { name: first })).toBeChecked();

    fireEvent.click(within(picker).getByRole('button', { name: `Map of where ${second} is available` }));
    expect(screen.getByRole('heading', { name: `${second} · Available in` })).toBeInTheDocument();
    const map = screen.getByRole('dialog', { name: `${second} · Available in` });
    fireEvent.click(within(map).getByRole('button', { name: 'Close' }));
    expect(screen.getByRole('dialog', { name: `Buy ${UPGRADE_NAMES['commodities-exchange']}` })).toBeInTheDocument();

    expect(within(picker).getByRole('radio', { name: first })).toBeChecked();
    expect(within(picker).getByRole('radio', { name: second })).not.toBeChecked();
  });

  test("every commodity's labels stay on the board, clear of each other and of the other cities' dots", () => {
    const fontSize = LABEL_SIZE;
    for (const [commodity, { cities }] of commodities) {
      const labels = boardLabels(cities, fontSize, MARKER_CLEARANCE);
      expect(labels.map((l) => l.name)).toEqual(cities.filter((c: string) => CITY_POINTS[c]));
      const boxes = labels.map((l) => {
        const width = l.name.length * 0.56 * fontSize;
        const minX = l.anchor === 'middle' ? l.labelX - width / 2 : l.anchor === 'start' ? l.labelX : l.labelX - width;
        return { name: l.name, minX, maxX: minX + width, minY: l.labelY - 0.72 * fontSize, maxY: l.labelY + 0.1 * fontSize };
      });
      for (const [i, a] of boxes.entries()) {
        expect(a.minX).toBeGreaterThanOrEqual(0);
        expect(a.maxX).toBeLessThanOrEqual(BOARD_WIDTH);
        expect(a.minY).toBeGreaterThanOrEqual(0);
        expect(a.maxY).toBeLessThanOrEqual(BOARD_HEIGHT);
        for (const b of boxes.slice(i + 1)) {
          expect(a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY, `${commodity}: ${a.name} and ${b.name}`).toBe(false);
        }
        for (const other of cities.filter((c: string) => c !== a.name && CITY_POINTS[c])) {
          const { x, y, r } = CITY_POINTS[other];
          const dx = Math.max(a.minX - x, 0, x - a.maxX);
          const dy = Math.max(a.minY - y, 0, y - a.maxY);
          expect(Math.hypot(dx, dy), `${commodity}: ${a.name}'s label on ${other}'s dot`).toBeGreaterThanOrEqual(r + MARKER_CLEARANCE);
        }
      }
    }
  });
});

describe('PrivateContractOfferSheet', () => {
  const G = { contracts: [], players: [['0', player()]], independentRailroads: {} } as never;
  const ctx = { currentPlayer: '0' } as never;

  test('tapping an offer selects it; the Take button takes it', () => {
    const onSelect = vi.fn();
    render(<PrivateContractOfferSheet G={G} ctx={ctx} onSelect={onSelect} onClose={() => {}} />);
    expect(screen.getByRole('button', { name: 'Take a contract' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /^Map of where/ })).toBeNull();

    // The offers are a radio group: one choice, arrow keys move it.
    const offersGroup = screen.getByRole('radiogroup', { name: 'Contracts offered' });
    const offer = (name: RegExp) => within(offersGroup).getByRole('radio', { name });
    fireEvent.click(offer(/^Lead to Chicago/));
    expect(onSelect).not.toHaveBeenCalled();
    expect(offer(/^Lead to Chicago/)).toBeChecked();
    expect(offer(/^Coal to Boston/)).not.toBeChecked();
    // The selected row's value gives way to the map icon; the other keeps its value.
    expect(offer(/^Lead to Chicago/).closest('label')).not.toHaveTextContent('$');
    expect(offer(/^Coal to Boston/).closest('label')).toHaveTextContent('$');
    expect(screen.getByRole('button', { name: 'Map of where Lead is available' })).toBeInTheDocument();

    const take = screen.getByRole('button', { name: 'Take Lead to Chicago' });
    expect(take).toBeEnabled();
    // The value isn't repeated under the button.
    expect(take.parentElement!.textContent!.match(/\$/g)).toHaveLength(1);
    fireEvent.click(take);
    expect(onSelect).toHaveBeenCalledWith('lead', 'Chicago');
  });

  test('cannot be cancelled: no Close, and Escape leaves it open; the map closes only itself', () => {
    const onClose = vi.fn();
    render(<PrivateContractOfferSheet G={G} ctx={ctx} onSelect={() => {}} onClose={onClose} />);
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('radio', { name: /^Coal to Boston/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Map of where Coal is available' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('heading', { name: 'Coal · Available in' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Take Coal to Boston' })).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
  });

  test('with no offers to take, it can be closed', () => {
    const saved = offers.list;
    offers.list = [];
    try {
      const onClose = vi.fn();
      render(<PrivateContractOfferSheet G={G} ctx={ctx} onSelect={() => {}} onClose={onClose} />);
      expect(screen.getByText('No contracts can be offered right now.')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: 'Close' }));
      expect(onClose).toHaveBeenCalledTimes(1);
    } finally {
      offers.list = saved;
    }
  });
});
