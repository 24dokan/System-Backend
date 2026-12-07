/** Pure rules for banners, ad bookings, filters and newsletters. Nothing here touches the database. */

export interface Window { startsAt?: Date | null; endsAt?: Date | null }

/** A banner is live when it is switched on and now is inside its dates (a missing date means no limit on that side). */
export function bannerIsLive(b: Window & { isActive: boolean }, now: Date): boolean {
  if (!b.isActive) return false;
  if (b.startsAt && now < b.startsAt) return false;
  if (b.endsAt && now > b.endsAt) return false;
  return true;
}

/**
 * Where a banner goes when it is clicked. A chosen store or campaign wins; `linkUrl` is only there
 * for banners made before the picker existed, and for links typed in the website builder.
 */
export function bannerHref(b: {
  linkSeller?: { slug: string } | null;
  linkCampaignId?: string | null;
  linkUrl?: string | null;
}): string | null {
  if (b.linkSeller?.slug) return `/stores/${b.linkSeller.slug}`;
  if (b.linkCampaignId) return `/campaigns/${b.linkCampaignId}`;
  return b.linkUrl ?? null;
}

/** Two time ranges overlap when each starts before the other ends. A range ending exactly when another starts does not overlap. */
export function overlaps(a: { startsAt: Date; endsAt: Date }, b: { startsAt: Date; endsAt: Date }): boolean {
  return a.startsAt < b.endsAt && b.startsAt < a.endsAt;
}

const BOOKING_FLOW: Record<string, string[]> = { BOOKED: ['LIVE', 'CANCELLED'], LIVE: ['DONE', 'CANCELLED'], DONE: [], CANCELLED: [] };
export const canMoveBooking = (from: string, to: string) => (BOOKING_FLOW[from] ?? []).includes(to);

/** Share of the budget that has been spent, 0 to 100 and above when overspent. Whole percent. */
export function budgetUsedPercent(budgetMinor: number, spentMinor: number): number | null {
  if (budgetMinor <= 0) return null;
  return Math.round((spentMinor * 100) / budgetMinor);
}

export interface Band { fromMinor: number; toMinor: number }
/** Price bands for a filter: equal steps between the cheapest and dearest item, with round numbers (nearest RM10). */
export function priceBands(minMinor: number, maxMinor: number, count = 4): Band[] {
  if (!(maxMinor > minMinor) || count < 1) return [];
  const step = Math.max(1000, Math.ceil((maxMinor - minMinor) / count / 1000) * 1000);
  const start = Math.floor(minMinor / 1000) * 1000;
  const bands: Band[] = [];
  for (let from = start; from < maxMinor && bands.length < count + 1; from += step) bands.push({ fromMinor: from, toMinor: from + step });
  return bands;
}

/** Who gets a newsletter: subscribers who are still subscribed, narrowed to a group's emails when a group is chosen. */
export function audience(subscribers: { email: string; status: string }[], groupEmails?: Set<string> | null): string[] {
  const seen = new Set<string>();
  for (const s of subscribers) {
    const e = s.email.trim().toLowerCase();
    if (s.status !== 'SUBSCRIBED') continue;
    if (groupEmails && !groupEmails.has(e)) continue;
    seen.add(e);
  }
  return [...seen];
}
