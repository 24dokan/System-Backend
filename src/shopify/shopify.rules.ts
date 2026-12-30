/**
 * Reading a Shopify store's products and turning them into the rows of our own import (see import.parser.ts),
 * so a Shopify import goes through exactly the same checks as a CSV file.
 */
import { MAX_IMAGES_PER_PRODUCT, MAX_ROWS, OPTION_SLOTS } from '../import-export/import.parser';

export interface ShopifyProduct {
  handle: string;
  title: string;
  description: string;
  productType: string;
  options: string[];
  variants: { sku: string; price: string; values: string[] }[];
  images: string[];
}

export const MAX_PRODUCTS_PER_RUN = 200;

/** True for addresses a server must never fetch for a visitor: this machine, the private network, link-local and the like. */
export function isPrivateAddress(ip: string): boolean {
  const v = ip.toLowerCase();
  if (v.includes(':')) {
    if (v === '::1' || v === '::') return true;
    if (v.startsWith('fc') || v.startsWith('fd') || v.startsWith('fe8') || v.startsWith('fe9') || v.startsWith('fea') || v.startsWith('feb')) return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    return mapped ? isPrivateAddress(mapped[1]) : false;
  }
  const p = v.split('.').map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
}

/** "my-shop.myshopify.com", "https://shop.example.com/collections/x" ... to "https://my-shop.myshopify.com". Null when it cannot be a public shop address. */
export function normalizeStoreUrl(input: string): string | null {
  let t = input.trim();
  if (!t || t.length > 200) return null;
  if (!/^https?:\/\//i.test(t)) t = `https://${t}`;
  let u: URL;
  try { u = new URL(t); } catch { return null; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (u.username || u.password || u.port) return null;
  const host = u.hostname.toLowerCase();
  if (!host.includes('.') || /^[\d.]+$/.test(host) || host.includes(':') || host.endsWith('.local') || host.endsWith('.internal') || host === 'localhost') return null;
  return `https://${host}`;
}

/** Picture addresses are fetched only from Shopify's own picture servers. */
export function isShopifyPictureHost(url: string): boolean {
  try {
    const u = new URL(url);
    const h = u.hostname.toLowerCase();
    return u.protocol === 'https:' && (h === 'cdn.shopify.com' || h.endsWith('.shopify.com') || h.endsWith('.shopifycdn.com') || h.endsWith('.myshopify.com'));
  } catch { return false; }
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
/** Shopify descriptions are HTML; ours are plain text with line breaks. */
export function plainText(html: string): string {
  return (html ?? '')
    .replace(/<\s*(br|\/p|\/div|\/li|\/h[1-6])\s*\/?>/gi, '\n')
    .replace(/<\s*li[^>]*>/gi, '• ')
    .replace(/<[^>]*>/g, '')
    .replace(/&(#?\w+);/g, (m, e) => ENTITIES[e] ?? m)
    .replace(/[ \t\u00a0]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, 4000);
}

/** The product code we keep a Shopify product under: its handle, so importing again finds it and updates it. */
export function codeFromHandle(handle: string, taken: Set<string> = new Set()): string {
  let base = handle.toUpperCase().replace(/[^A-Z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/g, '');
  if (base.length < 2) base = `SHOP-${base || 'ITEM'}`.slice(0, 30);
  let code = base, n = 2;
  while (taken.has(code)) code = `${base.slice(0, 30 - String(n).length - 1)}-${n++}`;
  taken.add(code);
  return code;
}

/** A Shopify variant SKU written the way the importer saves it as our variation code. */
export const skuCodeFrom = (raw: string): string => (raw ?? '').toUpperCase().replace(/[^A-Z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30);

/** A Shopify shop address in its permanent form, my-shop.myshopify.com. Nothing else is accepted, so a seller cannot point us at another server. */
export function normalizeShopDomain(input: string): string | null {
  const t = (input ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return /^[a-z0-9][a-z0-9-]{0,60}\.myshopify\.com$/.test(t) ? t : null;
}

const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** The JSON a Shopify store publishes at /products.json. */
export function productsFromShopifyJson(json: unknown): ShopifyProduct[] {
  const list = (json as any)?.products;
  if (!Array.isArray(list)) return [];
  const out: ShopifyProduct[] = [];
  for (const p of list) {
    const handle = str(p?.handle, 120), title = str(p?.title, 200);
    if (!handle || !title) continue;
    const options: string[] = Array.isArray(p.options) ? p.options.map((o: any) => str(o?.name, 60)).filter(Boolean) : [];
    const variants = (Array.isArray(p.variants) ? p.variants : []).map((v: any) => ({
      sku: str(v?.sku, 60),
      price: str(String(v?.price ?? ''), 20),
      values: [v?.option1, v?.option2, v?.option3].slice(0, options.length).map((x) => str(x, 100)),
    }));
    if (!variants.length) continue;
    const images = (Array.isArray(p.images) ? [...p.images].sort((a: any, b: any) => (a?.position ?? 0) - (b?.position ?? 0)) : []).map((i: any) => str(i?.src, 500)).filter(Boolean);
    out.push({ handle, title, description: plainText(String(p.body_html ?? '')), productType: str(p.product_type, 100), options, variants, images });
  }
  return out;
}

/** The file a seller downloads from Shopify admin: Products > Export. One row per variant, with extra rows for more pictures. */
export function productsFromShopifyCsv(rows: Record<string, string>[]): ShopifyProduct[] {
  const byHandle = new Map<string, ShopifyProduct>();
  for (const raw of rows) {
    const r: Record<string, string> = {};
    for (const [k, v] of Object.entries(raw)) r[k.trim().toLowerCase()] = (v ?? '').trim();
    const handle = r.handle;
    if (!handle) continue;
    let p = byHandle.get(handle);
    if (!p) {
      if (!r.title) continue; // extra rows of a product we have no title for
      const options: string[] = [];
      for (let i = 1; i <= 3; i++) { const n = r[`option${i} name`]; if (n) options.push(n.slice(0, 60)); }
      p = { handle, title: r.title.slice(0, 200), description: plainText(r['body (html)'] ?? ''), productType: (r.type || r['product category'] || '').slice(0, 100), options, variants: [], images: [] };
      byHandle.set(handle, p);
    }
    const price = r['variant price'];
    if (price) p.variants.push({ sku: (r['variant sku'] ?? '').slice(0, 60), price, values: [r['option1 value'], r['option2 value'], r['option3 value']].slice(0, p.options.length).map((x) => (x ?? '').slice(0, 100)) });
    if (r['image src'] && !p.images.includes(r['image src'])) p.images.push(r['image src'].slice(0, 500));
  }
  return [...byHandle.values()].filter((p) => p.variants.length);
}

/** A product with a single variant has one option called "Title" with the value "Default Title". That is no choice at all. */
function realOptions(p: ShopifyProduct): { names: string[]; keep: number[] } {
  const keep = p.options.map((_, i) => i).filter((i) => !(p.options.length === 1 && p.options[0].toLowerCase() === 'title' && p.variants.every((v) => /^default title$/i.test(v.values[0] ?? ''))));
  return { names: keep.map((i) => p.options[i]), keep };
}

export interface RowContext {
  categoryId: string;
  /** Picture file names already stored for each product, by handle, in order. */
  pictureNames: Map<string, string[]>;
  codes: Map<string, string>;
}

/** One import row per variant, in our own column names. Only the first row of a product carries the name, description and pictures. */
export function toImportRows(products: ShopifyProduct[], ctx: RowContext): Record<string, string>[] {
  const rows: Record<string, string>[] = [];
  for (const p of products) {
    const key = ctx.codes.get(p.handle)!;
    const { names, keep } = realOptions(p);
    const slots = Math.min(names.length, OPTION_SLOTS);
    const pics = (ctx.pictureNames.get(p.handle) ?? []).slice(0, MAX_IMAGES_PER_PRODUCT);
    const seenSkus = new Set<string>();
    p.variants.forEach((v, i) => {
      const row: Record<string, string> = {
        product_key: key, name: p.title, description: i === 0 ? p.description : '', category: ctx.categoryId,
        sku_code: '', price: v.price, currency: '', images: i === 0 ? pics.join(' | ') : '', stock_location: '',
      };
      for (let s = 1; s <= slots; s++) { row[`option${s}_name`] = names[s - 1]; row[`option${s}_value`] = v.values[keep[s - 1]] ?? ''; }
      const sku = skuCodeFrom(v.sku);
      if (sku.length >= 2 && !seenSkus.has(sku)) { seenSkus.add(sku); row.sku_code = sku; }
      rows.push(row);
    });
  }
  return rows;
}

/** How many import rows these products make, to stop a run that is too big before any picture is fetched. */
export function rowCount(products: ShopifyProduct[]): number {
  return products.reduce((n, p) => n + p.variants.length, 0);
}
export { MAX_ROWS };


// ---------- keeping stock in step ----------
export interface LiveVariant { handle: string; sku: string; values: string[]; qty: number | null; title: string }
export interface OurSku { id: string; code: string; productId: string; productCode: string; values: string[]; ownStock: number; stockLocation: 'PLATFORM' | 'OWN' | 'BOTH' }
export interface StockPlan {
  updates: { skuId: string; productId: string; qty: number; was: number }[];
  /** Products to switch to "kept by me" so the number above is the one shoppers can buy. */
  switchProducts: string[];
  unchanged: number;
  untracked: number;
  unmatched: { handle: string; sku: string; title: string }[];
}

/**
 * Decides what each of our variations should be set to. A Shopify variant is matched by its SKU first, and otherwise by the
 * product (its handle is our product code) and the same option values. A variant Shopify does not track has no number to copy.
 */
export function planStockUpdates(live: LiveVariant[], ours: OurSku[], opts: { buffer: number; takeOver: boolean }): StockPlan {
  const bySku = new Map(ours.map((s) => [s.code.toUpperCase(), s]));
  const byProduct = new Map<string, OurSku[]>();
  for (const s of ours) byProduct.set(s.productCode.toUpperCase(), [...(byProduct.get(s.productCode.toUpperCase()) ?? []), s]);
  const key = (v: string[]) => v.map((x) => x.trim().toLowerCase()).join('\u0000');
  const liveByHandle = new Map<string, LiveVariant[]>();
  for (const v of live) liveByHandle.set(v.handle, [...(liveByHandle.get(v.handle) ?? []), v]);
  const codes = new Map<string, string>();
  const taken = new Set<string>();
  for (const h of liveByHandle.keys()) codes.set(h, codeFromHandle(h, taken));

  const plan: StockPlan = { updates: [], switchProducts: [], unchanged: 0, untracked: 0, unmatched: [] };
  const done = new Set<string>();
  const switched = new Set<string>();
  for (const v of live) {
    let target = v.sku ? bySku.get(skuCodeFrom(v.sku)) : undefined;
    if (!target) {
      const siblings = byProduct.get(codes.get(v.handle)!) ?? [];
      const same = siblings.filter((s) => key(s.values) === key(v.values));
      // A product with one variation on each side needs no option values to match.
      target = same.length === 1 ? same[0] : siblings.length === 1 && (liveByHandle.get(v.handle)?.length ?? 0) === 1 ? siblings[0] : undefined;
    }
    if (!target || done.has(target.id)) { if (!target) plan.unmatched.push({ handle: v.handle, sku: v.sku, title: v.title }); continue; }
    done.add(target.id);
    if (v.qty === null) { plan.untracked++; continue; }
    const qty = Math.max(0, Math.floor(v.qty) - Math.max(0, opts.buffer));
    if (opts.takeOver && target.stockLocation === 'PLATFORM' && !switched.has(target.productId)) { switched.add(target.productId); plan.switchProducts.push(target.productId); }
    if (qty === target.ownStock) plan.unchanged++;
    else plan.updates.push({ skuId: target.id, productId: target.productId, qty, was: target.ownStock });
  }
  return plan;
}
