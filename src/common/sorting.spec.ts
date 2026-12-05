import { orderFor, readSort, sortRows } from './sorting';

describe('sorting', () => {
  const allowed = { total: (d: 'asc' | 'desc') => ({ totalMinor: d }), seller: (d: 'asc' | 'desc') => ({ seller: { name: d } }) };
  const fallback = [{ createdAt: 'desc' }, { id: 'asc' }];

  it('reads a good value and rejects bad ones', () => {
    expect(readSort('total:desc')).toEqual({ field: 'total', dir: 'desc' });
    expect(readSort('total:up')).toBeNull();
    expect(readSort('total')).toBeNull();
    expect(readSort('to tal:asc')).toBeNull();
    expect(readSort(undefined)).toBeNull();
  });
  it('puts the chosen column first and keeps the fallback after it', () => {
    expect(orderFor('total:asc', allowed, fallback as any)).toEqual([{ totalMinor: 'asc' }, ...fallback]);
  });
  it('ignores columns that were not offered', () => {
    expect(orderFor('passwordHash:asc', allowed, fallback as any)).toEqual(fallback);
    expect(orderFor('constructor:asc', allowed, fallback as any)).toEqual(fallback);
    expect(orderFor(undefined, allowed, fallback as any)).toEqual(fallback);
  });
  it('sorts rows in memory, numbers as numbers and nulls last', () => {
    const rows = [{ n: 10, s: 'b' }, { n: 9, s: 'A' }, { n: null as number | null, s: 'c' }];
    const get = { n: (r: any) => r.n, s: (r: any) => r.s };
    expect(sortRows(rows, 'n:asc', get).map((r) => r.n)).toEqual([9, 10, null]);
    expect(sortRows(rows, 'n:desc', get).map((r) => r.n)).toEqual([10, 9, null]);
    expect(sortRows(rows, 's:asc', get).map((r) => r.s)).toEqual(['A', 'b', 'c']);
    expect(sortRows(rows, 'zzz:asc', get)).toBe(rows);
  });
});
