import { commissionOf, endOfMalaysianDay, settlementTotals } from './commission.rules';

describe('commissionOf', () => {
  it('takes the percentage of price times quantity', () => expect(commissionOf(10000, 1, 10)).toBe(1000));
  it('multiplies by the quantity', () => expect(commissionOf(3990, 2, 8)).toBe(638)); // 638.4
  it('rounds half up to the nearest sen', () => {
    expect(commissionOf(1050, 1, 1)).toBe(11); // 10.5
    expect(commissionOf(1049, 1, 1)).toBe(10); // 10.49
  });
  it('handles two-decimal percentages without float drift', () => {
    expect(commissionOf(10000, 1, 8.25)).toBe(825);
    expect(commissionOf(3333, 3, 7.15)).toBe(715); // 714.9285
  });
  it('is zero for a zero rate', () => expect(commissionOf(5990, 4, 0)).toBe(0));
});

describe('settlementTotals', () => {
  it('adds up items and commission and subtracts', () => {
    expect(settlementTotals([{ itemsMinor: 10000, commissionMinor: 800 }, { itemsMinor: 5000, commissionMinor: 400 }]))
      .toEqual({ orderCount: 2, grossMinor: 15000, commissionMinor: 1200, netMinor: 13800 });
  });
  it('is all zero for no orders', () => expect(settlementTotals([])).toEqual({ orderCount: 0, grossMinor: 0, commissionMinor: 0, netMinor: 0 }));
});

describe('cut-off', () => {
  it('puts the cut-off at the end of the Malaysian day', () => expect(endOfMalaysianDay('2026-12-01').toISOString()).toBe('2026-12-01T15:59:59.999Z'));
});
