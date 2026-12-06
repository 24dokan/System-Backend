/**
 * When a seller is due their money. A shipped order becomes payable HOLD_DAYS after it shipped (21 days by default,
 * which covers returns). Everything is in whole days from "now", so these functions never touch the database.
 */
export const HOLD_DAYS = 21; // days between shipping and the payout falling due
export const SOON_DAYS = 7; // "coming soon" starts this many days before the due date
export const GRACE_DAYS = 3; // still just "due" for this many days after the due date, then it is "late"
const DAY = 86_400_000;

export const PAYOUT_STAGES = ['HOLDING', 'COMING_SOON', 'DUE', 'LATE', 'IN_PAYOUT', 'PAID'] as const;
export type PayoutStage = (typeof PAYOUT_STAGES)[number];

/** What the admin sees for each stage: a label and a colour for the badge. */
export const STAGE_INFO: Record<PayoutStage, { label: string; tone: 'gray' | 'blue' | 'amber' | 'red' | 'purple' | 'green'; hint: string }> = {
  HOLDING: { label: 'In the 21-day hold', tone: 'gray', hint: 'Shipped recently. The money is held in case of a return.' },
  COMING_SOON: { label: 'Ready next week', tone: 'blue', hint: 'Comes out of the hold within the next 7 days. Have the cash ready.' },
  DUE: { label: 'Ready to pay', tone: 'amber', hint: 'Out of the hold. Pay the vendor now.' },
  LATE: { label: 'Overdue', tone: 'red', hint: 'Should already have been paid. Pay these first.' },
  IN_PAYOUT: { label: 'Awaiting transfer', tone: 'purple', hint: 'A payout exists; the bank transfer has not been confirmed.' },
  PAID: { label: 'Paid out', tone: 'green', hint: 'Paid to the vendor and confirmed.' },
};

export const isStage = (s: unknown): s is PayoutStage => typeof s === 'string' && (PAYOUT_STAGES as readonly string[]).includes(s);

export const dueAt = (shippedAt: Date, holdDays = HOLD_DAYS) => new Date(shippedAt.getTime() + holdDays * DAY);

/** The stage of one shipped order. `settlement` is the status of the payout it is in, if any. */
export function stageOf(
  o: { shippedAt: Date | null; settlementStatus?: 'PENDING' | 'PAID' | 'CANCELLED' | null },
  now: Date = new Date(),
): PayoutStage {
  if (o.settlementStatus === 'PAID') return 'PAID';
  if (o.settlementStatus === 'PENDING') return 'IN_PAYOUT';
  if (!o.shippedAt) return 'HOLDING';
  const due = dueAt(o.shippedAt).getTime();
  const t = now.getTime();
  if (t < due - SOON_DAYS * DAY) return 'HOLDING';
  if (t < due) return 'COMING_SOON';
  if (t <= due + GRACE_DAYS * DAY) return 'DUE';
  return 'LATE';
}

/**
 * The same stages as a condition on `shippedAt` for orders that are not in a payout yet,
 * so the database can count them. Matches `stageOf` exactly.
 */
export function shippedRange(stage: 'HOLDING' | 'COMING_SOON' | 'DUE' | 'LATE', now: Date = new Date()): { gt?: Date; gte?: Date; lt?: Date; lte?: Date } {
  const ago = (days: number) => new Date(now.getTime() - days * DAY);
  switch (stage) {
    case 'HOLDING': return { gt: ago(HOLD_DAYS - SOON_DAYS) };
    case 'COMING_SOON': return { gt: ago(HOLD_DAYS), lte: ago(HOLD_DAYS - SOON_DAYS) };
    case 'DUE': return { gte: ago(HOLD_DAYS + GRACE_DAYS), lte: ago(HOLD_DAYS) };
    case 'LATE': return { lt: ago(HOLD_DAYS + GRACE_DAYS) };
  }
}

/** Orders shipped at or before this moment are payable now (due or late). */
export const payableBefore = (now: Date = new Date()) => new Date(now.getTime() - HOLD_DAYS * DAY);
