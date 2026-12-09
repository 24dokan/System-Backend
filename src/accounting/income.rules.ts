import { convertMinor } from '../currency/currency.rules';

/** The calendar month (YYYY-MM) of a moment, in Malaysian time like every other report. */
export function monthOf(d: Date): string {
  return new Date(d.getTime() + 8 * 3600_000).toISOString().slice(0, 7);
}

/** Every month from the first date to the last, so a month with no income still shows as zero. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4)), m = Number(from.slice(5, 7));
  const last = to.slice(0, 7);
  for (;;) {
    const key = `${y}-${String(m).padStart(2, '0')}`;
    if (key > last) break;
    out.push(key);
    if (++m > 12) { m = 1; y++; }
  }
  return out;
}

export interface PackagePaymentRow { id: string; confirmedAt: Date; amountMinor: number; currency: string }
export interface MonthRow { month: string; packageMinor: number; commissionMinor: number; totalMinor: number }

/**
 * What the marketplace itself earns: package fees sellers paid, and commission on shipped orders.
 * Everything is in the base currency. A package payment in a currency with no rate cannot be added in, so it is
 * counted in `unconverted` instead of being guessed at.
 */
export function buildIncome(
  from: string, to: string, payments: PackagePaymentRow[], commissionByMonth: { month: string; minor: number }[], rates: Record<string, number>,
) {
  const months = new Map<string, MonthRow>(monthsBetween(from, to).map((month) => [month, { month, packageMinor: 0, commissionMinor: 0, totalMinor: 0 }]));
  const converted = new Map<string, number>();
  let unconverted = 0;
  for (const p of payments) {
    let base: number;
    try { base = convertMinor(p.amountMinor, p.currency, 'MYR', rates); } catch { unconverted++; continue; }
    converted.set(p.id, base);
    const row = months.get(monthOf(p.confirmedAt));
    if (row) row.packageMinor += base;
  }
  for (const c of commissionByMonth) {
    const row = months.get(c.month);
    if (row) row.commissionMinor += c.minor;
  }
  const rows = [...months.values()].map((r) => ({ ...r, totalMinor: r.packageMinor + r.commissionMinor }));
  const packageMinor = rows.reduce((n, r) => n + r.packageMinor, 0);
  const commissionMinor = rows.reduce((n, r) => n + r.commissionMinor, 0);
  return { months: rows, converted, unconverted, totals: { packageMinor, commissionMinor, totalMinor: packageMinor + commissionMinor } };
}
