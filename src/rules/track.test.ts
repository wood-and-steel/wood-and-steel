import { nearHub, trackPrice } from './track';

describe('trackPrice', () => {
  it('charges the printed price, +$1,000 parallel, doubled on a Mountain Segment', () => {
    // Chicago-Cincinnati: length 3, $4,000.
    expect(trackPrice('Chicago-Cincinnati', { parallel: false })).toEqual({ cost: 4000, parallel: false, hub: false });
    expect(trackPrice('Chicago-Cincinnati', { parallel: true }).cost).toBe(5000);
    // Boise-Butte: length 2, mountainous, $6,000 printed; parallel adds $2,000.
    expect(trackPrice('Boise-Butte', { parallel: false }).cost).toBe(6000);
    expect(trackPrice('Boise-Butte', { parallel: true }).cost).toBe(8000);
  });

  it('takes $1,000 off last when either city is the Hub or next to it', () => {
    expect(nearHub('Chicago-Cincinnati', 'Chicago')).toBe(true);
    expect(nearHub('Atlanta-Cincinnati', 'Chicago')).toBe(true);
    expect(nearHub('Atlanta-Savannah', 'Chicago')).toBe(false);
    expect(nearHub('Atlanta-Savannah', null)).toBe(false);
    expect(trackPrice('Atlanta-Cincinnati', { parallel: true, hubCity: 'Chicago' })).toEqual({
      cost: 4000,
      parallel: true,
      hub: true,
    });
  });
});
