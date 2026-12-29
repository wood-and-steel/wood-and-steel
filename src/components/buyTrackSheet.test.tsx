/// <reference types="@testing-library/jest-dom" />
/**
 * Build track in a game that records track (docs/TRACK_BUYING_PLAN.md): choose a destination,
 * choose a route, review the plan and buy it. Prices are the rulebook's Build Track example. The
 * saved plan across turns and reloads is in trackPlan.test.tsx.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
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
  /** Track of players after Ben, one list each. */
  more?: string[][];
}

const game = ({ me = {}, other = {}, contracts = [], railroad = [], more = [] }: Setup): GameState =>
  ({
    contracts,
    players: [
      ['0', { ...newPlayerProps('Ada'), track: [START], cash: 20000, ...me }],
      ['1', { ...newPlayerProps('Ben'), track: ['Boston-Portland ME'], ...other }],
      ...more.map((track, i) => [String(i + 2), { ...newPlayerProps(['Cy', 'Di'][i]), track }]),
    ],
    independentRailroads: { Erie: { name: 'Erie', routes: railroad.map((key) => ({ key, addedInRound: 0 })) } },
  }) as unknown as GameState;

const buyTrack = vi.fn((_segments: string[]) => true);
const onClose = vi.fn();
beforeEach(() => {
  window.localStorage.clear();
  buyTrack.mockClear();
  onClose.mockClear();
});

/** Actions over a plan that outlives it, as on the game page. */
function Page({ setup, open = true }: { setup: Setup; open?: boolean }) {
  const [bought, setBought] = React.useState<string[]>([]);
  const mine = [...(setup.me?.track ?? [START]), ...bought];
  const G = game({ ...setup, me: { ...setup.me, track: mine } });
  const plan = useTrackPlan('GAME', '0', mine, '1:0');
  const moves = {
    buyTrack: (segments: string[]) => {
      const done = buyTrack(segments);
      if (done) setBought(segments);
      return done;
    },
  } as unknown as Moves;
  return open ? (
    <ActionsSheet
      G={G}
      playerID="0"
      player={G.players[0][1]}
      moves={moves}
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
  click(/^Build track/);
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
    expect(screen.getByRole('dialog', { name: 'Build track' })).toBeInTheDocument();
    expect(plan()).toHaveTextContent('Philadelphia to Pittsburgh');
    expect(plan()).toHaveTextContent('Pittsburgh to Cleveland');
  });

  test('Back returns to Actions', () => {
    openTrack();
    click('Back');
    expect(screen.getByRole('dialog', { name: 'Actions' })).toBeInTheDocument();
    expect(button(/^Build track/)).toHaveTextContent('Up to 2 segments');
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

describe('the map', () => {
  const board = () => document.querySelector('.trackMap__board')!;
  const width = () => parseFloat(board().getAttribute('width')!);
  const map = () => screen.getByRole('group', { name: /^Map/ });
  const fingers = (gap: number) => [
    { identifier: 1, clientX: 100 - gap / 2, clientY: 50 },
    { identifier: 2, clientX: 100 + gap / 2, clientY: 50 },
  ];
  const openMap = () => {
    openTrack({ contracts: [{ id: 'a', commodity: 'coal', destinationKey: 'Cleveland', type: 'private', playerID: '0', fulfilled: false }] });
    click(/^Cleveland/);
  };

  test('has no contract tags, and a button that zooms out and back in', () => {
    openMap();
    expect(map()).not.toHaveTextContent('Deliver');
    const near = width();
    click('Zoom out');
    expect(width()).toBeLessThan(near);
    click('Zoom in');
    expect(width()).toBe(near);
  });

  test('pinching zooms the map instead of the page, within limits', () => {
    openMap();
    const near = width();
    // fireEvent returns false when the browser's own handling was prevented.
    expect(fireEvent.touchStart(map(), { targetTouches: fingers(100) })).toBe(false);
    expect(fireEvent.touchMove(map(), { targetTouches: fingers(150) })).toBe(false);
    expect(width()).toBeCloseTo(near * 1.5);
    fireEvent.touchMove(map(), { targetTouches: fingers(1000) });
    expect(width()).toBeCloseTo(near * 2);
    fireEvent.touchMove(map(), { targetTouches: fingers(10) });
    expect(button('Zoom in')).toBeInTheDocument();
    fireEvent.touchEnd(map(), { targetTouches: [] });
    // The next step keeps the zoom.
    const far = width();
    click('Add to plan');
    expect(width()).toBe(far);
  });

  test('keeps the point between the fingers when the board is narrower than the map', () => {
    openMap();
    click('Zoom out');
    const boardWidth = () => width() * 16;
    // A landscape phone: scrollWidth is never less than the scroll area's own width.
    Object.defineProperty(map(), 'scrollWidth', { get: () => Math.max(700, boardWidth()) });
    board().getBoundingClientRect = () => ({ width: boardWidth(), height: boardWidth() / 2 }) as DOMRect;
    map().scrollLeft = 0;
    const share = 100 / boardWidth();
    fireEvent.touchStart(map(), { targetTouches: fingers(100) });
    fireEvent.touchMove(map(), { targetTouches: fingers(180) });
    expect((map().scrollLeft + 100) / boardWidth()).toBeCloseTo(share);
  });

  test('stops scrolling only while pinching', () => {
    openMap();
    fireEvent.touchStart(map(), { targetTouches: fingers(100) });
    expect(map()).toHaveClass('trackMap__scroll--pinching');
    fireEvent.touchEnd(map(), { targetTouches: fingers(100).slice(0, 1) });
    expect(map()).not.toHaveClass('trackMap__scroll--pinching');
  });

  test('a finger resting off the map leaves the other to scroll it', () => {
    openMap();
    const near = width();
    const touches = { touches: fingers(100), targetTouches: fingers(100).slice(1) };
    expect(fireEvent.touchStart(map(), touches)).toBe(true);
    expect(fireEvent.touchMove(map(), { touches: fingers(150), targetTouches: fingers(150).slice(1) })).toBe(true);
    expect(width()).toBe(near);
  });

  test('one finger is left to the browser, to scroll', () => {
    openMap();
    const near = width();
    expect(fireEvent.touchStart(map(), { targetTouches: fingers(100).slice(0, 1) })).toBe(true);
    expect(fireEvent.touchMove(map(), { targetTouches: fingers(150).slice(0, 1) })).toBe(true);
    expect(width()).toBe(near);
  });
});

describe('the map moving between routes', () => {
  /** jsdom lays nothing out: a phone's map, 340 by 208, over a board 1110 wide. */
  let lastId = 0;
  let frames = new Map<number, FrameRequestCallback>();
  const map = () => screen.getByRole('group', { name: /^Map/ });
  const place = () => [map().scrollLeft, map().scrollTop];
  const frameAt = (time: number) => {
    const due = [...frames.values()];
    frames.clear();
    due.forEach((callback) => callback(time));
  };
  const choose = (name: RegExp) => fireEvent.click(screen.getByRole('radio', { name }));
  const NEW_YORK = /From New York \$10K/;
  const PHILADELPHIA = /From Philadelphia/;

  beforeEach(() => {
    lastId = 0;
    frames = new Map();
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.set(++lastId, callback);
      return lastId;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(340);
    vi.spyOn(Element.prototype, 'clientHeight', 'get').mockReturnValue(208);
    vi.spyOn(Element.prototype, 'scrollWidth', 'get').mockReturnValue(1110);
    vi.spyOn(Element.prototype, 'scrollHeight', 'get').mockReturnValue(700);
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ width: 1110, height: 700 } as DOMRect);
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  /** Opens the routes to Cleveland, and finds where the map goes for each of two. */
  const openRoutes = () => {
    openTrack();
    click(/^Cleveland/);
    expect(frames.size).toBe(0); // It opens in place
    const settle = (name: RegExp) => {
      choose(name);
      frameAt(0);
      frameAt(300);
      return place();
    };
    const newYork = settle(NEW_YORK);
    const philadelphia = settle(PHILADELPHIA);
    expect(newYork).not.toEqual(philadelphia);
    return { newYork, philadelphia };
  };

  test('shows the new route, then pans to it, easing out', () => {
    const { newYork, philadelphia } = openRoutes();
    choose(NEW_YORK);
    frameAt(1000);
    expect(place()).toEqual(philadelphia);
    frameAt(1150);
    const share = (map().scrollLeft - philadelphia[0]) / (newYork[0] - philadelphia[0]);
    expect(share).toBeCloseTo(0.875);
    frameAt(1300);
    expect(place()).toEqual(newYork);
    expect(frames.size).toBe(0);
  });

  test('another route chosen on the way redirects it from where it is', () => {
    const { philadelphia } = openRoutes();
    choose(NEW_YORK);
    frameAt(1000);
    frameAt(1100);
    const partWay = place();
    choose(PHILADELPHIA);
    expect(frames.size).toBe(1);
    frameAt(1116);
    expect(place()).toEqual(partWay);
    frameAt(1416);
    expect(place()).toEqual(philadelphia);
  });

  test('jumps when the player had moved the map more than a view away', () => {
    const { newYork } = openRoutes();
    map().scrollLeft = newYork[0] - 341;
    choose(NEW_YORK);
    expect(place()).toEqual(newYork);
    expect(frames.size).toBe(0);
  });

  test('jumps when the device asks for reduced motion', () => {
    const { newYork } = openRoutes();
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    choose(NEW_YORK);
    expect(place()).toEqual(newYork);
    expect(frames.size).toBe(0);
  });

  test.each(['touchStart', 'pointerDown', 'wheel', 'keyDown'] as const)('%s on the map stops it', (type) => {
    openRoutes();
    choose(NEW_YORK);
    frameAt(1000);
    fireEvent[type](map(), type === 'touchStart' ? { targetTouches: [{ identifier: 1, clientX: 0, clientY: 0 }] } : {});
    expect(frames.size).toBe(0);
  });

  test('jumps while a finger is on the map, so the two do not fight', () => {
    const { newYork, philadelphia } = openRoutes();
    const finger = { identifier: 1, clientX: 100, clientY: 50 };
    fireEvent.touchStart(map(), { targetTouches: [finger] });
    choose(NEW_YORK);
    expect(place()).toEqual(newYork);
    expect(frames.size).toBe(0);
    fireEvent.touchEnd(map(), { targetTouches: [] });
    choose(PHILADELPHIA);
    expect(place()).toEqual(newYork);
    expect(frames.size).toBe(1);
    frameAt(1000);
    frameAt(1300);
    expect(place()).toEqual(philadelphia);
  });

  test('a pinch under way keeps the map when a route is chosen', () => {
    openRoutes();
    const fingers = (gap: number) => [1, 2].map((identifier) => ({ identifier, clientX: identifier * gap, clientY: 50 }));
    fireEvent.touchStart(map(), { targetTouches: fingers(100) });
    choose(NEW_YORK);
    fireEvent.touchMove(map(), { targetTouches: fingers(120) });
    expect(frames.size).toBe(0);
  });

  test('zooming jumps, even part way through a pan', () => {
    openRoutes();
    choose(NEW_YORK);
    frameAt(1000);
    click('Zoom out');
    expect(frames.size).toBe(0);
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
    expect(button(/^Build track/)).toHaveTextContent('Your plan: 2 segments, $8K');
    click(/^Build track/);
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

  test('crosses out the old price when another player builds on a planned segment', () => {
    const { rerender } = openTrack();
    planCleveland();
    expect(document.querySelector('s')).toBeNull();
    rerender(<Page setup={{ other: { track: [CLEVELAND] } }} />);
    expect(plan()).toHaveTextContent('Parallel to Ben');
    expect(document.querySelectorAll('s')).toHaveLength(1);
    expect(plan()).toHaveTextContent('Was $2K $3K');
    expect(button('Buy 2 segments for $9K')).toBeEnabled();
  });

  test('says when other players have filled a planned segment, and offers other routes', () => {
    const { rerender } = openTrack();
    planCleveland();
    rerender(<Page setup={{ other: { track: [CLEVELAND] }, more: [[CLEVELAND]] }} />);
    expect(plan()).toHaveTextContent('Parallel to Ben and Cy');
    expect(plan()).toHaveTextContent('Was $2K $4K');
    rerender(<Page setup={{ other: { track: [CLEVELAND] }, more: [[CLEVELAND], [CLEVELAND]] }} />);
    expect(plan()).toHaveTextContent('Pittsburgh to ClevelandNow has 3 tracks, the most allowed');
    expect(plan()).toHaveTextContent('Total$6K');
    expect(button('Buy track')).toBeDisabled();
    expect(button('Other routes to Cleveland')).toBeInTheDocument();
  });

  test("says when a railroad has taken a segment, and what it cut off, without changing", () => {
    const { rerender } = openTrack();
    planCleveland();
    rerender(<Page setup={{ railroad: [PITTSBURGH] }} />);
    expect(plan()).toHaveTextContent('Philadelphia to PittsburghNow part of Erie');
    expect(plan()).toHaveTextContent('Pittsburgh to ClevelandNo longer connects to your track');
    expect(plan()).toHaveTextContent('Total$2K');
    expect(button('Buy track')).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Add another destination' })).toBeNull();
    // Only the Segments that can still be built are drawn as planned.
    expect([...document.querySelectorAll('[data-planned]')].map((el) => el.getAttribute('data-planned'))).toEqual([CLEVELAND]);
    // One route, so one link.
    expect(screen.getAllByRole('button', { name: /^Other routes/ })).toHaveLength(1);
  });

  test('offers other routes to the same city, which replace the broken one only when added', () => {
    const { rerender } = openTrack();
    planCleveland();
    rerender(<Page setup={{ railroad: [PITTSBURGH] }} />);
    click('Other routes to Cleveland');
    expect(screen.getByRole('dialog', { name: 'Routes to Cleveland' })).toBeInTheDocument();
    click('Back');
    expect(plan()).toHaveTextContent('Now part of Erie');
    click('Other routes to Cleveland');
    fireEvent.click(screen.getByRole('radio', { name: /From New York \$10K/ }));
    click('Add to plan');
    expect(plan()).not.toHaveTextContent('Erie');
    expect(plan()).not.toHaveTextContent('Pittsburgh');
    expect(button('Buy 1 segment for $10K')).toBeEnabled();
  });

  test('replacing one broken route keeps the rest of the plan that fits', () => {
    const { rerender } = openTrack({ me: { upgrades: ['employment-office'] } });
    click(/^Washington/);
    click('Add to plan');
    click('Add another destination');
    click(/^Pittsburgh/);
    fireEvent.click(screen.getByRole('radio', { name: /^From Philadelphia \$6K/ }));
    click('Add to plan');
    rerender(<Page setup={{ me: { upgrades: ['employment-office'] }, railroad: [PITTSBURGH] }} />);
    expect(plan()).toHaveTextContent('Now part of Erie');
    click('Other routes to Pittsburgh');
    click('Add to plan');
    expect(plan()).toHaveTextContent('Philadelphia to Washington');
    expect(plan()).not.toHaveTextContent('Erie');
    expect(button(/^Buy \d segments/)).toBeEnabled();
  });

  test('Actions says when the plan needs a change', () => {
    const { rerender } = openTrack();
    planCleveland();
    rerender(<Page setup={{}} open={false} />);
    rerender(<Page setup={{ railroad: [PITTSBURGH] }} />);
    expect(button(/^Build track/)).toHaveTextContent('Your plan needs a change');
  });
});
