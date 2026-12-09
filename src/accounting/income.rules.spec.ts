import { buildIncome, monthOf, monthsBetween } from './income.rules';

describe('monthOf', () => {
  it('uses Malaysian time', () => {
    expect(monthOf(new Date('2026-11-30T17:00:00Z'))).toBe('2026-12'); // 01:00 on 1 December in Malaysia
    expect(monthOf(new Date('2026-11-30T15:59:59Z'))).toBe('2026-11');
  });
});

describe('monthsBetween', () => {
  it('lists every month, across a year end', () => expect(monthsBetween('2026-11-15', '2027-02-01')).toEqual(['2026-11', '2026-12', '2027-01', '2027-02']));
  it('is one month for a range inside it', () => expect(monthsBetween('2026-12-02', '2026-12-20')).toEqual(['2026-12']));
});

describe('buildIncome', () => {
  const rates = { MYR: 1, TRY: 0.1 };
  const pay = (id: string, at: string, amountMinor: number, currency: string) => ({ id, confirmedAt: new Date(at), amountMinor, currency });

  it('adds package fees and commission by month, in ringgit', () => {
    const r = buildIncome('2026-11-01', '2026-12-31',
      [pay('a', '2026-11-10T00:00:00Z', 50000, 'MYR'), pay('b', '2026-12-03T00:00:00Z', 100000, 'TRY')],
      [{ month: '2026-11', minor: 1200 }, { month: '2026-12', minor: 300 }], rates);
    expect(r.months).toEqual([
      { month: '2026-11', packageMinor: 50000, commissionMinor: 1200, totalMinor: 51200 },
      { month: '2026-12', packageMinor: 10000, commissionMinor: 300, totalMinor: 10300 },
    ]);
    expect(r.totals).toEqual({ packageMinor: 60000, commissionMinor: 1500, totalMinor: 61500 });
    expect(r.converted.get('b')).toBe(10000);
  });

  it('shows empty months as zero', () => {
    const r = buildIncome('2026-10-01', '2026-12-31', [], [], rates);
    expect(r.months.map((m) => m.totalMinor)).toEqual([0, 0, 0]);
  });

  it('does not guess a payment in a currency with no rate', () => {
    const r = buildIncome('2026-12-01', '2026-12-31', [pay('x', '2026-12-05T00:00:00Z', 9000, 'USD')], [], rates);
    expect(r.unconverted).toBe(1);
    expect(r.totals.packageMinor).toBe(0);
  });
});
