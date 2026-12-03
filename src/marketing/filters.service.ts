import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FilterDto, UpdateFilterDto } from './dto/marketing.dto';
import { priceBands } from './marketing.rules';

/** Filters that shoppers will use to narrow a category. Values come from approved products. */
@Injectable()
export class FiltersService {
  constructor(private prisma: PrismaService) {}

  async list() {
    const rows = await this.prisma.productFilter.findMany({ orderBy: [{ position: 'asc' }, { name: 'asc' }], include: { feature: { select: { name: true } }, category: { select: { name: true } } } });
    return rows.map(({ feature, category, ...f }) => ({ ...f, featureName: feature?.name ?? null, categoryName: category?.name ?? null }));
  }

  async create(dto: FilterDto) {
    if (dto.kind === 'FEATURE') {
      if (!dto.featureId) throw new BadRequestException('Choose which feature this filter uses');
      if (!(await this.prisma.feature.findUnique({ where: { id: dto.featureId } }))) throw new BadRequestException('Unknown feature');
    }
    if (dto.kind === 'OPTION' && !dto.optionName?.trim()) throw new BadRequestException('Choose which option (such as Colour) this filter uses');
    if (dto.categoryId && !(await this.prisma.category.findUnique({ where: { id: dto.categoryId } }))) throw new BadRequestException('Unknown category');
    return this.prisma.productFilter.create({ data: {
      name: dto.name.trim(), kind: dto.kind, position: dto.position ?? 0, categoryId: dto.categoryId,
      featureId: dto.kind === 'FEATURE' ? dto.featureId : null, optionName: dto.kind === 'OPTION' ? dto.optionName!.trim() : null,
    } });
  }

  async update(id: string, dto: UpdateFilterDto) {
    await this.get(id);
    if (dto.categoryId && !(await this.prisma.category.findUnique({ where: { id: dto.categoryId } }))) throw new BadRequestException('Unknown category');
    return this.prisma.productFilter.update({ where: { id }, data: { ...dto, ...(dto.name ? { name: dto.name.trim() } : {}) } });
  }

  async get(id: string) {
    const f = await this.prisma.productFilter.findUnique({ where: { id } });
    if (!f) throw new NotFoundException('Filter not found');
    return f;
  }

  async remove(id: string) {
    await this.get(id);
    await this.prisma.productFilter.delete({ where: { id } });
  }

  /** What shoppers would see: each choice and how many approved products match it. */
  async values(id: string) {
    const f = await this.get(id);
    return this.valuesFor(f, f.categoryId ? [f.categoryId] : null);
  }

  /** The same, for a chosen set of categories (a shop page and everything below it). Live products only. */
  async valuesFor(f: { kind: string; featureId: string | null; optionName: string | null }, categoryIds: string[] | null) {
    const productWhere = { status: { in: ['APPROVED' as const, 'PENDING_REVISION' as const] }, ...(categoryIds ? { categoryId: { in: categoryIds } } : {}) };
    if (f.kind === 'FEATURE') {
      const rows = await this.prisma.productFeature.findMany({ where: { featureId: f.featureId!, value: { not: null }, product: productWhere }, select: { value: true, productId: true } });
      return { kind: f.kind, choices: tally(rows.map((r) => [r.value!.trim(), r.productId])) };
    }
    if (f.kind === 'OPTION') {
      const rows = await this.prisma.productOptionValue.findMany({ where: { option: { name: { equals: f.optionName!, mode: 'insensitive' }, product: productWhere } }, select: { value: true, option: { select: { productId: true } } } });
      return { kind: f.kind, choices: tally(rows.map((r) => [r.value.trim(), r.option.productId])) };
    }
    const skus = await this.prisma.sku.findMany({ where: { isActive: true, product: productWhere }, select: { priceMinor: true, productId: true } });
    if (f.kind === 'PRICE') {
      if (!skus.length) return { kind: f.kind, bands: [] };
      const prices = skus.map((s) => s.priceMinor);
      const bands = priceBands(Math.min(...prices), Math.max(...prices)).map((b) => ({ ...b, products: new Set(skus.filter((s) => s.priceMinor >= b.fromMinor && s.priceMinor < b.toMinor).map((s) => s.productId)).size }));
      return { kind: f.kind, bands };
    }
    const stock = await this.prisma.stockLevel.findMany({ where: { sku: { product: productWhere } }, select: { onHand: true, reserved: true, sku: { select: { productId: true } } } });
    const per = new Map<string, number>();
    for (const r of stock) per.set(r.sku.productId, (per.get(r.sku.productId) ?? 0) + r.onHand - r.reserved);
    const all = await this.prisma.product.count({ where: productWhere });
    const inStock = [...per.values()].filter((n) => n > 0).length;
    return { kind: f.kind, choices: [{ value: 'In stock', products: inStock }, { value: 'Out of stock', products: Math.max(0, all - inStock) }] };
  }
}

/** Counts distinct products per value, case-insensitive, most used first. */
function tally(pairs: (string | undefined)[][]) {
  const m = new Map<string, { value: string; ids: Set<string> }>();
  for (const [v, pid] of pairs) {
    if (!v) continue;
    const k = v.toLowerCase();
    const e = m.get(k) ?? { value: v, ids: new Set<string>() };
    e.ids.add(pid as string); m.set(k, e);
  }
  return [...m.values()].map((e) => ({ value: e.value, products: e.ids.size })).sort((a, b) => b.products - a.products || a.value.localeCompare(b.value));
}
