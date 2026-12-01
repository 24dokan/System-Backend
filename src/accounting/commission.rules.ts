/**
 * Commission and payout arithmetic. All money is whole sen. Nothing here touches the database.
 */

/** Commission on one order line. The percent has at most two decimals (8.25 means 8.25%). Rounds half up to the nearest sen. */
export function commissionOf(unitPriceMinor: number, qty: number, percent: number): number {
  const basisPoints = Math.round(percent * 100); // 8.25% -> 825
  const n = unitPriceMinor * qty * basisPoints;
  return Math.floor((n + 5000) / 10000);
}

export interface SettledOrder { itemsMinor: number; commissionMinor: number }

/** What a payout is made of: value of the items, commission kept, and what the seller receives. */
export function settlementTotals(orders: SettledOrder[]) {
  const grossMinor = orders.reduce((n, o) => n + o.itemsMinor, 0);
  const commissionMinor = orders.reduce((n, o) => n + o.commissionMinor, 0);
  return { orderCount: orders.length, grossMinor, commissionMinor, netMinor: grossMinor - commissionMinor };
}

/** Start of the cut-off day as a moment in Malaysian time: orders shipped before the end of this day are included. */
export function endOfMalaysianDay(day: string): Date {
  return new Date(`${day}T23:59:59.999+08:00`);
}
