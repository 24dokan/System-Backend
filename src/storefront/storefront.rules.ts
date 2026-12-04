import { salePrice } from '../promotions/promo.rules';

/** Pure rules for the customer storefront. Nothing here touches the database. */

export const FREE_SHIPPING_FROM_MINOR = 8000; // RM80 of items from one seller
export const FLAT_SHIPPING_MINOR = 800; // RM8 otherwise, per seller parcel
export const MAX_LINE_QTY = 20;

/** Each seller ships its own parcel, so shipping is worked out per seller. */
export const shippingFor = (itemsMinor: number) => (itemsMinor <= 0 || itemsMinor >= FREE_SHIPPING_FROM_MINOR ? 0 : FLAT_SHIPPING_MINOR);

export interface LivePromo { type: 'PERCENT' | 'FIXED'; value: number; skuId: string | null }

/** The lowest price the customer can get today: the best live promotion that covers this variation, never above the normal price. */
export function priceNow(priceMinor: number, skuId: string, promos: LivePromo[]): { priceMinor: number; compareAtMinor: number | null } {
  let best = priceMinor;
  for (const p of promos) {
    if (p.skuId && p.skuId !== skuId) continue;
    best = Math.min(best, salePrice(priceMinor, p));
  }
  return { priceMinor: best, compareAtMinor: best < priceMinor ? priceMinor : null };
}

/** Sellable stock = on hand minus reserved, never below zero, summed over shelf locations. */
export const sellable = (rows: { onHand: number; reserved: number }[]) => rows.reduce((n, r) => n + Math.max(0, r.onHand - r.reserved), 0);

/** The first warehouse that can supply every line in full. Returns its id, or null when none can. */
export function pickWarehouse(warehouses: { id: string; stock: Record<string, number> }[], lines: { skuId: string; qty: number }[]): string | null {
  for (const w of warehouses) if (lines.every((l) => (w.stock[l.skuId] ?? 0) >= l.qty)) return w.id;
  return null;
}

/** How a shopper sees stock. Exact numbers are only shown when it is running low. */
export function stockLabel(available: number): { state: 'in' | 'low' | 'out'; text: string } {
  if (available <= 0) return { state: 'out', text: 'Out of stock' };
  if (available <= 5) return { state: 'low', text: `Only ${available} left` };
  return { state: 'in', text: 'In stock' };
}

export interface AddressParts { recipient: string; phone: string; line1: string; line2?: string | null; city: string; state: string; postcode: string }
export const addressText = (a: AddressParts) => [a.line1, a.line2, `${a.postcode} ${a.city}`, a.state].filter((x) => x && String(x).trim()).join('\n');

/** Malaysian postcodes are 5 digits. */
export const validPostcode = (p: string) => /^\d{5}$/.test(p.trim());

/** Merges a guest basket into the saved one: same variation adds up, capped per line. */
export function mergeLines(saved: { skuId: string; qty: number }[], extra: { skuId: string; qty: number }[]): { skuId: string; qty: number }[] {
  const m = new Map(saved.map((l) => [l.skuId, l.qty]));
  for (const l of extra) m.set(l.skuId, Math.min(MAX_LINE_QTY, (m.get(l.skuId) ?? 0) + l.qty));
  return [...m].map(([skuId, qty]) => ({ skuId, qty }));
}

/** "M / Red": the option values of a variation in option order. */
export const variationLabel = (values: { optionValue: { value: string; option: { position: number } } }[]) =>
  [...values].sort((a, b) => a.optionValue.option.position - b.optionValue.option.position).map((v) => v.optionValue.value).join(' / ');

// ---------- seller packages, for the "Become a seller" page ----------

export interface PackageRow {
  id: string;
  name: string;
  tagline: string | null;
  priceMinor: number | null;
  currency: string;
  billingPeriod: 'YEARLY' | 'MONTHLY';
  isContactUs: boolean;
  isPopular: boolean;
  maxProducts: number | null;
  maxSkus: number | null;
  maxMicroStores: number;
  transactionFeePercent: unknown; // Prisma Decimal
  pickupFeeMinor: number;
  features: { included: boolean; note: string | null; feature: { label: string; groupName: string | null } }[];
}

export interface PackageCard {
  id: string;
  name: string;
  tagline: string | null;
  priceMinor: number | null;
  currency: string;
  billingPeriod: 'YEARLY' | 'MONTHLY';
  /** "per year" / "per month", or null when the price is on request. */
  per: string | null;
  isContactUs: boolean;
  isPopular: boolean;
  /** Plain sentences a seller can read without knowing the database. */
  limits: string[];
  transactionFeePercent: number;
  pickupFeeMinor: number;
  features: { label: string; groupName: string | null; included: boolean; note: string | null }[];
}

/** "Unlimited" reads better than an empty space when a package has no cap. */
const cap = (n: number | null, one: string, many: string) =>
  n === null ? `Unlimited ${many}` : `${n.toLocaleString('en-MY')} ${n === 1 ? one : many}`;

/**
 * Turns a package row into what the public page shows. Nothing here is specific to a seller,
 * so the same card is right for a visitor who has not signed up yet.
 */
export function packageCard(p: PackageRow): PackageCard {
  return {
    id: p.id,
    name: p.name,
    tagline: p.tagline,
    priceMinor: p.isContactUs ? null : p.priceMinor,
    currency: p.currency,
    billingPeriod: p.billingPeriod,
    per: p.isContactUs ? null : p.billingPeriod === 'MONTHLY' ? 'per month' : 'per year',
    isContactUs: p.isContactUs,
    isPopular: p.isPopular,
    limits: [
      cap(p.maxProducts, 'product', 'products'),
      cap(p.maxSkus, 'variation', 'variations'),
      cap(p.maxMicroStores, 'micro store', 'micro stores'),
    ],
    transactionFeePercent: Number(p.transactionFeePercent ?? 0),
    pickupFeeMinor: p.pickupFeeMinor,
    features: p.features.map((f) => ({ label: f.feature.label, groupName: f.feature.groupName, included: f.included, note: f.note })),
  };
}
