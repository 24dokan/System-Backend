import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/current-user.decorator';
import { orderFor } from '../common/sorting';
import { slugify } from '../common/slugify';
import { OptionsService } from '../options/options.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  AddSkuDto, CreateProductDto, GenerateSkusDto, ListProductsQuery, SetOptionsDto, SetProductFeaturesDto, SetProductMediaDto, UpdateProductDto, UpdateSkuDto,
} from './dto/products.dto';
import { codeTaken, codeTakenError, freeCode } from './product-code';
import { CODE_RULE, isValidCode, normalizeCode } from './product-code.rules';
import { MAX_COMBINATIONS, cartesian, comboKey } from './sku-combinations';

const FULL = {
  category: true,
  seller: { select: { id: true, name: true } },
  options: { include: { values: { orderBy: { position: 'asc' as const } } }, orderBy: { position: 'asc' as const } },
  skus: { include: { values: true }, orderBy: { code: 'asc' as const } },
  features: { include: { feature: true } },
  media: { include: { media: true }, orderBy: { position: 'asc' as const } },
} satisfies Prisma.ProductInclude;

/** Statuses in which the seller may edit the product directly. */
const DIRECTLY_EDITABLE = ['DRAFT', 'REJECTED'];

/** Columns the product list can be sorted by. */
const PRODUCT_SORTS = {
  name: (d: 'asc' | 'desc') => ({ name: d }),
  status: (d: 'asc' | 'desc') => ({ status: d }),
  seller: (d: 'asc' | 'desc') => ({ seller: { name: d } }),
  category: (d: 'asc' | 'desc') => ({ category: { name: d } }),
  variations: (d: 'asc' | 'desc') => ({ skus: { _count: d } }),
  created: (d: 'asc' | 'desc') => ({ createdAt: d }),
};

@Injectable()
export class ProductsService {
  constructor(private prisma: PrismaService, private optionLibrary: OptionsService) {}

  // ---------- access ----------

  /** Loads a product the user may see: Admin sees all, a seller only its own. Others get 404. */
  async getVisible(user: AuthUser, id: string) {
    const p = await this.prisma.product.findUnique({ where: { id }, include: FULL });
    if (!p || (user.role !== 'ADMIN' && p.sellerId !== user.sellerId)) throw new NotFoundException('Product not found');
    return p;
  }

  /** Seller-only: must be the owner and the product must be editable in place. */
  private async getEditable(user: AuthUser, id: string) {
    if (user.role !== 'SELLER') throw new ForbiddenException('Only the owning seller can edit a product');
    const p = await this.getVisible(user, id);
    if (!DIRECTLY_EDITABLE.includes(p.status)) {
      throw new ConflictException(
        p.status === 'PENDING'
          ? 'Product is awaiting review and cannot be edited'
          : 'Approved products are changed through a revision, not edited in place',
      );
    }
    return p;
  }

  private async assertSellerApproved(sellerId: string) {
    const s = await this.prisma.seller.findUnique({ where: { id: sellerId } });
    if (!s || s.status !== 'APPROVED') throw new ForbiddenException('Your seller account must be approved first');
  }

  private async assertCategory(categoryId: string) {
    const c = await this.prisma.category.findUnique({ where: { id: categoryId } });
    if (!c || !c.isActive) throw new BadRequestException('Category not found or inactive');
  }

  // ---------- products ----------

  async create(user: AuthUser, dto: CreateProductDto) {
    await this.assertSellerApproved(user.sellerId!);
    await this.assertCategory(dto.categoryId);
    const { code: wanted, ...rest } = dto;
    if (wanted?.trim()) {
      const code = this.checkedCode(wanted);
      if (await codeTaken(this.prisma, user.sellerId!, code)) throw codeTakenError(code);
      try {
        return await this.prisma.product.create({ data: { ...rest, code, sellerId: user.sellerId! }, include: FULL });
      } catch (e) {
        if ((e as { code?: string }).code === 'P2002') throw codeTakenError(code); // someone else took it a moment ago
        throw e;
      }
    }
    // No code given: take the next free one. Two products created at the same moment may pick the same, so try again.
    for (let attempt = 0; ; attempt++) {
      try {
        return await this.prisma.product.create({ data: { ...rest, code: await freeCode(this.prisma, user.sellerId!), sellerId: user.sellerId! }, include: FULL });
      } catch (e) {
        if ((e as { code?: string }).code !== 'P2002' || attempt >= 4) throw e;
      }
    }
  }

  private checkedCode(raw: string): string {
    const code = normalizeCode(raw);
    if (!isValidCode(code)) throw new BadRequestException(`"${raw.trim()}" cannot be a product code. ${CODE_RULE}`);
    return code;
  }

  async list(user: AuthUser, q: ListProductsQuery) {
    const page = q.page ?? 1;
    const pageSize = q.pageSize ?? 20;
    const search = q.search?.trim();
    const where: Prisma.ProductWhereInput = {
      status: q.status,
      ...(q.categoryId ? { categoryId: q.categoryId } : {}),
      ...(search ? { OR: [
        { name: { contains: search, mode: 'insensitive' as const } },
        { code: { contains: search, mode: 'insensitive' as const } },
        { skus: { some: { code: { contains: search, mode: 'insensitive' as const } } } },
        ...(user.role === 'ADMIN' ? [{ seller: { name: { contains: search, mode: 'insensitive' as const } } }] : []),
      ] } : {}),
      sellerId: user.role === 'ADMIN' ? q.sellerId : user.sellerId!,
    };
    const [items, total] = await Promise.all([
      this.prisma.product.findMany({
        where, orderBy: orderFor(q.sort, PRODUCT_SORTS, [{ createdAt: 'desc' }, { id: 'asc' }]), skip: (page - 1) * pageSize, take: pageSize,
        include: {
          category: true, seller: { select: { id: true, name: true } }, _count: { select: { skus: true } },
          skus: { select: { id: true, priceMinor: true } },
          media: { include: { media: true }, orderBy: { position: 'asc' }, take: 1 },
        },
      }),
      this.prisma.product.count({ where }),
    ]);
    // Sellable stock per product (on hand less reserved, all warehouses), for the admin list.
    const stock = await this.prisma.stockLevel.findMany({ where: { sku: { productId: { in: items.map((p) => p.id) } } }, select: { onHand: true, reserved: true, sku: { select: { productId: true } } } });
    const sellable = new Map<string, number>();
    for (const r of stock) sellable.set(r.sku.productId, (sellable.get(r.sku.productId) ?? 0) + r.onHand - r.reserved);
    return {
      items: items.map(({ skus, ...p }) => {
        const prices = skus.map((s) => s.priceMinor);
        return { ...p, minPriceMinor: prices.length ? Math.min(...prices) : null, maxPriceMinor: prices.length ? Math.max(...prices) : null, sellableStock: sellable.get(p.id) ?? 0 };
      }),
      total, page, pageSize,
    };
  }

  async update(user: AuthUser, id: string, dto: UpdateProductDto) {
    const current = await this.getEditable(user, id);
    if (dto.categoryId) await this.assertCategory(dto.categoryId);
    const { code: wanted, ...rest } = dto;
    let code: string | undefined;
    if (wanted !== undefined) {
      if (!wanted.trim()) throw new BadRequestException('A product needs a code');
      code = this.checkedCode(wanted);
      if (code !== current.code && (await codeTaken(this.prisma, current.sellerId, code, id))) throw codeTakenError(code);
    }
    try {
      return await this.prisma.product.update({ where: { id }, data: { ...rest, ...(code ? { code } : {}) }, include: FULL });
    } catch (e) {
      if (code && (e as { code?: string }).code === 'P2002') throw codeTakenError(code);
      throw e;
    }
  }

  async setFeatures(user: AuthUser, id: string, dto: SetProductFeaturesDto) {
    await this.getEditable(user, id);
    const ids = [...new Set(dto.features.map((f) => f.featureId))];
    if ((await this.prisma.feature.count({ where: { id: { in: ids } } })) !== ids.length) {
      throw new BadRequestException('Unknown feature in list');
    }
    await this.prisma.$transaction([
      this.prisma.productFeature.deleteMany({ where: { productId: id } }),
      this.prisma.productFeature.createMany({
        data: dto.features.map((f) => ({ productId: id, featureId: f.featureId, value: f.value })),
        skipDuplicates: true,
      }),
    ]);
    return this.getVisible(user, id);
  }

  async setMedia(user: AuthUser, id: string, dto: SetProductMediaDto) {
    await this.getEditable(user, id);
    const ids = [...new Set(dto.mediaIds)];
    const found = await this.prisma.media.count({ where: { id: { in: ids }, sellerId: user.sellerId!, uploaded: true } });
    if (found !== ids.length) throw new BadRequestException('Unknown or unconfirmed media in list');
    await this.prisma.$transaction([
      this.prisma.productMedia.deleteMany({ where: { productId: id } }),
      this.prisma.productMedia.createMany({ data: ids.map((mediaId, position) => ({ productId: id, mediaId, position })) }),
    ]);
    return this.getVisible(user, id);
  }

  // ---------- options ----------

  /**
   * Replaces the option set. Options and values that keep their name keep their ids.
   * SKUs that used a removed value, or no longer match the option count, are deleted.
   * Safe because only draft/rejected products are editable and stock exists only after approval.
   */
  async setOptions(user: AuthUser, id: string, dto: SetOptionsDto) {
    const product = await this.getEditable(user, id);
    const names = dto.options.map((o) => o.name.trim().toLowerCase());
    if (new Set(names).size !== names.length) throw new BadRequestException('Option names must be unique');
    for (const o of dto.options) {
      const vals = o.values.map((v) => v.trim().toLowerCase());
      if (vals.some((v) => !v) || new Set(vals).size !== vals.length) {
        throw new BadRequestException(`Option "${o.name}" has empty or duplicate values`);
      }
    }

    // Use the library's spelling. Anything new becomes a request for the team to approve.
    const resolved = await this.optionLibrary.resolve(user.sellerId!, dto.options.map((o) => ({ name: o.name.trim(), values: o.values.map((v) => v.trim()) })));
    dto = { options: resolved } as SetOptionsDto;

    await this.prisma.$transaction(async (tx) => {
      const keepOptionIds = new Set<string>();
      const keepValueIds = new Set<string>();
      const plan: { name: string; position: number; values: string[]; existingId?: string }[] = dto.options.map((o, position) => ({
        name: o.name.trim(),
        position,
        values: o.values.map((v) => v.trim()),
        existingId: product.options.find((e) => e.name.toLowerCase() === o.name.trim().toLowerCase())?.id,
      }));
      plan.forEach((p) => p.existingId && keepOptionIds.add(p.existingId));
      for (const p of plan) {
        const existing = product.options.find((e) => e.id === p.existingId);
        existing?.values.forEach((v) => p.values.some((x) => x.toLowerCase() === v.value.toLowerCase()) && keepValueIds.add(v.id));
      }

      // 1. Remove SKUs built on values that are going away, then the values and options themselves.
      const removedValueIds = product.options.flatMap((o) => o.values).filter((v) => !keepValueIds.has(v.id)).map((v) => v.id);
      if (removedValueIds.length) {
        await tx.sku.deleteMany({ where: { productId: id, values: { some: { optionValueId: { in: removedValueIds } } } } });
        await tx.productOptionValue.deleteMany({ where: { id: { in: removedValueIds } } });
      }
      await tx.productOption.deleteMany({ where: { productId: id, id: { notIn: [...keepOptionIds] } } });

      // 2. Create or update what remains.
      for (const p of plan) {
        const optionId = p.existingId
          ? (await tx.productOption.update({ where: { id: p.existingId }, data: { name: p.name, position: p.position } })).id
          : (await tx.productOption.create({ data: { productId: id, name: p.name, position: p.position } })).id;
        const existingVals = product.options.find((e) => e.id === p.existingId)?.values ?? [];
        for (const [position, value] of p.values.entries()) {
          const ev = existingVals.find((v) => v.value.toLowerCase() === value.toLowerCase());
          if (ev) await tx.productOptionValue.update({ where: { id: ev.id }, data: { value, position } });
          else await tx.productOptionValue.create({ data: { optionId, value, position } });
        }
      }

      // 3. Any SKU that no longer has exactly one value per option is stale.
      const skus = await tx.sku.findMany({ where: { productId: id }, include: { _count: { select: { values: true } } } });
      const stale = skus.filter((s) => s._count.values !== plan.length).map((s) => s.id);
      if (stale.length) await tx.sku.deleteMany({ where: { id: { in: stale } } });
    });
    return this.getVisible(user, id);
  }

  // ---------- SKUs ----------

  /** Creates the missing SKUs for every option combination. Existing SKUs are never touched. */
  async generateSkus(user: AuthUser, id: string, dto: GenerateSkusDto) {
    const product = await this.getEditable(user, id);
    const combos = cartesian(product.options.map((o) => o.values.map((v) => v.id)));
    if (combos.length > MAX_COMBINATIONS) {
      throw new BadRequestException(`That would create ${combos.length} variations. The maximum per product is ${MAX_COMBINATIONS}.`);
    }
    const have = new Set(product.skus.map((s) => comboKey(s.values.map((v) => v.optionValueId))));
    const missing = combos.filter((c) => !have.has(comboKey(c)));
    if (!missing.length) return this.getVisible(user, id);

    const valueLabel = new Map(product.options.flatMap((o) => o.values).map((v) => [v.id, slugify(v.value)]));
    const prefix = slugify(dto.codePrefix ?? product.name).slice(0, 30);
    const wanted = missing.map((c) => [prefix, ...c.map((vid) => valueLabel.get(vid))].join('-').toUpperCase());
    const taken = new Set(
      (await this.prisma.sku.findMany({ where: { code: { in: wanted.flatMap((w) => [w]) } }, select: { code: true } })).map((s) => s.code),
    );

    const used = new Set<string>();
    const codes = wanted.map((base) => {
      let code = base;
      for (let i = 2; taken.has(code) || used.has(code); i++) code = `${base}-${i}`;
      used.add(code);
      return code;
    });
    // A suffixed code could still collide with an unseen row; re-check and let the DB constraint be the last guard.
    const clash = await this.prisma.sku.findMany({ where: { code: { in: codes } }, select: { code: true } });
    if (clash.length) throw new ConflictException('SKU code clash, try a different code prefix');

    await this.prisma.$transaction(
      missing.map((combo, i) =>
        this.prisma.sku.create({
          data: {
            productId: id,
            code: codes[i],
            priceMinor: dto.priceMinor,
            values: { create: combo.map((optionValueId) => ({ optionValueId })) },
          },
        }),
      ),
    );
    return this.getVisible(user, id);
  }

  /** Adds one variation with a name chosen by the seller. Only for products without options, where there is nothing else to tell variations apart. */
  async addSku(user: AuthUser, id: string, dto: AddSkuDto) {
    const product = await this.getEditable(user, id);
    if (product.options.length) throw new BadRequestException('This product uses options. Generate its variations and name them in the table instead.');
    if (product.skus.length >= MAX_COMBINATIONS) throw new BadRequestException(`The maximum per product is ${MAX_COMBINATIONS} variations.`);
    const base = (dto.code?.trim() || `${slugify(product.name).slice(0, 30)}-${slugify(dto.name)}`).toUpperCase();
    let code = base;
    for (let i = 2; await this.prisma.sku.findUnique({ where: { code } }); i++) code = `${base}-${i}`;
    await this.prisma.sku.create({ data: { productId: id, code, name: dto.name.trim(), priceMinor: dto.priceMinor } });
    return this.getVisible(user, id);
  }

  async updateSku(user: AuthUser, id: string, skuId: string, dto: UpdateSkuDto) {
    await this.getEditable(user, id);
    const sku = await this.prisma.sku.findFirst({ where: { id: skuId, productId: id } });
    if (!sku) throw new NotFoundException('SKU not found');
    if (dto.code && dto.code !== sku.code && (await this.prisma.sku.findUnique({ where: { code: dto.code } }))) {
      throw new ConflictException('SKU code already in use');
    }
    const { name, ...rest } = dto;
    return this.prisma.sku.update({ where: { id: skuId }, data: { ...rest, ...(name !== undefined ? { name: name.trim() || null } : {}) } });
  }

  async deleteProduct(user: AuthUser, id: string) {
    await this.getEditable(user, id);
    await this.prisma.product.delete({ where: { id } });
  }
}
