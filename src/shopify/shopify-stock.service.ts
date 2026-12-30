import { BadRequestException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { LiveVariant, OurSku, StockPlan, normalizeShopDomain, planStockUpdates } from './shopify.rules';
import { openToken, sealToken } from './token-crypto';

const API = '2024-10';
const MAX_PAGES = 40; // 40 x 250 products
const EVERY_MS = 60_000;

export interface SyncResult { at: string; shopifyVariants: number; updated: number; unchanged: number; switched: number; untracked: number; unmatched: { handle: string; sku: string; title: string }[]; unmatchedCount: number }

@Injectable()
export class ShopifyStockService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger(ShopifyStockService.name);
  private timer?: NodeJS.Timeout;
  private busy = false;
  constructor(private prisma: PrismaService, private config: ConfigService) {}

  private get secret() { return this.config.get<string>('SHOPIFY_TOKEN_SECRET') || this.config.get<string>('JWT_ACCESS_SECRET') || ''; }
  private get everyMinutes() { return Math.max(5, Number(this.config.get('SHOPIFY_SYNC_MINUTES') ?? 15) || 15); }

  /** Every minute, look for connections that are due. SHOPIFY_SYNC=off turns the schedule off (a seller can still press Sync now). */
  onModuleInit() {
    if (this.config.get('SHOPIFY_SYNC') === 'off' || process.env.NODE_ENV === 'test') return;
    this.timer = setInterval(() => void this.tick(), EVERY_MS);
    this.timer.unref?.();
  }
  onModuleDestroy() { if (this.timer) clearInterval(this.timer); }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      const due = await this.prisma.shopifyConnection.findMany({
        where: { enabled: true, OR: [{ lastSyncAt: null }, { lastSyncAt: { lt: new Date(Date.now() - this.everyMinutes * 60_000) } }] },
        orderBy: { lastSyncAt: { sort: 'asc', nulls: 'first' } }, take: 20, select: { sellerId: true },
      });
      for (const c of due) await this.sync(c.sellerId).catch(() => undefined); // sync() records its own failure
    } catch (e) {
      this.log.error('Shopify stock check failed', (e as Error).stack);
    } finally { this.busy = false; }
  }

  // ---------- the seller's connection ----------
  async status(sellerId: string) {
    const c = await this.prisma.shopifyConnection.findUnique({ where: { sellerId } });
    if (!c) return { connected: false as const };
    return {
      connected: true as const, shop: c.shop, tokenHint: c.tokenHint, buffer: c.buffer, takeOver: c.takeOver, enabled: c.enabled,
      lastSyncAt: c.lastSyncAt, lastError: c.lastError, lastResult: c.lastResult, everyMinutes: this.everyMinutes,
    };
  }

  async save(sellerId: string, dto: { shop: string; token?: string; buffer: number; takeOver: boolean; enabled: boolean }) {
    const shop = normalizeShopDomain(dto.shop);
    if (!shop) throw new BadRequestException('Use the permanent address of your shop, like my-shop.myshopify.com. You can find it in Shopify admin under Settings, then Domains.');
    const found = await this.prisma.shopifyConnection.findUnique({ where: { sellerId } });
    const token = dto.token?.trim();
    if (!found && !token) throw new BadRequestException('Paste the Admin API access token from your Shopify app');
    // A new token, or the same token for a different shop, is checked with Shopify before it is kept.
    const plain = token || openToken(found!.tokenEnc, this.secret);
    if (token || shop !== found?.shop) await this.check(shop, plain);
    const data = {
      shop, buffer: dto.buffer, takeOver: dto.takeOver, enabled: dto.enabled, lastError: null,
      ...(token ? { tokenEnc: sealToken(token, this.secret), tokenHint: token.slice(-4) } : {}),
    };
    await this.prisma.shopifyConnection.upsert({ where: { sellerId }, update: data, create: { sellerId, ...data, tokenEnc: sealToken(token!, this.secret), tokenHint: token!.slice(-4) } });
    return this.status(sellerId);
  }

  async disconnect(sellerId: string) {
    await this.prisma.shopifyConnection.deleteMany({ where: { sellerId } });
    return { connected: false };
  }

  // ---------- one sync ----------
  /** Reads the stock from Shopify and copies it to the seller's own stock. Records the outcome on the connection either way. */
  async sync(sellerId: string): Promise<SyncResult> {
    const c = await this.prisma.shopifyConnection.findUnique({ where: { sellerId } });
    if (!c) throw new NotFoundException('Connect your Shopify store first');
    try {
      const live = await this.readStock(c.shop, openToken(c.tokenEnc, this.secret));
      const plan = planStockUpdates(live, await this.ourSkus(sellerId), { buffer: c.buffer, takeOver: c.takeOver });
      await this.apply(plan);
      const result: SyncResult = {
        at: new Date().toISOString(), shopifyVariants: live.length, updated: plan.updates.length, unchanged: plan.unchanged,
        switched: plan.switchProducts.length, untracked: plan.untracked, unmatched: plan.unmatched.slice(0, 50), unmatchedCount: plan.unmatched.length,
      };
      await this.prisma.shopifyConnection.update({ where: { sellerId }, data: { lastSyncAt: new Date(), lastError: null, lastResult: result as any } });
      return result;
    } catch (e) {
      const message = (e as Error).message?.slice(0, 300) || 'The sync failed';
      await this.prisma.shopifyConnection.update({ where: { sellerId }, data: { lastSyncAt: new Date(), lastError: message } }).catch(() => undefined);
      if (e instanceof BadRequestException || e instanceof NotFoundException) throw e;
      this.log.warn(`Shopify sync failed for seller ${sellerId}: ${message}`);
      throw new BadRequestException(message);
    }
  }

  private async apply(plan: StockPlan) {
    await this.prisma.$transaction([
      ...plan.updates.map((u) => this.prisma.sku.update({ where: { id: u.skuId }, data: { ownStock: u.qty } })),
      ...(plan.switchProducts.length ? [this.prisma.product.updateMany({ where: { id: { in: plan.switchProducts }, stockLocation: 'PLATFORM' }, data: { stockLocation: 'OWN' } })] : []),
    ]);
  }

  private async ourSkus(sellerId: string): Promise<OurSku[]> {
    const products = await this.prisma.product.findMany({
      where: { sellerId },
      select: {
        id: true, code: true, stockLocation: true,
        options: { orderBy: { position: 'asc' }, select: { values: { select: { id: true, value: true } } } },
        skus: { select: { id: true, code: true, ownStock: true, values: { select: { optionValueId: true } } } },
      },
    });
    return products.flatMap((p) => p.skus.map((s) => ({
      id: s.id, code: s.code, productId: p.id, productCode: p.code, ownStock: s.ownStock, stockLocation: p.stockLocation as OurSku['stockLocation'],
      // The value this variation has for each option, in the order of the options.
      values: p.options.map((o) => {
        const hit = s.values.find((x) => o.values.some((y) => y.id === x.optionValueId));
        return o.values.find((y) => y.id === hit?.optionValueId)?.value ?? '';
      }),
    })));
  }

  // ---------- talking to Shopify ----------
  private async shopifyGet(shop: string, token: string, path: string): Promise<Response> {
    const res = await fetch(`https://${shop}${path}`, { headers: { 'X-Shopify-Access-Token': token, Accept: 'application/json' }, signal: AbortSignal.timeout(25_000), redirect: 'error' });
    if (res.status === 401 || res.status === 403) throw new BadRequestException('Shopify refused the access token. Check that it is the Admin API access token and that the app has the read_products and read_inventory permissions.');
    if (res.status === 404) throw new BadRequestException('Shopify does not know that shop address.');
    if (res.status === 429) throw new BadRequestException('Shopify asked us to slow down. The next sync will try again.');
    if (!res.ok) throw new BadRequestException(`Shopify answered with error ${res.status}.`);
    return res;
  }

  private async check(shop: string, token: string) {
    await this.shopifyGet(shop, token, `/admin/api/${API}/products.json?limit=1&fields=id`).catch((e) => {
      if (e instanceof BadRequestException) throw e;
      throw new BadRequestException('Could not reach that Shopify shop. Check the address.');
    });
  }

  private async readStock(shop: string, token: string): Promise<LiveVariant[]> {
    const out: LiveVariant[] = [];
    let path: string | null = `/admin/api/${API}/products.json?limit=250&fields=id,handle,title,variants`;
    for (let page = 0; path && page < MAX_PAGES; page++) {
      const res = await this.shopifyGet(shop, token, path);
      const json: any = await res.json();
      for (const p of json.products ?? []) {
        const options = Math.max(1, (p.variants?.[0] && [p.variants[0].option1, p.variants[0].option2, p.variants[0].option3].filter((x) => x != null).length) || 1);
        const single = (p.variants ?? []).length === 1 && /^default title$/i.test(String(p.variants[0].option1 ?? ''));
        for (const v of p.variants ?? []) {
          out.push({
            handle: String(p.handle), title: String(p.title ?? ''), sku: String(v.sku ?? ''),
            values: single ? [] : [v.option1, v.option2, v.option3].slice(0, options).map((x) => String(x ?? '')),
            // Shopify gives no number for a variant whose stock it does not track.
            qty: v.inventory_management && typeof v.inventory_quantity === 'number' ? v.inventory_quantity : null,
          });
        }
      }
      // The next page is named in the Link header: <https://shop/admin/api/...&page_info=...>; rel="next"
      const next = /<([^>]+)>;\s*rel="next"/.exec(res.headers.get('link') ?? '')?.[1];
      path = next ? (() => { try { const u = new URL(next); return u.host === shop ? `${u.pathname}${u.search}` : null; } catch { return null; } })() : null;
    }
    return out;
  }
}
