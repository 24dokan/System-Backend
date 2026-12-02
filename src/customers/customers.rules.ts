/** Pure rules for customers and shopping carts. Nothing here touches the database. */

export const ABANDONED_AFTER_HOURS = 24;

/** A basket is abandoned when it still has items, was not bought, and nobody touched it for `hours`. */
export function isAbandoned(cart: { status: string; updatedAt: Date; itemCount: number }, now: Date, hours = ABANDONED_AFTER_HOURS): boolean {
  if (cart.status !== 'ACTIVE' || cart.itemCount <= 0) return false;
  return now.getTime() - cart.updatedAt.getTime() >= hours * 3600_000;
}

/** Whole hours a basket has sat untouched. */
export function idleHours(updatedAt: Date, now: Date): number {
  return Math.max(0, Math.floor((now.getTime() - updatedAt.getTime()) / 3600_000));
}

export function cartValue(items: { qty: number; unitPriceMinor: number }[]): number {
  return items.reduce((n, i) => n + i.qty * i.unitPriceMinor, 0);
}

/** A reminder can go out when we know an email, and not more than 3 times, and not twice within 24 hours. */
export function canRemind(cart: { email?: string | null; customerEmail?: string | null; remindersSent: number; lastReminderAt?: Date | null }, now: Date): { ok: boolean; reason?: string } {
  if (!cart.email && !cart.customerEmail) return { ok: false, reason: 'This basket has no email address to remind' };
  if (cart.remindersSent >= 3) return { ok: false, reason: 'Already reminded 3 times' };
  if (cart.lastReminderAt && now.getTime() - cart.lastReminderAt.getTime() < 24 * 3600_000) return { ok: false, reason: 'A reminder was recorded in the last 24 hours' };
  return { ok: true };
}

export const normaliseEmail = (e: string) => e.trim().toLowerCase();
