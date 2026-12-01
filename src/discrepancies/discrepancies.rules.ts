/** Plain rules behind the discrepancy checks, kept apart from the database so they can be tested. */

export type Severity = 'high' | 'medium' | 'low';

/** How many days an order may wait at each step before it counts as late. */
export const LIMITS = { toPackDays: 2, toPackHighDays: 4, packedDays: 3, returnInspectDays: 3, sellerCheckDays: 7, payoutDueDays: 21, noCourierDays: 30 } as const;

/** Whole days between two moments, rounded down. */
export const daysBetween = (from: Date, to: Date) => Math.floor((to.getTime() - from.getTime()) / 86400_000);

/** Orders waiting to be packed: late after 2 days, urgent after 4. */
export function toPackSeverity(waitingDays: number): Severity | null {
  if (waitingDays >= LIMITS.toPackHighDays) return 'high';
  if (waitingDays >= LIMITS.toPackDays) return 'medium';
  return null;
}

/** Wording for how long something has waited: "today", "1 day", "5 days". */
export const waited = (days: number) => (days <= 0 ? 'today' : days === 1 ? '1 day' : `${days} days`);
