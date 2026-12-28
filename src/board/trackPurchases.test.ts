import { emptyBoardState, setRouteOwners, startTurn, claimRoute, unclaimRoute, type BoardState } from './boardOps';
import { addedRouteKeys, keepOrder, purchaseNote, trackPurchases } from './trackPurchases';

const turn = { turn: 2, pos: 0, playerID: '0' };

function boardAtTurnStart(): BoardState {
  let s = setRouteOwners(emptyBoardState(), 'Chicago-Cincinnati', ['1']);
  s = setRouteOwners(s, 'Atlanta-Savannah', ['0']);
  return startTurn(s, turn);
}

describe('trackPurchases', () => {
  it("lists only the current player's routes added this turn, priced", () => {
    let s = boardAtTurnStart();
    s = claimRoute(s, 'Chicago-Cincinnati', '0'); // parallel to player 1
    s = claimRoute(s, 'Charleston-Raleigh', '0');
    s = claimRoute(s, 'Boston-New York', '1'); // another player's color
    expect(addedRouteKeys(s, turn)).toEqual(['Chicago-Cincinnati', 'Charleston-Raleigh']);
    expect(trackPurchases(s, turn, null)).toEqual([
      { routeKey: 'Chicago-Cincinnati', label: 'Chicago–Cincinnati', cost: 5000, parallel: true, hub: false },
      { routeKey: 'Charleston-Raleigh', label: 'Charleston–Raleigh', cost: 3000, parallel: false, hub: false },
    ]);
  });

  it('charges more for the third track on a route', () => {
    const s = startTurn(setRouteOwners(emptyBoardState(), 'Chicago-Cincinnati', ['1', '2']), turn);
    expect(trackPurchases(claimRoute(s, 'Chicago-Cincinnati', '0'), turn, null)[0]).toMatchObject({ cost: 6000, parallel: true });
  });

  it('applies the Hub discount and drops routes the player toggles off', () => {
    let s = claimRoute(boardAtTurnStart(), 'Charleston-Raleigh', '0');
    expect(trackPurchases(s, turn, 'Raleigh')[0]).toMatchObject({ cost: 2000, hub: true });
    s = unclaimRoute(s, 'Charleston-Raleigh', '0');
    expect(trackPurchases(s, turn, null)).toEqual([]);
  });

  it('shows nothing when the remembered turn is not this one', () => {
    const s = claimRoute(boardAtTurnStart(), 'Charleston-Raleigh', '0');
    expect(addedRouteKeys(s, { ...turn, pos: 1, playerID: '1' })).toEqual([]);
    expect(addedRouteKeys(claimRoute(emptyBoardState(), 'Charleston-Raleigh', '0'), turn)).toEqual([]);
  });

  it('notes parallel and hub in parentheses', () => {
    expect(purchaseNote({ parallel: false, hub: false })).toBe('');
    expect(purchaseNote({ parallel: true, hub: false })).toBe('(parallel)');
    expect(purchaseNote({ parallel: false, hub: true })).toBe('(hub)');
    expect(purchaseNote({ parallel: true, hub: true })).toBe('(parallel + hub)');
  });

  it('keeps the order routes were drawn in', () => {
    expect(keepOrder(['b', 'a'], ['a', 'b', 'c'])).toEqual(['b', 'a', 'c']);
    expect(keepOrder(['b', 'a'], ['a'])).toEqual(['a']);
  });
});
