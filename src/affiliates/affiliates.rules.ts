import { commissionOf } from '../accounting/commission.rules';

/** Affiliate commission on one order: a percent of the items value (shipping and discounts are not counted). */
export const referralAmount = (itemsMinor: number, percent: number) => commissionOf(itemsMinor, 1, percent);

const FLOW: Record<string, string[]> = { PENDING: ['APPROVED', 'REJECTED'], APPROVED: ['PAID', 'REJECTED'], PAID: [], REJECTED: [] };
export const canMoveReferral = (from: string, to: string) => (FLOW[from] ?? []).includes(to);

/** A short code for referral links: letters and digits from the name plus 4 random digits, e.g. AMIRA4821. */
export function makeCode(name: string, rand: () => number = Math.random): string {
  const base = name.normalize('NFKD').replace(/[^A-Za-z0-9]/g, '').toUpperCase().slice(0, 8) || 'AFF';
  return `${base}${String(Math.floor(rand() * 10000)).padStart(4, '0')}`;
}

export function totalsByStatus(rows: { status: string; amountMinor: number }[]) {
  const t = { pendingMinor: 0, approvedMinor: 0, paidMinor: 0 };
  for (const r of rows) {
    if (r.status === 'PENDING') t.pendingMinor += r.amountMinor;
    else if (r.status === 'APPROVED') t.approvedMinor += r.amountMinor;
    else if (r.status === 'PAID') t.paidMinor += r.amountMinor;
  }
  return t;
}
