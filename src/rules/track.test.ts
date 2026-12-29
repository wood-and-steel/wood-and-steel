import { cheapestTrackCost, nearHub, trackPrice } from './track';

describe('trackPrice', () => {
  it('charges the printed price, plus $1,000 for the second track and $2,000 for the third, doubled on a Mountain Segment', () => {
    // Chicago-Cincinnati: length 3, $4,000.
    expect(trackPrice('Chicago-Cincinnati', { othersTracks: 0 })).toEqual({ cost: 4000, parallel: false, hub: false });
    expect(trackPrice('Chicago-Cincinnati', { othersTracks: 1 }).cost).toBe(5000);
    expect(trackPrice('Chicago-Cincinnati', { othersTracks: 2 })).toEqual({ cost: 6000, parallel: true, hub: false });
    // Boise-Butte: length 2, mountainous, $6,000 printed; parallel adds $2,000, then $4,000.
    expect(trackPrice('Boise-Butte', { othersTracks: 0 }).cost).toBe(6000);
    expect(trackPrice('Boise-Butte', { othersTracks: 1 }).cost).toBe(8000);
    expect(trackPrice('Boise-Butte', { othersTracks: 2 }).cost).toBe(10000);
  });

  it('takes $1,000 off last when either city is the Hub or next to it', () => {
    expect(nearHub('Chicago-Cincinnati', 'Chicago')).toBe(true);
    expect(nearHub('Atlanta-Cincinnati', 'Chicago')).toBe(true);
    expect(nearHub('Atlanta-Savannah', 'Chicago')).toBe(false);
    expect(nearHub('Atlanta-Savannah', null)).toBe(false);
    expect(trackPrice('Atlanta-Cincinnati', { othersTracks: 1, hubCity: 'Chicago' })).toEqual({
      cost: 4000,
      parallel: true,
      hub: true,
    });
  });
});

describe('cheapestTrackCost', () => {
  it('adds up printed prices along the cheapest way, from whichever city is cheaper', () => {
    // Raleigh-Atlanta $5,000 + Atlanta-Tallahassee $3,000; Norfolk-Washington $2,000.
    expect(cheapestTrackCost(['Norfolk', 'Raleigh'], 'Tallahassee')).toBe(8000);
    expect(cheapestTrackCost(['Norfolk', 'Raleigh'], 'Washington')).toBe(2000);
  });

  it('is 0 to a city it starts from, and undefined to one it cannot reach', () => {
    expect(cheapestTrackCost(['Norfolk', 'Raleigh'], 'Raleigh')).toBe(0);
    expect(cheapestTrackCost(['Norfolk'], 'Nowhere')).toBeUndefined();
  });
});
