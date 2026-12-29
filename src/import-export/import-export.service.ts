import { ApprovalService } from '../approval/approval.service';
import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { parse } from 'csv-parse/sync';
import { AuthUser } from '../common/current-user.decorator';
import { CurrencyService } from '../currency/currency.service';
import { BASE_CURRENCY, convertMinor } from '../currency/currency.rules';
import { OptionsService } from '../options/options.service';
import { LimitsService } from '../packages/limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { codeTaken, freeCode } from '../products/product-code';
import { isValidCode, normalizeCode } from '../products/product-code.rules';
import { missingFields } from '../sellers/profile.rules';
import { decodeCsv, detectDelimiter, toCsv } from './csv.util';
import {
  COLUMNS, MAX_ROWS, OPTION_SLOTS, ParsedProduct, REQUIRED_COLUMNS, RejectedGroup, buildProducts, makeCategoryResolver, suggestCode,
} from './import.parser';

/** What one product of the file did to an existing product. */
export interface UpdateOutcome { key: string; code: string; name: string; productId: string; changes: string[]; notes: string[]; pendingReview: boolean }

@Injectable()
export class ImportExportService {
  private log = new Logger(ImportExportService.name);
  constructor(
    private prisma: PrismaService, private limits: LimitsService, private optionLibrary: OptionsService, private currencies: CurrencyService, private approval: ApprovalService,
  ) {}

  /** `currency` goes into every example row; `semicolons` is for spreadsheets that read a comma file as one column. */
  template(currency = BASE_CURRENCY, semicolons = false) {
    // Build each row by column name so the cells always line up with the header.
    const line = (v: Record<string, string>) => COLUMNS.map((c) => v[c] ?? '');
    return toCsv(COLUMNS, [
      line({
        product_key: 'TSHIRT-1', name: 'Basic T-Shirt', description: 'Soft cotton tee', category: 'Men Fashion > Men Clothing',
        option1_name: 'Size', option1_value: 'S', option2_name: 'Colour', option2_value: 'Black', sku_code: 'TSHIRT-S-BLK', price: '29.90',
        currency, images: 'tshirt-front.jpg|tshirt-back.jpg', stock_location: '24dokan',
      }),
      line({ product_key: 'TSHIRT-1', option1_value: 'M', option2_value: 'Black', price: '29.90', currency }),
      line({ product_key: 'MUG-1', name: 'Ceramic Mug', category: 'Home & Living > Kitchen & Dining', price: '15.00', currency, images: 'mug.jpg' }),
    ], { delimiter: semicolons ? ';' : ',', bom: true });
  }

  // ---------- import ----------

  async importProducts(user: AuthUser, file: Buffer, priceCurrency = BASE_CURRENCY) {
    let rows: Record<string, string>[];
    try {
      const text = decodeCsv(file);
      rows = parse(text, {
        columns: (h: string[]) => h.map((x) => x.trim().toLowerCase()),
        delimiter: detectDelimiter(text),
        skip_empty_lines: true, trim: true, bom: true, relax_quotes: true,
      });
    } catch (e) {
      throw new BadRequestException(`Could not read the CSV file: ${(e as Error).message}`);
    }
    return this.importRows(user, rows, priceCurrency);
  }

  /** Existing product codes among these keys, so a caller can skip fetching pictures for products that will only be updated. */
  async existingKeys(sellerId: string, keys: string[]): Promise<Set<string>> {
    return new Set((await this.findExisting(sellerId, keys)).keys());
  }

  /** The import itself, for rows already read from a CSV file or built from another source such as a Shopify store. */
  async importRows(user: AuthUser, rows: Record<string, string>[], priceCurrency = BASE_CURRENCY) {
    const sellerId = user.sellerId!;
    const seller = await this.prisma.seller.findUnique({ where: { id: sellerId } });
    if (seller?.status !== 'APPROVED') throw new ForbiddenException('Your seller account must be approved first');
    const profile = await this.prisma.sellerProfile.findUnique({ where: { sellerId } });
    if (missingFields(profile).length) throw new ForbiddenException('Complete your store profile before importing products');
    // Fail fast when there is no active subscription, instead of rejecting every product one by one.
    await this.limits.assertCanAdd(sellerId, 0, 0);

    // Currencies that can be used right now: switched on and with a rate. The base currency always can.
    const usable = new Set<string>((await this.currencies.active()).map((c) => c.code));
    usable.add(BASE_CURRENCY);
    if (!usable.has(priceCurrency)) throw new BadRequestException(`${priceCurrency} is not switched on, or has no exchange rate yet.`);
    const rates = await this.currencies.rates();

    if (!rows.length) throw new BadRequestException('The file has no data rows');
    if (rows.length > MAX_ROWS) throw new BadRequestException(`Too many rows (${rows.length}). Split the file into batches of at most ${MAX_ROWS}.`);
    const missing = REQUIRED_COLUMNS.filter((c) => !(c in rows[0]));
    if (missing.length) throw new BadRequestException(`Missing column(s): ${missing.join(', ')}. Download the template for the correct format.`);

    const categories = await this.prisma.category.findMany({ where: { isActive: true } });
    const parsed = buildProducts(rows, makeCategoryResolver(categories), { defaultCurrency: priceCurrency, currencies: usable });
    const rejected = parsed.rejected;

    // Pictures were uploaded before the file, so each name in the "images" column must match one of them.
    // A product_key that matches one of the seller's own product codes updates that product instead of creating a new one.
    const existing = await this.findExisting(sellerId, parsed.valid.map((p) => p.key));
    const pictures = await this.findPictures(sellerId, parsed.valid.filter((p) => !existing.has(p.key)).flatMap((p) => p.images));
    const valid: ParsedProduct[] = [];
    for (const p of parsed.valid) {
      const missing = existing.has(p.key) ? [] : p.images.filter((n) => !pictures.has(n.toLowerCase()));
      if (missing.length) {
        rejected.push({ key: p.key, rows: p.rows, errors: [`Picture not found: ${missing.join(', ')}. Upload the pictures first (step 2), using the same file names.`] });
        continue;
      }
      // Every price is saved in ringgit, whatever it was typed in.
      const converted = p.skus.map((s) => ({ ...s, priceMinor: convertMinor(s.priceMinor, s.currency, BASE_CURRENCY, rates) }));
      if (converted.some((s) => s.priceMinor <= 0)) {
        rejected.push({ key: p.key, rows: p.rows, errors: ['A price is too small once converted to ringgit'] });
        continue;
      }
      valid.push({ ...p, skus: converted });
    }

    const created: { key: string; name: string; code: string; productId: string; skuCount: number; draft: boolean; pictureCount: number }[] = [];
    const updated: UpdateOutcome[] = [];
    let unchangedCount = 0;
    for (const p of valid) {
      try {
        const found = existing.get(p.key);
        if (found) {
          const r = await this.updateExisting(user, found.id, p);
          if (typeof r === 'string') rejected.push({ key: p.key, rows: p.rows, errors: [r] });
          else if (!r.changes.length && !r.notes.length) unchangedCount++;
          else updated.push(r);
          continue;
        }
        const reason = await this.createPending(sellerId, user.id, p, p.images.map((n) => pictures.get(n.toLowerCase())!));
        if (typeof reason === 'string') rejected.push({ key: p.key, rows: p.rows, errors: [reason] });
        else created.push({ key: p.key, name: p.name, code: reason.code, productId: reason.id, skuCount: p.skus.length, draft: reason.draft, pictureCount: p.images.length });
      } catch (e) {
        if (e instanceof ForbiddenException) rejected.push({ key: p.key, rows: p.rows, errors: [e.message] });
        else {
          this.log.error(`Import failed for product ${p.key}`, (e as Error).stack);
          rejected.push({ key: p.key, rows: p.rows, errors: ['Unexpected error while saving this product'] });
        }
      }
    }
    return {
      rows: rows.length,
      priceCurrency,
      createdCount: created.length,
      updatedCount: updated.length,
      unchangedCount,
      updated,
      // Products that use options still waiting for approval are saved as drafts instead of being sent for review.
      draftCount: created.filter((c) => c.draft).length,
      rejectedCount: rejected.length,
      created,
      rejected: rejected as RejectedGroup[],
    };
  }

  /** The seller's products whose code is one of the file's product_keys, by key as written in the file. */
  private async findExisting(sellerId: string, keys: string[]) {
    const byCode = new Map(keys.map((k) => [normalizeCode(k), k]));
    const found = await this.prisma.product.findMany({ where: { sellerId, code: { in: [...byCode.keys()] } }, select: { id: true, code: true } });
    return new Map(found.map((f) => [byCode.get(f.code)!, f]));
  }

  /**
   * Updates a product that already exists: name, description, category, where its stock is kept, and the price of each
   * variation. A draft or rejected product is changed directly. A live one gets a change request for the team to approve,
   * exactly as if the seller had edited it on the product page. Pictures and new variations are not touched here.
   */
  private async updateExisting(user: AuthUser, productId: string, p: ParsedProduct): Promise<UpdateOutcome | string> {
    const cur = await this.prisma.product.findUniqueOrThrow({
      where: { id: productId },
      include: { options: { orderBy: { position: 'asc' }, include: { values: true } }, skus: { include: { values: true } } },
    });
    if (cur.status === 'PENDING' || cur.status === 'PENDING_REVISION') {
      return `${cur.code} is waiting for review. Wait until the team has decided, then import again.`;
    }
    const notes: string[] = [];
    const changes: string[] = [];

    // Which existing variation does each row of the file mean?
    const valueText = new Map(cur.options.flatMap((o) => o.values.map((v) => [v.id, v.value.toLowerCase()] as const)));
    const skuKey = (values: string[]) => values.map((v) => v.toLowerCase()).join('\u0000');
    const valueFor = (s: (typeof cur.skus)[number], o: (typeof cur.options)[number]) => {
      const v = s.values.find((x) => o.values.some((y) => y.id === x.optionValueId));
      return v ? valueText.get(v.optionValueId) ?? '' : '';
    };
    const bySku = new Map(cur.skus.map((s) => [skuKey(cur.options.map((o) => valueFor(s, o))), s] as const));
    const sameOptions = p.options.length === cur.options.length && p.options.every((o) => cur.options.some((c) => c.name.toLowerCase() === o.name.toLowerCase()));
    const skuChanges: { skuId: string; priceMinor?: number }[] = [];
    for (const row of p.skus) {
      let match = row.code ? cur.skus.find((s) => s.code === row.code) : undefined;
      if (!match && !cur.options.length && !p.options.length && cur.skus.length === 1) match = cur.skus[0];
      if (!match && sameOptions) {
        const ordered = cur.options.map((c) => row.values[p.options.findIndex((o) => o.name.toLowerCase() === c.name.toLowerCase())] ?? '');
        match = bySku.get(skuKey(ordered));
      }
      if (!match) { notes.push(`Variation ${row.code ?? (row.values.join(' / ') || 'of the file')} was not found on ${cur.code}, so it was skipped. New variations are added on the product page.`); continue; }
      if (match.priceMinor !== row.priceMinor) { skuChanges.push({ skuId: match.id, priceMinor: row.priceMinor }); changes.push(`price of ${match.code}`); }
    }

    const nameChanged = p.name !== cur.name, descChanged = p.description !== undefined && p.description !== (cur.description ?? '');
    const catChanged = p.categoryId !== cur.categoryId;
    if (nameChanged) changes.push('name');
    if (descChanged) changes.push('description');
    if (catChanged) changes.push('category');
    const place = p.stockLocation !== cur.stockLocation && (p.stockLocationSet ?? false);
    if (place) changes.push('where stock is kept');

    let pendingReview = false;
    if (nameChanged || descChanged || catChanged || skuChanges.length) {
      if (cur.status === 'APPROVED') {
        await this.approval.createRevision(user, productId, {
          ...(nameChanged ? { name: p.name } : {}), ...(descChanged ? { description: p.description } : {}),
          ...(catChanged ? { categoryId: p.categoryId } : {}),
          ...(skuChanges.length ? { skus: skuChanges.map((c) => ({ ...c, isActive: cur.skus.find((s) => s.id === c.skuId)!.isActive })) } : {}),
        });
        pendingReview = true;
      } else {
        await this.prisma.$transaction(async (tx) => {
          if (nameChanged || descChanged || catChanged) {
            await tx.product.update({ where: { id: productId }, data: { ...(nameChanged ? { name: p.name } : {}), ...(descChanged ? { description: p.description } : {}), ...(catChanged ? { categoryId: p.categoryId } : {}) } });
          }
          for (const c of skuChanges) await tx.sku.update({ where: { id: c.skuId }, data: { priceMinor: c.priceMinor } });
        });
      }
    }
    // Where the stock is kept is not content, so it changes at once and needs no review.
    if (place) await this.prisma.product.update({ where: { id: productId }, data: { stockLocation: p.stockLocation } });
    return { key: p.key, code: cur.code, name: p.name, productId, changes, notes, pendingReview };
  }

  /** Finds the seller's uploaded pictures by file name, ignoring capitals. When a name was uploaded twice, the newest wins. */
  private async findPictures(sellerId: string, names: string[]): Promise<Map<string, string>> {
    const out = new Map<string, string>();
    const unique = [...new Set(names.map((n) => n.toLowerCase()))];
    if (!unique.length) return out;
    const found = await this.prisma.media.findMany({
      where: { sellerId, uploaded: true, kind: 'IMAGE', filename: { in: unique, mode: 'insensitive' } },
      orderBy: { createdAt: 'desc' }, select: { id: true, filename: true },
    });
    for (const m of found) {
      const k = m.filename!.toLowerCase();
      if (!out.has(k)) out.set(k, m.id);
    }
    return out;
  }

  /** Creates one imported product as PENDING. Returns the product, or a string explaining why it was refused. */
  private async createPending(sellerId: string, actorId: string, p: ParsedProduct, mediaIds: string[]): Promise<{ id: string; draft: boolean; code: string } | string> {
    // Explicit codes must be free. Missing ones are generated and made unique.
    const explicit = p.skus.map((s) => s.code).filter((c): c is string => !!c);
    const taken = new Set((await this.prisma.sku.findMany({ where: { code: { in: explicit } }, select: { code: true } })).map((s) => s.code));
    if (taken.size) return `sku_code already in use: ${[...taken].join(', ')}`;

    // The product_key becomes the product's code when it can be one (letters, digits, hyphens) and is free.
    // Otherwise the product gets the next automatic code, and the pictures are matched by that.
    let productCode: string;
    const keyAsCode = normalizeCode(p.key);
    if (isValidCode(keyAsCode)) {
      if (await codeTaken(this.prisma, sellerId, keyAsCode)) return `You already have a product with the code ${keyAsCode}. Use a different product_key, or change that product's code first.`;
      productCode = keyAsCode;
    } else {
      productCode = await freeCode(this.prisma, sellerId);
    }

    const used = new Set(explicit);
    const wanted = p.skus.map((s) => s.code ?? suggestCode(p.key, s.values));
    const clash = new Set(
      (await this.prisma.sku.findMany({ where: { code: { in: wanted } }, select: { code: true } })).map((s) => s.code),
    );
    const codes = p.skus.map((s, i) => {
      if (s.code) return s.code;
      let code = wanted[i];
      for (let n = 2; clash.has(code) || used.has(code); n++) code = `${wanted[i]}-${n}`;
      used.add(code);
      return code;
    });

    await this.limits.assertCanAdd(sellerId, 1, p.skus.length); // throws ForbiddenException when over the limit

    // Options must come from the library. New ones become requests, and the product waits as a draft.
    let options: { name: string; values: string[] }[];
    try {
      options = await this.optionLibrary.resolve(sellerId, p.options);
    } catch (e) {
      if (e instanceof BadRequestException) return e.message;
      throw e;
    }
    const draft = (await this.optionLibrary.unapproved(sellerId, options)).length > 0;

    return this.prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          sellerId, code: productCode, categoryId: p.categoryId, name: p.name, description: p.description, stockLocation: p.stockLocation, status: draft ? 'DRAFT' : 'PENDING',
          media: { create: mediaIds.map((mediaId, position) => ({ mediaId, position })) },
          options: {
            create: options.map((o, position) => ({
              name: o.name, position, values: { create: o.values.map((value, vp) => ({ value, position: vp })) },
            })),
          },
        },
        include: { options: { include: { values: true } } },
      });
      const valueId = (optionIdx: number, value: string) =>
        product.options.find((o) => o.position === optionIdx)!.values.find((v) => v.value.toLowerCase() === value.toLowerCase())!.id;
      for (const [i, s] of p.skus.entries()) {
        await tx.sku.create({
          data: {
            productId: product.id, code: codes[i], priceMinor: s.priceMinor,
            values: { create: s.values.map((v, idx) => ({ optionValueId: valueId(idx, v) })) },
          },
        });
      }
      if (!draft) await tx.approvalEvent.create({ data: { productId: product.id, action: 'SUBMIT', actorId, reason: 'CSV import' } });
      return { id: product.id, draft, code: productCode };
    });
  }

  // ---------- export ----------

  /** One row per SKU, in the same format the importer reads. */
  async exportProducts(user: AuthUser, sellerId?: string, currency = BASE_CURRENCY, semicolons = false) {
    const rates = await this.currencies.rates();
    if (!(currency in rates)) throw new BadRequestException(`${currency} is not switched on, or has no exchange rate yet.`);
    const products = await this.prisma.product.findMany({
      where: { sellerId: user.role === 'ADMIN' ? sellerId : user.sellerId! },
      orderBy: { createdAt: 'asc' },
      include: {
        category: true, media: { orderBy: { position: 'asc' }, include: { media: { select: { filename: true } } } },
        options: { orderBy: { position: 'asc' }, include: { values: true } },
        skus: { orderBy: { code: 'asc' }, include: { values: true } },
      },
    });
    const cats = await this.prisma.category.findMany();
    const byId = new Map(cats.map((c) => [c.id, c]));
    const path = (id: string): string => {
      const c = byId.get(id)!;
      return c.parentId && byId.has(c.parentId) ? `${path(c.parentId)} > ${c.name}` : c.name;
    };

    const rows: unknown[][] = [];
    for (const p of products) {
      const valueOf = new Map(p.options.flatMap((o) => o.values.map((v) => [v.id, v.value] as const)));
      p.skus.forEach((s, i) => {
        const optionCells = Array.from({ length: OPTION_SLOTS }, (_, slot) => {
          const opt = p.options[slot];
          if (!opt) return ['', ''];
          const own = s.values.map((v) => v.optionValueId).find((id) => opt.values.some((x) => x.id === id));
          return [i === 0 ? opt.name : '', own ? valueOf.get(own) : ''];
        }).flat();
        rows.push([
          p.code, i === 0 ? p.name : '', i === 0 ? p.description ?? '' : '', i === 0 ? path(p.categoryId) : '',
          ...optionCells, s.code, (convertMinor(s.priceMinor, BASE_CURRENCY, currency, rates) / 100).toFixed(2), currency,
          i === 0 ? p.media.map((m) => m.media.filename).filter(Boolean).join('|') : '',
          i === 0 ? ({ PLATFORM: '24dokan', OWN: 'own', BOTH: 'both' } as const)[p.stockLocation] : '',
        ]);
      });
    }
    return toCsv(COLUMNS, rows, { delimiter: semicolons ? ';' : ',', bom: true });
  }
}
