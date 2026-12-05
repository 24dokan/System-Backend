import { GRACE_DAYS, HOLD_DAYS, SOON_DAYS, dueAt, payableBefore, shippedRange, stageOf } from './payout.rules';

const DAY = 86_400_000;
const now = new Date('2026-12-05T04:00:00Z');
const shippedDaysAgo = (n: number) => new Date(now.getTime() - n * DAY);

describe('payout stages', () => {
  it('holds a new order for 21 days', () => {
    expect(HOLD_DAYS).toBe(21);
    expect(dueAt(new Date('2026-01-01T00:00:00Z')).toISOString()).toBe('2026-01-22T00:00:00.000Z');
  });
  it('walks an order through holding, coming soon, due and late', () => {
    expect(stageOf({ shippedAt: shippedDaysAgo(1) }, now)).toBe('HOLDING');
    expect(stageOf({ shippedAt: shippedDaysAgo(HOLD_DAYS - SOON_DAYS - 1) }, now)).toBe('HOLDING');
    expect(stageOf({ shippedAt: shippedDaysAgo(HOLD_DAYS - SOON_DAYS) }, now)).toBe('COMING_SOON');
    expect(stageOf({ shippedAt: shippedDaysAgo(HOLD_DAYS - 1) }, now)).toBe('COMING_SOON');
    expect(stageOf({ shippedAt: shippedDaysAgo(HOLD_DAYS) }, now)).toBe('DUE');
    expect(stageOf({ shippedAt: shippedDaysAgo(HOLD_DAYS + GRACE_DAYS) }, now)).toBe('DUE');
    expect(stageOf({ shippedAt: shippedDaysAgo(HOLD_DAYS + GRACE_DAYS + 1) }, now)).toBe('LATE');
  });
  it('shows a payout that exists over the date', () => {
    expect(stageOf({ shippedAt: shippedDaysAgo(60), settlementStatus: 'PENDING' }, now)).toBe('IN_PAYOUT');
    expect(stageOf({ shippedAt: shippedDaysAgo(60), settlementStatus: 'PAID' }, now)).toBe('PAID');
    // A cancelled payout released its orders, so they are judged by date again.
    expect(stageOf({ shippedAt: shippedDaysAgo(60), settlementStatus: 'CANCELLED' }, now)).toBe('LATE');
  });
  it('treats an order with no ship date as holding', () => {
    expect(stageOf({ shippedAt: null }, now)).toBe('HOLDING');
  });
  it('gives every date to exactly one database range, matching stageOf', () => {
    for (const days of [0, 1, 13, 14, 15, 20, 21, 22, 24, 25, 26, 40, 200]) {
      const shippedAt = shippedDaysAgo(days);
      const inRange = (['HOLDING', 'COMING_SOON', 'DUE', 'LATE'] as const).filter((s) => {
        const r = shippedRange(s, now);
        return (!r.gt || shippedAt > r.gt) && (!r.gte || shippedAt >= r.gte) && (!r.lt || shippedAt < r.lt) && (!r.lte || shippedAt <= r.lte);
      });
      expect(inRange).toEqual([stageOf({ shippedAt }, now)]);
    }
  });
  it('payable means shipped 21 or more days ago', () => {
    expect(payableBefore(now).getTime()).toBe(now.getTime() - 21 * DAY);
  });
});
