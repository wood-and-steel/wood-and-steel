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
import { ClaimSheet } from './ClaimSheet';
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
    render(<DeliveryReceipt canAct playerID="0" contract={contract} player={{ ...player(), track: undefined }} ties={0} onDeliver={() => true} onClose={onClose} />);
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
    expect(document.querySelectorAll('.commodityMap__marker--plain')).toHaveLength(coalCities.length);
    // Every dot is solid red, with no track: this game doesn't record it.
    expect(document.querySelector('.commodityMap__center')).toBeNull();
    expect(document.querySelector('.mapTrack')).toBeNull();
    expect(within(map).queryByRole('group')).toBeNull();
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
    const picker = screen.getByRole('radiogroup', { name: 'Commodity' });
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

  test("the contract sheets' maps show the player's network", () => {
    const me = { ...player(), track: ['Cincinnati-Pittsburgh'] };
    const expectNetwork = () => {
      fireEvent.click(screen.getByRole('button', { name: 'Map of where Coal is available' }));
      const map = screen.getByRole('dialog', { name: 'Coal · Available in' });
      expect(map.querySelectorAll('.mapTrack__line[data-owner="0"]')).toHaveLength(1);
      expect(map.querySelectorAll('.commodityMap__marker--unconnected')).toHaveLength(4);
      expect(within(map).getByRole('group', { name: 'In your network' })).toHaveTextContent('Cincinnati, Pittsburgh');
      expect(within(map).getByRole('group', { name: 'Not connected' })).toHaveTextContent('Atlanta, Butte, Calgary, Chicago');
    };
    const receipt = render(<DeliveryReceipt canAct playerID="0" contract={contract} player={me} ties={0} onDeliver={() => true} onClose={() => {}} />);
    expectNetwork();
    receipt.unmount();

    const market: Contract = { ...contract, type: 'market', playerID: null };
    for (const refusal of [null, 'No']) {
      const claim = render(<ClaimSheet canAct playerID="0" contract={market} player={me} ties={0} refusal={refusal} onClaim={() => true} onClose={() => {}} />);
      expectNetwork();
      claim.unmount();
    }

    const G = { contracts: [], players: [['0', me]], independentRailroads: {} } as never;
    render(<PrivateContractOfferSheet G={G} ctx={{ currentPlayer: '0' } as never} onSelect={() => {}} onClose={() => {}} />);
    fireEvent.click(screen.getByRole('radio', { name: /^Coal to Boston/ }));
    expectNetwork();
  });

  const openExchange = (track: string[] | undefined, others: [string, ReturnType<typeof player>][] = []) => {
    const me = { ...player(), cash: 100000, track };
    render(
      <ActionsSheet
        trackPlan={noPlan}
        G={{ contracts: [], players: [['0', me], ...others], independentRailroads: {} } as never}
        playerID="0"
        player={me}
        moves={{} as Moves}
        initialView="upgrade"
        onNewPrivateContract={() => {}}
        onClose={() => {}}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: new RegExp(UPGRADE_NAMES['commodities-exchange']) }));
  };

  test("the Exchange picker has a bullet for each supplying city, filled for those in the player's network", () => {
    // Boston and Syracuse supply machinery; no city here supplies cattle.
    openExchange(['Boston-Syracuse']);
    const bullets = (name: string) => {
      const row = screen.getByRole('radio', { name }).closest('label')!;
      return [row.querySelectorAll('.actionBullet--taken').length, row.querySelectorAll('.actionBullet').length];
    };
    expect(bullets('Machinery')).toEqual([2, 6]);
    expect(bullets('Cattle')).toEqual([0, 4]);
    expect(screen.getByRole('radio', { name: 'Machinery' })).toHaveAccessibleDescription('1 tie at game end, 2 of 6 cities in your network');
  });

  test('the Exchange picker groups commodities by their number of cities, with the most end-of-game ties first', () => {
    openExchange([]);
    const groups = screen.getAllByRole('group').map((g) => [
      g.querySelector('h3')!.textContent,
      [...g.querySelectorAll('.exchangePicker__choose')].map(
        (row) => `${row.querySelector('.exchangePicker__name')!.firstChild!.textContent} ${row.querySelector('.contractRow__ties')!.textContent}`
      ),
    ]);
    expect(groups).toEqual([
      ['In 2 cities', ['Nickel 1 tie']],
      ['In 3 cities', ['Fish 5 ties', 'Fruit 4 ties', 'Sheep 3 ties', 'Wine 2 ties', 'Cotton 1 tie', 'Tourists 1 tie']],
      ['In 4 cities', ['Copper 6 ties', 'Lead 5 ties', 'Iron ore 3 ties', 'Cattle 2 ties', 'Textiles 1 tie']],
      ['In 5 cities', ['Imports 6 ties', 'Grain 2 ties']],
      ['In 6 cities', ['Coal 5 ties', 'Wood 5 ties', 'Machinery 1 tie']],
    ]);
  });

  test("the cost box shows the chosen Exchange's end-of-game ties, and a dash before a choice", () => {
    openExchange([]);
    const ties = () => screen.getByText('Ties at game end').nextSibling;
    expect(ties()).toHaveTextContent('–');
    fireEvent.click(screen.getByRole('radio', { name: 'Fish' }));
    expect(ties()).toHaveTextContent('5 ties');
  });

  test("the Exchange picker's map shows the player's track, and a white center on each city outside their network", () => {
    openExchange(['Boston-Syracuse']);
    fireEvent.click(screen.getByRole('button', { name: 'Map of where Machinery is available' }));
    expect(screen.getByRole('group', { name: 'In your network' })).toHaveTextContent('Boston, Syracuse');
    expect(screen.getByRole('group', { name: 'Not connected' })).toHaveTextContent('Chicago, Detroit, Milwaukee, Toronto');
    expect(document.querySelectorAll('.mapTrack__line[data-owner="0"]')).toHaveLength(1);
    expect(document.querySelector('.mapTrack__city')).toBeNull();
    // The track and the connected cities are in the player's color; the others are black rings.
    const color = document.querySelector('.mapTrack__line[data-owner="0"]')!.getAttribute('stroke');
    expect(color).toMatch(/^#/);
    const markers = [...document.querySelectorAll('.commodityMap__marker')];
    expect(markers.filter((m) => m.getAttribute('fill') === color)).toHaveLength(2);
    expect(markers.filter((m) => m.classList.contains('commodityMap__marker--unconnected'))).toHaveLength(4);
    expect(document.querySelector('.commodityMap__marker--plain')).toBeNull();
    const centers = [...document.querySelectorAll('.commodityMap__center')].map((c) => Number(c.getAttribute('cx')));
    expect(centers).toEqual(['Chicago', 'Detroit', 'Milwaukee', 'Toronto'].map((city) => CITY_POINTS[city].x));
  });

  test("the Exchange picker's map says when no city is in the network, and leaves out Not connected when all are", () => {
    openExchange(['Kansas City-Omaha', 'Thunder Bay-Winnipeg']);
    fireEvent.click(screen.getByRole('button', { name: 'Map of where Cattle is available' }));
    expect(screen.getByRole('group', { name: 'In your network' })).toHaveTextContent('Kansas City, Omaha, Thunder Bay, Winnipeg');
    expect(screen.queryByRole('group', { name: 'Not connected' })).toBeNull();
    fireEvent.click(within(screen.getByRole('dialog', { name: /Available in/ })).getByRole('button', { name: 'Close' }));
    fireEvent.click(screen.getByRole('button', { name: 'Map of where Copper is available' }));
    const none = within(screen.getByRole('group', { name: 'In your network' })).getByText('No cities');
    expect(none.tagName).toBe('EM');
    expect(screen.getByRole('group', { name: 'Not connected' })).toHaveTextContent('Boise, Calgary, Flagstaff, Phoenix');
  });

  test("the Exchange picker has no bullets in a game that doesn't record track", () => {
    openExchange(undefined);
    expect(screen.getByRole('radio', { name: 'Machinery' })).toBeInTheDocument();
    expect(document.querySelector('.actionBullet')).toBeNull();
    // Nor can it check the network, so it trusts the player.
    fireEvent.click(screen.getByRole('radio', { name: 'Machinery' }));
    expect(screen.getByRole('button', { name: 'Buy Machinery Exchange for $20K' })).toBeEnabled();
  });

  test("another player's Exchange stays in the picker, disabled, with its owner in place of the bullets and no ties", () => {
    openExchange(['Boston-Syracuse'], [['1', { ...newPlayerProps('Ben'), exchangeCommodity: 'machinery' }]]);
    const machinery = screen.getByRole('radio', { name: 'Machinery Owner: Ben' });
    expect(machinery).toBeDisabled();
    const row = machinery.closest('label')!;
    expect(row).toHaveTextContent('Owner: Ben');
    expect(row.querySelector('.actionBullet')).toBeNull();
    expect(row.querySelector('.contractRow__ties')).toBeNull();
    expect(screen.getByTitle('Ben')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Map of where Machinery is available' })).toBeNull();
    expect(screen.getByRole('radio', { name: 'Coal' })).toBeEnabled();
    expect(screen.getAllByText(/^Owner:/)).toHaveLength(1);
  });

  test('the Exchange Buy button names the chosen commodity, and is enabled once the network has every supplying city', () => {
    openExchange(['Kansas City-Omaha', 'Thunder Bay-Winnipeg', 'Boston-Syracuse']);
    expect(screen.getByRole('button', { name: 'Buy Commodities Exchange for $20K' })).toBeDisabled();
    expect(screen.queryByText(/^Choose a commodity/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: 'Cattle' }));
    expect(screen.getByRole('button', { name: 'Buy Cattle Exchange for $20K' })).toBeEnabled();
    fireEvent.click(screen.getByRole('radio', { name: 'Machinery' }));
    const buy = screen.getByRole('button', { name: 'Buy Machinery Exchange for $20K' });
    expect(buy).toBeDisabled();
    expect(buy).toHaveAccessibleDescription(/^Available once your network includes every city/);
    fireEvent.click(screen.getByRole('radio', { name: 'Tourists' }));
    expect(screen.getByRole('button', { name: 'Buy Tourism Exchange for $20K' })).toBeInTheDocument();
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
