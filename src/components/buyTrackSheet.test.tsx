/// <reference types="@testing-library/jest-dom" />
/**
 * Buy track in a game that records track (docs/TRACK_BUYING_PLAN.md): choose a destination,
 * choose a route, review the plan and buy it. Prices are the rulebook's Build Track example.
 */
import React from 'react';
import { beforeEach, describe, expect, test, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen, within } from '@testing-library/react';
import type { Contract } from '../Contract';
import { useTrackPlan } from '../hooks/useTrackPlan';
import type { GameState, PlayerProps } from '../stores/gameStore';
import type { Moves } from '../stores/moves';
import { newPlayerProps } from '../stores/playerDefaults';
import { ActionsSheet } from './ActionsSheet';

const START = 'New York-Philadelphia';
const PITTSBURGH = 'Philadelphia-Pittsburgh';
const CLEVELAND = 'Cleveland-Pittsburgh';

interface Setup {
  me?: Partial<PlayerProps>;
  other?: Partial<PlayerProps>;
  contracts?: Partial<Contract>[];
  railroad?: string[];
}

const game = ({ me = {}, other = {}, contracts = [], railroad = [] }: Setup): GameState =>
  ({
    contracts,
    players: [
      ['0', { ...newPlayerProps('Ada'), track: [START], cash: 20000, ...me }],
      ['1', { ...newPlayerProps('Ben'), track: ['Boston-Portland ME'], ...other }],
    ],
    independentRailroads: { Erie: { name: 'Erie', routes: railroad.map((key) => ({ key, addedInRound: 0 })) } },
  }) as unknown as GameState;

const buyTrack = vi.fn((_segments: string[]) => true);
const onClose = vi.fn();
beforeEach(() => {
  buyTrack.mockClear();
  onClose.mockClear();
});

/** Actions over a plan that outlives it, as on the game page. */
function Page({ setup, open = true }: { setup: Setup; open?: boolean }) {
  const plan = useTrackPlan('GAME', '0');
  const G = game(setup);
  return open ? (
    <ActionsSheet
      G={G}
      playerID="0"
      player={G.players[0][1]}
      moves={{ buyTrack } as unknown as Moves}
      trackPlan={plan}
      onNewPrivateContract={() => {}}
      onClose={onClose}
    />
  ) : null;
}

const button = (name: string | RegExp) => screen.getByRole('button', { name });
const click = (name: string | RegExp) => fireEvent.click(button(name));
const openTrack = (setup: Setup = {}) => {
  const view = render(<Page setup={setup} />);
  click(/^Buy track/);
  return view;
};
const plan = () => screen.getByRole('group', { name: 'Your plan' });
/** From Where to? to a plan of New York – Philadelphia – Pittsburgh – Cleveland, $8K. */
const planCleveland = () => {
  click(/^Cleveland/);
  click('Add to plan');
};

describe('choosing a destination', () => {
  test('lists contract destinations first, then new cities by distance, with prices and routes', () => {
    openTrack({
      contracts: [
        { id: 'a', commodity: 'coal', destinationKey: 'Cleveland', type: 'private', playerID: '0', fulfilled: false },
        { id: 'b', commodity: 'wood', destinationKey: 'Boston', type: 'private', playerID: '1', fulfilled: false },
        { id: 'c', commodity: 'fish', destinationKey: 'Washington', type: 'market', playerID: '0', fulfilled: true },
      ],
    });
    expect(screen.getByRole('dialog', { name: 'Where to?' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Your contracts',
      '1 segment away',
      '2 segments away',
    ]);
    const mine = within(screen.getByRole('region', { name: 'Your contracts' })).getAllByRole('button');
    expect(mine).toHaveLength(1);
    expect(mine[0]).toHaveTextContent('Cleveland');
    expect(mine[0]).toHaveTextContent('from $8K');
    expect(mine[0]).toHaveTextContent('Deliver Coal · 1 segment away · 3 routes');
    expect(within(screen.getByRole('region', { name: '1 segment away' })).getByRole('button', { name: /^Boston/ })).toHaveTextContent('from $3K');
  });

  test('says how far short the player is', () => {
    openTrack({ me: { cash: 5000 } });
    expect(button(/^Cleveland/)).toHaveTextContent('from $8K · $3K short');
  });

  test('a city with one route goes straight to the plan', () => {
    openTrack({ railroad: ['Cleveland-New York', 'New York-Syracuse'] });
    click(/^Cleveland/);
    expect(screen.getByRole('dialog', { name: 'Buy track' })).toBeInTheDocument();
    expect(plan()).toHaveTextContent('Philadelphia to Pittsburgh');
    expect(plan()).toHaveTextContent('Pittsburgh to Cleveland');
  });

  test('Back returns to Actions', () => {
    openTrack();
    click('Back');
    expect(screen.getByRole('dialog', { name: 'Actions' })).toBeInTheDocument();
    expect(button(/^Buy track/)).toHaveTextContent('Up to 2 segments');
  });
});

describe('choosing a route', () => {
  test('lists routes cheapest first and adds the one chosen', () => {
    openTrack();
    click(/^Cleveland/);
    const routes = within(screen.getByRole('radiogroup', { name: 'Route to Cleveland' }));
    expect(routes.getAllByRole('radio')).toHaveLength(3);
    expect(routes.getAllByRole('radio')[0]).toBeChecked();
    expect(routes.getByRole('radio', { name: /From Philadelphia, via Pittsburgh/ })).toBeChecked();
    const direct = routes.getByRole('radio', { name: /From New York \$10K/ });
    fireEvent.click(direct);
    expect(direct).toBeChecked();
    expect(document.querySelector('[data-planned]')).toHaveAttribute('data-planned', 'Cleveland-New York');
    click('Add to plan');
    expect(plan()).toHaveTextContent('New York to Cleveland');
  });

  test('joins two of your own cities, direct segments first', () => {
    openTrack({ me: { track: [START, PITTSBURGH, CLEVELAND] } });
    fireEvent.click(within(screen.getByRole('region', { name: 'Already in your network' })).getByRole('button', { name: /^Cleveland/ }));
    expect(screen.getByRole('dialog', { name: 'New routes to Cleveland' })).toBeInTheDocument();
    expect(screen.getAllByRole('radio')[0]).toHaveAccessibleName(/From New York \$10K/);
  });

  test('shows five routes until asked for all of them', () => {
    openTrack({ me: { upgrades: ['employment-office'], track: [START, PITTSBURGH, CLEVELAND, 'Chicago-Cleveland'] } });
    click(/^Saint Louis/);
    expect(screen.getAllByRole('radio')).toHaveLength(5);
    const all = button(/^Show all \d+ routes$/);
    const count = Number(all.textContent!.match(/\d+/)![0]);
    fireEvent.click(all);
    expect(screen.getAllByRole('radio')).toHaveLength(count);
  });

  test('keeps the chosen route when the list changes while others play', () => {
    const { rerender } = openTrack();
    click(/^Cleveland/);
    fireEvent.click(screen.getByRole('radio', { name: /From New York \$10K/ }));
    rerender(<Page setup={{ railroad: ['Cleveland-Syracuse'] }} />);
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getByRole('radio', { name: /From New York \$10K/ })).toBeChecked();
  });
});

describe('the plan', () => {
  test('totals the segments with why each costs what it does, and buys them', () => {
    openTrack({ me: { hubCity: 'Philadelphia' }, other: { track: [PITTSBURGH] } });
    click(/^Cleveland/);
    fireEvent.click(screen.getByRole('radio', { name: /From Philadelphia/ }));
    click('Add to plan');
    expect(plan()).toHaveTextContent('Mountain · Parallel to Ben · Hub, $1K off');
    expect(plan()).toHaveTextContent('Total$8K');
    expect(plan()).toHaveTextContent('Cash$20K → $12K');
    click('Buy 2 segments for $8K');
    expect(buyTrack).toHaveBeenCalledWith([PITTSBURGH, CLEVELAND]);
    expect(onClose).toHaveBeenCalled();
  });

  test('takes another destination while there are segments left', () => {
    openTrack();
    click(/^Pittsburgh/);
    click('Add to plan');
    click('Add another destination');
    expect(screen.getByText('1 segment left in this purchase.')).toBeInTheDocument();
    click(/^Washington/);
    click('Add to plan');
    expect(screen.queryByRole('button', { name: 'Add another destination' })).toBeNull();
    expect(button(/^Buy 2 segments/)).toBeEnabled();
  });

  test('short of cash, it waits: Buy comes back once there is enough', () => {
    const { rerender } = openTrack({ me: { cash: 5000 } });
    planCleveland();
    expect(screen.getByText(/^\$3K short/)).toBeInTheDocument();
    expect(button(/^Buy 2 segments/)).toBeDisabled();
    rerender(<Page setup={{ me: { cash: 10000 } }} />);
    expect(button(/^Buy 2 segments/)).toBeEnabled();
  });

  test('outlives the sheet, and shows in Actions', () => {
    const { rerender } = openTrack();
    planCleveland();
    rerender(<Page setup={{}} open={false} />);
    rerender(<Page setup={{}} />);
    expect(button(/^Buy track/)).toHaveTextContent('Your plan: 2 segments, $8K');
    click(/^Buy track/);
    expect(plan()).toHaveTextContent('Philadelphia to Pittsburgh');
  });

  test('is gone once bought, but stays if the move is refused', () => {
    openTrack();
    planCleveland();
    buyTrack.mockReturnValueOnce(false);
    click(/^Buy 2 segments/);
    expect(onClose).not.toHaveBeenCalled();
    expect(plan()).toBeInTheDocument();
    click(/^Buy 2 segments/);
    expect(onClose).toHaveBeenCalled();
    expect(screen.queryByRole('group', { name: 'Your plan' })).toBeNull();
  });

  test('removing a segment takes out what only connected through it, and keeps focus in the plan', () => {
    openTrack();
    planCleveland();
    click('Remove Pittsburgh to Cleveland');
    expect(plan()).toHaveFocus();
    expect(button('Buy 1 segment for $6K')).toBeEnabled();
    click('Discard plan');
    expect(screen.getByRole('dialog', { name: 'Where to?' })).toBeInTheDocument();
    planCleveland();
    click('Remove Philadelphia to Pittsburgh');
    expect(screen.getByRole('dialog', { name: 'Where to?' })).toBeInTheDocument();
  });

  test("can't be bought once a railroad takes a segment, and doesn't change by itself", () => {
    const { rerender } = openTrack();
    planCleveland();
    rerender(<Page setup={{ railroad: [CLEVELAND] }} />);
    expect(screen.getByText(/belongs to an independent railroad/)).toBeInTheDocument();
    expect(button(/^Buy 2 segments/)).toBeDisabled();
    expect(plan()).toHaveTextContent('Pittsburgh to Cleveland');
  });
});

test("a plan belongs to one game and player", () => {
  const { result, rerender } = renderHook(({ code, id }) => useTrackPlan(code, id), { initialProps: { code: 'A', id: '0' } });
  act(() => result.current.setSegments([PITTSBURGH]));
  expect(result.current.segments).toEqual([PITTSBURGH]);
  rerender({ code: 'B', id: '0' });
  expect(result.current.segments).toEqual([]);
});
