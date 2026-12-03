// Rules for the website builder. Pure functions, no database, so they are easy to test.
import { safeInternalPath } from '../common/safe-url';

export const BLOCK_TYPES = ['BANNERS', 'PRODUCTS', 'CATEGORIES', 'STORES', 'TEXT', 'WIDGET'] as const;
export type BlockKind = (typeof BLOCK_TYPES)[number];
export const PLACEMENTS = ['HOME_TOP', 'HOME_MIDDLE', 'CATEGORY', 'SIDEBAR'] as const;
export const PRODUCT_SOURCES = ['NEW', 'SALE', 'BEST', 'CATEGORY', 'SELLER', 'HAND'] as const;

export const MAX_BLOCKS_PER_PAGE = 40;
/** Addresses the shop already uses. A custom page can never take one of these. */
export const RESERVED_SLUGS = ['home', 'shop', 'cart', 'checkout', 'account', 'p', 'stores', 'campaigns', 'pages', 'admin', 'seller', 'login', 'register', 'api', '_next'];

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isUuid = (v: unknown): v is string => typeof v === 'string' && UUID.test(v);

const fail = (m: string): never => { throw new Error(m); };
const obj = (raw: unknown): Record<string, unknown> => (raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {});
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T => (typeof v === 'string' && (list as readonly string[]).includes(v) ? (v as T) : fallback);
const ids = (v: unknown, max: number, what: string): string[] => {
  if (v === undefined || v === null) return [];
  if (!Array.isArray(v)) return fail(`${what} must be a list`);
  if (v.length > max) return fail(`Choose at most ${max} ${what}`);
  if (!v.every(isUuid)) return fail(`${what} contains something that is not valid`);
  return [...new Set(v as string[])];
};
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Checks and tidies the settings of a block. Unknown keys are dropped. Throws an Error with a plain message. */
export function cleanConfig(type: BlockKind, raw: unknown): Record<string, unknown> {
  const c = obj(raw);
  switch (type) {
    case 'BANNERS': {
      const mode = oneOf(c.mode, ['PLACEMENT', 'PICK'] as const, 'PLACEMENT');
      const out: Record<string, unknown> = { mode, layout: oneOf(c.layout, ['SLIDER', 'TILES'] as const, 'TILES') };
      if (mode === 'PLACEMENT') out.placement = oneOf(c.placement, PLACEMENTS, 'HOME_TOP');
      else {
        out.bannerIds = ids(c.bannerIds, 12, 'banners');
        if (!(out.bannerIds as string[]).length) fail('Choose at least one banner');
      }
      return out;
    }
    case 'PRODUCTS': {
      const source = oneOf(c.source, PRODUCT_SOURCES, 'NEW');
      const limit = Math.max(1, Math.min(24, Math.floor(Number(c.limit ?? 10)) || 10));
      const out: Record<string, unknown> = { source, limit, layout: oneOf(c.layout, ['GRID', 'ROW'] as const, 'GRID') };
      if (source === 'CATEGORY') { if (!isUuid(c.categoryId)) fail('Choose a category'); out.categoryId = c.categoryId; }
      if (source === 'SELLER') { if (!isUuid(c.sellerId)) fail('Choose a store'); out.sellerId = c.sellerId; }
      if (source === 'HAND') {
        out.productIds = ids(c.productIds, 24, 'products');
        if (!(out.productIds as string[]).length) fail('Choose at least one product');
      }
      // Only a page on this site or a full http(s) address; "javascript:" and friends never get through.
      const seeAll = safeInternalPath(c.seeAllUrl, 200);
      if (seeAll) out.seeAllUrl = seeAll;
      return out;
    }
    case 'CATEGORIES':
      return { ids: ids(c.ids, 24, 'categories'), style: oneOf(c.style, ['TILES', 'CHIPS'] as const, 'CHIPS') };
    case 'STORES': {
      const sellerIds = ids(c.sellerIds, 12, 'stores');
      if (!sellerIds.length) fail('Choose at least one store');
      return { sellerIds };
    }
    case 'TEXT': {
      const heading = text(c.heading, 120), body = text(c.body, 4000);
      if (!heading && !body) fail('Write a heading or some text');
      return { heading, body, align: oneOf(c.align, ['LEFT', 'CENTER'] as const, 'LEFT') };
    }
    case 'WIDGET':
      if (!isUuid(c.widgetId)) fail('Choose a widget');
      return { widgetId: c.widgetId };
  }
}

/** A page address: lower case letters, numbers and dashes. Throws when it is empty or already used by the shop. */
export function cleanSlug(raw: string): string {
  const s = raw.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
  if (!s) throw new Error('Give the page an address using letters or numbers');
  if (RESERVED_SLUGS.includes(s)) throw new Error(`"${s}" is already used by the shop. Choose another address`);
  return s;
}

/** The new order of a page's blocks. Must contain every current block exactly once. */
export function checkOrder(current: string[], wanted: string[]): string[] {
  if (wanted.length !== current.length || new Set(wanted).size !== wanted.length || !wanted.every((id) => current.includes(id))) {
    throw new Error('The block order is out of date. Reload the page and try again');
  }
  return wanted;
}

/** Moves one item up (-1) or down (1). Returns a new list. */
export function moveItem<T>(list: T[], index: number, by: -1 | 1): T[] {
  const to = index + by;
  if (index < 0 || index >= list.length || to < 0 || to >= list.length) return list;
  const out = [...list];
  [out[index], out[to]] = [out[to], out[index]];
  return out;
}

/** What a new shop starts with: banners, categories, then two product rows. */
export const DEFAULT_HOME: { type: BlockKind; title: string; config: Record<string, unknown> }[] = [
  { type: 'BANNERS', title: 'Top banners', config: { mode: 'PLACEMENT', placement: 'HOME_TOP', layout: 'TILES' } },
  { type: 'CATEGORIES', title: 'Shop by category', config: { ids: [], style: 'CHIPS' } },
  { type: 'PRODUCTS', title: 'On sale now', config: { source: 'SALE', limit: 10, layout: 'GRID', seeAllUrl: '/shop?onSale=1' } },
  { type: 'BANNERS', title: 'Middle banners', config: { mode: 'PLACEMENT', placement: 'HOME_MIDDLE', layout: 'TILES' } },
  { type: 'PRODUCTS', title: 'New arrivals', config: { source: 'NEW', limit: 10, layout: 'GRID', seeAllUrl: '/shop?sort=newest' } },
];

/** Widget code is saved as written, but limited in size. */
export function cleanWidgetCode(v: { html?: string; css?: string; js?: string }) {
  const cap = (s: string | undefined, n: number, what: string) => { const t = s ?? ''; if (t.length > n) throw new Error(`The ${what} is too long (limit ${n} characters)`); return t; };
  return { html: cap(v.html, 60_000, 'HTML'), css: cap(v.css, 40_000, 'CSS'), js: cap(v.js, 60_000, 'JavaScript') };
}
