import { audience, bannerIsLive, budgetUsedPercent, canMoveBooking, overlaps, priceBands } from './marketing.rules';

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe('banners', () => {
  const now = d('2026-12-10');
  it('is live only inside its dates and when on', () => {
    expect(bannerIsLive({ isActive: true }, now)).toBe(true);
    expect(bannerIsLive({ isActive: false }, now)).toBe(false);
    expect(bannerIsLive({ isActive: true, startsAt: d('2026-12-11') }, now)).toBe(false);
    expect(bannerIsLive({ isActive: true, endsAt: d('2026-12-09') }, now)).toBe(false);
    expect(bannerIsLive({ isActive: true, startsAt: d('2026-12-01'), endsAt: d('2026-12-31') }, now)).toBe(true);
  });
});

describe('ad bookings', () => {
  it('detects overlap but allows back to back', () => {
    expect(overlaps({ startsAt: d('2026-12-01'), endsAt: d('2026-12-08') }, { startsAt: d('2026-12-07'), endsAt: d('2026-12-14') })).toBe(true);
    expect(overlaps({ startsAt: d('2026-12-01'), endsAt: d('2026-12-08') }, { startsAt: d('2026-12-08'), endsAt: d('2026-12-14') })).toBe(false);
    expect(overlaps({ startsAt: d('2026-12-01'), endsAt: d('2026-12-31') }, { startsAt: d('2026-12-10'), endsAt: d('2026-12-12') })).toBe(true);
  });
  it('moves forward only', () => {
    expect(canMoveBooking('BOOKED', 'LIVE')).toBe(true);
    expect(canMoveBooking('LIVE', 'DONE')).toBe(true);
    expect(canMoveBooking('DONE', 'LIVE')).toBe(false);
    expect(canMoveBooking('CANCELLED', 'BOOKED')).toBe(false);
  });
});

describe('campaign budget', () => {
  it('shows percent used, none without a budget', () => {
    expect(budgetUsedPercent(100000, 25000)).toBe(25);
    expect(budgetUsedPercent(100000, 130000)).toBe(130);
    expect(budgetUsedPercent(0, 500)).toBe(null);
  });
});

describe('price bands', () => {
  it('splits the range in round steps', () => {
    const b = priceBands(1990, 24900, 4);
    expect(b[0].fromMinor).toBe(1000);
    expect(b.every((x, i) => i === 0 || x.fromMinor === b[i - 1].toMinor)).toBe(true);
    expect(b[b.length - 1].toMinor >= 24900).toBe(true);
    expect(priceBands(5000, 5000)).toEqual([]);
  });
});

describe('newsletter audience', () => {
  const subs = [{ email: 'A@x.my', status: 'SUBSCRIBED' }, { email: 'b@x.my', status: 'UNSUBSCRIBED' }, { email: 'a@x.my', status: 'SUBSCRIBED' }, { email: 'c@x.my', status: 'SUBSCRIBED' }];
  it('skips unsubscribed and duplicates', () => { expect(audience(subs)).toEqual(['a@x.my', 'c@x.my']); });
  it('narrows to a group', () => { expect(audience(subs, new Set(['c@x.my']))).toEqual(['c@x.my']); });
});
