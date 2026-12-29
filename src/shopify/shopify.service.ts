import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { lookup } from 'dns/promises';
import { AuthUser } from '../common/current-user.decorator';
import { ImportExportService } from '../import-export/import-export.service';
import { decodeCsv, detectDelimiter } from '../import-export/csv.util';
import { MediaService } from '../media/media.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  MAX_PRODUCTS_PER_RUN, ShopifyProduct, codeFromHandle, isPrivateAddress, isShopifyPictureHost, normalizeStoreUrl,
  productsFromShopifyCsv, productsFromShopifyJson, rowCount, toImportRows, MAX_ROWS,
} from './shopify.rules';

const PAGE = 250;
const MAX_PAGES = 4;
const MAX_JSON_BYTES = 12 * 1024 * 1024;
const MAX_PICTURE_BYTES = 8 * 1024 * 1024;
const PICTURE_TYPES: Record<string, string> = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp', 'image/gif': 'gif' };

export interface ShopifySource { url?: string; file?: Buffer }

@Injectable()
export class ShopifyService {
  private log = new Logger(ShopifyService.name);
  constructor(private prisma: PrismaService, private media: MediaService, private importer: ImportExportService) {}

  /** A look at what would be imported, with nothing saved. */
  async preview(user: AuthUser, src: ShopifySource) {
    const products = await this.load(src);
    const codes = new Map<string, string>();
    const taken = new Set<string>();
    for (const p of products) codes.set(p.handle, codeFromHandle(p.handle, taken));
    const existing = await this.importer.existingKeys(user.sellerId!, [...codes.values()]);
    return {
      count: products.length,
      limit: MAX_PRODUCTS_PER_RUN,
      types: [...new Set(products.map((p) => p.productType).filter(Boolean))].sort(),
      products: products.map((p) => {
        const prices = p.variants.map((v) => Number(v.price)).filter((n) => Number.isFinite(n));
        return {
          handle: p.handle, title: p.title, productType: p.productType, variants: p.variants.length, pictures: p.images.length,
          from: prices.length ? Math.min(...prices) : null, to: prices.length ? Math.max(...prices) : null,
          alreadyHere: existing.has(codes.get(p.handle)!),
          picture: p.images[0] ?? null,
        };
      }),
    };
  }

  async import(user: AuthUser, src: ShopifySource, opts: { categoryId: string; currency: string; handles?: string[] }) {
    if (!user.sellerId) throw new ForbiddenException('Only sellers can import products');
    let products = await this.load(src);
    if (opts.handles?.length) {
      const want = new Set(opts.handles);
      products = products.filter((p) => want.has(p.handle));
    }
    if (!products.length) throw new BadRequestException('There are no products to import');
    if (products.length > MAX_PRODUCTS_PER_RUN) throw new BadRequestException(`Choose at most ${MAX_PRODUCTS_PER_RUN} products at a time. You can run the import again for the rest.`);
    if (rowCount(products) > MAX_ROWS) throw new BadRequestException(`Those products have too many variations together (limit ${MAX_ROWS}). Choose fewer products.`);

    const codes = new Map<string, string>();
    const taken = new Set<string>();
    for (const p of products) codes.set(p.handle, codeFromHandle(p.handle, taken));

    // Pictures are fetched only for products that are new. An existing product is updated in text and price, its pictures stay as they are.
    const existing = await this.importer.existingKeys(user.sellerId, [...codes.values()]);
    const pictureNames = new Map<string, string[]>();
    const pictureProblems = new Map<string, string>();
    const fresh = products.filter((p) => !existing.has(codes.get(p.handle)!));
    const queue = [...fresh];
    const worker = async () => {
      for (let p = queue.shift(); p; p = queue.shift()) {
        const names: string[] = [];
        for (const [i, url] of p.images.slice(0, 10).entries()) {
          try { names.push(await this.fetchPicture(user.sellerId!, url, `shopify-${codes.get(p.handle)!.toLowerCase()}-${i + 1}`)); }
          catch (e) { this.log.warn(`Picture skipped for ${p.handle}: ${(e as Error).message}`); pictureProblems.set(p.handle, 'Some pictures could not be fetched'); }
        }
        pictureNames.set(p.handle, names);
      }
    };
    await Promise.all([worker(), worker(), worker(), worker()]);

    const rows = toImportRows(products, { categoryId: opts.categoryId, pictureNames, codes });
    const result = await this.importer.importRows(user, rows, opts.currency);
    return { ...result, fetched: products.length, picturesFetched: [...pictureNames.values()].reduce((n, l) => n + l.length, 0), pictureNotes: [...pictureProblems].map(([handle, note]) => ({ handle, note })) };
  }

  // ---------- reading the products ----------
  private async load(src: ShopifySource): Promise<ShopifyProduct[]> {
    let products: ShopifyProduct[];
    if (src.file) {
      let rows: Record<string, string>[];
      try {
        const text = decodeCsv(src.file);
        rows = parse(text, { columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()), delimiter: detectDelimiter(text), skip_empty_lines: true, trim: true, bom: true, relax_quotes: true });
      } catch (e) { throw new BadRequestException(`Could not read the file: ${(e as Error).message}`); }
      if (rows.length && !('handle' in rows[0] && 'variant price' in rows[0])) throw new BadRequestException('This does not look like a Shopify product export. In Shopify admin go to Products, then Export, and choose "All products" as a CSV file.');
      products = productsFromShopifyCsv(rows);
    } else if (src.url) {
      products = await this.fetchStore(src.url);
    } else {
      throw new BadRequestException('Give the address of the Shopify store, or attach the products CSV exported from Shopify');
    }
    if (!products.length) throw new BadRequestException('No products were found');
    return products;
  }

  /** Reads /products.json, which every open Shopify store publishes. Stores with a password or with the feed switched off need the CSV instead. */
  private async fetchStore(input: string): Promise<ShopifyProduct[]> {
    const origin = normalizeStoreUrl(input);
    if (!origin) throw new BadRequestException('That does not look like a shop address. Use something like my-shop.myshopify.com or www.my-shop.com');
    const all: ShopifyProduct[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const text = await this.safeGet(`${origin}/products.json?limit=${PAGE}&page=${page}`, 'application/json', MAX_JSON_BYTES).catch((e) => {
        if (page === 1) throw new BadRequestException(`Could not read the products of ${new URL(origin).hostname}: ${(e as Error).message} If the shop is private or has this switched off, export the products from Shopify admin (Products, Export) and upload that CSV instead.`);
        throw e;
      });
      let json: unknown;
      try { json = JSON.parse(text.toString('utf8')); } catch { throw new BadRequestException('That address did not answer with a Shopify product list. Is it a Shopify shop?'); }
      const got = productsFromShopifyJson(json);
      all.push(...got);
      if ((json as any)?.products?.length < PAGE) break;
    }
    return all;
  }

  /** Fetches a public address for a visitor, so it must never reach our own network: https only, public addresses only, few redirects. */
  private async safeGet(url: string, accept: string, maxBytes: number): Promise<Buffer> {
    let current = url;
    for (let hop = 0; hop < 4; hop++) {
      const u = new URL(current);
      if (u.protocol !== 'https:' || u.port) throw new Error('Only https addresses are allowed.');
      const addrs = await lookup(u.hostname, { all: true }).catch(() => { throw new Error('The address could not be found.'); });
      if (!addrs.length || addrs.some((a) => isPrivateAddress(a.address))) throw new Error('That address is not allowed.');
      const res = await fetch(current, { redirect: 'manual', headers: { Accept: accept, 'User-Agent': '24Dokan-importer' }, signal: AbortSignal.timeout(20_000) });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get('location');
        if (!next) throw new Error('The shop redirected without saying where.');
        current = new URL(next, current).toString();
        continue;
      }
      if (!res.ok) throw new Error(`The shop answered with error ${res.status}.`);
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len > maxBytes) throw new Error('The answer is too big.');
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length > maxBytes) throw new Error('The answer is too big.');
      return buf;
    }
    throw new Error('Too many redirects.');
  }

  /** Fetches one picture from Shopify's picture servers and keeps it as the seller's own picture. Returns the file name to put in the import row. */
  private async fetchPicture(sellerId: string, url: string, baseName: string): Promise<string> {
    if (!isShopifyPictureHost(url)) throw new Error('not a Shopify picture address');
    const u = new URL(url);
    // Ask for a large size rather than the original, which can be 10 MB or more.
    if (!u.searchParams.has('width')) u.searchParams.set('width', '1600');
    const res = await fetch(u, { headers: { Accept: 'image/*', 'User-Agent': '24Dokan-importer' }, signal: AbortSignal.timeout(20_000), redirect: 'error' });
    if (!res.ok) throw new Error(`error ${res.status}`);
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
    const ext = PICTURE_TYPES[type];
    if (!ext) throw new Error(`unsupported picture type ${type}`);
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > MAX_PICTURE_BYTES) throw new Error('picture too big');
    const filename = `${baseName}.${ext}`;
    await this.media.storeFromServer(sellerId, filename, type, buf);
    return filename;
  }
}
