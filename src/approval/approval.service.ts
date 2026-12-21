import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ApprovalAction, Prisma } from '@prisma/client';
import { AuthUser } from '../common/current-user.decorator';
import { NotificationsService } from '../notifications/notifications.service';
import { OptionsService } from '../options/options.service';
import { LimitsService } from '../packages/limits.service';
import { PrismaService } from '../prisma/prisma.service';
import { CreateRevisionDto } from './dto/approval.dto';
import { missingFields } from '../sellers/profile.rules';
import { Transition, nextStatus } from './transitions';

type Tx = Prisma.TransactionClient;

/** Everything a reviewer needs to judge a product, not just the title and price. */
const REVIEW_DETAIL = {
  options: { include: { values: { orderBy: { position: 'asc' as const } } }, orderBy: { position: 'asc' as const } },
  skus: { include: { values: { include: { optionValue: { include: { option: true } } } } }, orderBy: { code: 'asc' as const } },
  features: { include: { feature: true } },
  media: { include: { media: true }, orderBy: { position: 'asc' as const } },
};

@Injectable()
export class ApprovalService {
  constructor(private prisma: PrismaService, private limits: LimitsService, private optionLibrary: OptionsService, private notifications: NotificationsService) {}

  private async getVisible(user: AuthUser, id: string) {
    const p = await this.prisma.product.findUnique({ where: { id }, include: { skus: true } });
    if (!p || (user.role !== 'ADMIN' && p.sellerId !== user.sellerId)) throw new NotFoundException('Product not found');
    return p;
  }

  /**
   * Moves a product between statuses atomically and writes the history row.
   * The status check is part of the UPDATE, so two admins cannot both act on the same product.
   */
  private async transition(
    tx: Tx, productId: string, action: Transition, event: ApprovalAction, actorId: string,
    from: string, extra: Prisma.ProductUncheckedUpdateManyInput = {}, reason?: string,
  ) {
    const to = nextStatus(from as never, action);
    if (!to) throw new ConflictException(`Cannot ${action.toLowerCase().replace('_', ' ')} a product that is ${from}`);
    const res = await tx.product.updateMany({ where: { id: productId, status: from as never }, data: { status: to, ...extra } });
    if (res.count === 0) throw new ConflictException('Product was changed by someone else. Reload and try again.');
    await tx.approvalEvent.create({ data: { productId, action: event, actorId, reason } });
  }

  // ---------- seller ----------

  /** Draft or rejected -> pending. Checks the product is complete and the seller has room in their package. */
  async submit(user: AuthUser, productId: string) {
    const p = await this.getVisible(user, productId);
    const seller = await this.prisma.seller.findUnique({ where: { id: p.sellerId } });
    if (seller?.status !== 'APPROVED') throw new ForbiddenException('Your seller account must be approved first');
    const profile = await this.prisma.sellerProfile.findUnique({ where: { sellerId: p.sellerId } });
    const missing = missingFields(profile);
    if (missing.length) {
      const shown = missing.slice(0, 4).join(', ') + (missing.length > 4 ? ` and ${missing.length - 4} more` : '');
      throw new BadRequestException(`Complete your store profile before submitting products. Still missing: ${shown}`);
    }
    const options = await this.prisma.productOption.findMany({ where: { productId }, include: { values: true } });
    const waiting = await this.optionLibrary.unapproved(p.sellerId, options.map((o) => ({ name: o.name, values: o.values.map((v) => v.value) })));
    if (waiting.length) throw new BadRequestException(`Waiting for the team to approve: ${waiting.join('; ')}. You can submit once they are approved.`);
    if (!p.skus.length) throw new BadRequestException('Add at least one variation (SKU) before submitting');
    if (p.skus.some((s) => s.priceMinor <= 0)) throw new BadRequestException('Every SKU needs a price above zero');

    await this.limits.assertCanAdd(p.sellerId, 1, p.skus.length);
    const event: ApprovalAction = p.status === 'REJECTED' ? 'RESUBMIT' : 'SUBMIT';
    await this.prisma.$transaction((tx) => this.transition(tx, productId, 'SUBMIT', event, user.id, p.status));
    return this.prisma.product.findUnique({ where: { id: productId } });
  }

  /** Proposes changes to an approved product. The live version stays untouched until an Admin approves. */
  async createRevision(user: AuthUser, productId: string, dto: CreateRevisionDto) {
    const p = await this.getVisible(user, productId);
    if (!dto.name && dto.description === undefined && !dto.categoryId && !dto.skus?.length) {
      throw new BadRequestException('No changes provided');
    }
    if (dto.categoryId) {
      const c = await this.prisma.category.findUnique({ where: { id: dto.categoryId } });
      if (!c || !c.isActive) throw new BadRequestException('Category not found or inactive');
    }
    const own = new Set(p.skus.map((s) => s.id));
    if (dto.skus?.some((s) => !own.has(s.skuId))) throw new BadRequestException('A SKU does not belong to this product');

    return this.prisma.$transaction(async (tx) => {
      await this.transition(tx, productId, 'REVISION_SUBMIT', 'REVISION_SUBMIT', user.id, p.status);
      return tx.productRevision.create({ data: { productId, changes: dto as unknown as Prisma.InputJsonValue } });
    });
  }

  listRevisions(user: AuthUser, productId: string) {
    return this.getVisible(user, productId).then(() =>
      this.prisma.productRevision.findMany({ where: { productId }, orderBy: { createdAt: 'desc' } }),
    );
  }

  async history(user: AuthUser, productId: string) {
    await this.getVisible(user, productId);
    return this.prisma.approvalEvent.findMany({ where: { productId }, orderBy: { createdAt: 'asc' } });
  }

  // ---------- admin ----------

  async queue(page = 1, pageSize = 20) {
    const [products, revisions] = await Promise.all([
      this.prisma.product.findMany({
        where: { status: 'PENDING' }, orderBy: [{ seller: { name: 'asc' } }, { updatedAt: 'asc' }], skip: (page - 1) * pageSize, take: pageSize,
        include: { seller: true, category: true, ...REVIEW_DETAIL },
      }),
      this.prisma.productRevision.findMany({
        where: { status: 'PENDING' }, orderBy: [{ product: { seller: { name: 'asc' } } }, { createdAt: 'asc' }], skip: (page - 1) * pageSize, take: pageSize,
        include: { product: { include: { seller: true, category: true, ...REVIEW_DETAIL } } },
      }),
    ]);
    return { products, revisions, page, pageSize };
  }

  async approve(admin: AuthUser, productId: string, notify = true) {
    const p = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!p) throw new NotFoundException('Product not found');
    // receivable: only approved products can be received into stock (used by inventory, area 1D).
    await this.prisma.$transaction((tx) => this.transition(tx, productId, 'APPROVE', 'APPROVE', admin.id, p.status, { receivable: true }));
    if (notify) await this.notifications.notify(p.sellerId, { kind: 'PRODUCT_APPROVED', title: `"${p.name}" was approved`, body: 'It can now be sold and received into stock.', link: `/seller/products/${p.id}` });
    return this.prisma.product.findUnique({ where: { id: productId } });
  }

  async reject(admin: AuthUser, productId: string, reason: string, notify = true) {
    const p = await this.prisma.product.findUnique({ where: { id: productId } });
    if (!p) throw new NotFoundException('Product not found');
    await this.prisma.$transaction((tx) => this.transition(tx, productId, 'REJECT', 'REJECT', admin.id, p.status, {}, reason));
    if (notify) await this.notifications.notify(p.sellerId, { kind: 'PRODUCT_REJECTED', title: `"${p.name}" was not approved`, body: reason, link: `/seller/products/${p.id}` });
    return this.prisma.product.findUnique({ where: { id: productId } });
  }

  /** Applies the proposed changes and puts the product back to APPROVED, all in one transaction. */
  /**
   * Approves many at once. Each one is decided on its own, so one that cannot be approved (already decided,
   * seller's profile incomplete, package limit) is reported and the rest still go through.
   * Each seller gets one notification for the batch instead of one per product.
   */
  async bulkApprove(admin: AuthUser, productIds: string[], revisionIds: string[]) {
    const approved = { products: 0, revisions: 0 };
    const failed: { id: string; name: string; kind: 'product' | 'revision'; reason: string }[] = [];
    const perSeller = new Map<string, { products: number; revisions: number }>();
    const bump = (sellerId: string, k: 'products' | 'revisions') => {
      const e = perSeller.get(sellerId) ?? { products: 0, revisions: 0 }; e[k]++; perSeller.set(sellerId, e);
    };
    const reason = (e: unknown) => (e instanceof Error ? e.message : 'Could not be approved');

    for (const id of [...new Set(productIds)]) {
      const p = await this.prisma.product.findUnique({ where: { id }, select: { name: true, sellerId: true } });
      try { await this.approve(admin, id, false); approved.products++; bump(p!.sellerId, 'products'); }
      catch (e) { failed.push({ id, name: p?.name ?? id, kind: 'product', reason: reason(e) }); }
    }
    for (const id of [...new Set(revisionIds)]) {
      const r = await this.prisma.productRevision.findUnique({ where: { id }, select: { product: { select: { name: true, sellerId: true } } } });
      try { await this.approveRevision(admin, id, false); approved.revisions++; bump(r!.product.sellerId, 'revisions'); }
      catch (e) { failed.push({ id, name: r?.product.name ?? id, kind: 'revision', reason: reason(e) }); }
    }
    for (const [sellerId, n] of perSeller) {
      const parts = [n.products && `${n.products} new product${n.products === 1 ? '' : 's'} approved`, n.revisions && `${n.revisions} change${n.revisions === 1 ? '' : 's'} approved`].filter(Boolean);
      await this.notifications.notify(sellerId, { kind: 'PRODUCTS_APPROVED', title: parts.join(', '), body: 'Approved products can now be sold and received into stock.', link: '/seller/products' });
    }
    return { approved, failed };
  }

  /**
   * Rejects many with one reason. Each is decided on its own (one already decided is reported, the rest still go),
   * and each seller gets one notification carrying the reason.
   */
  async bulkReject(admin: AuthUser, productIds: string[], revisionIds: string[], reason: string) {
    const rejected = { products: 0, revisions: 0 };
    const failed: { id: string; name: string; kind: 'product' | 'revision'; reason: string }[] = [];
    const perSeller = new Map<string, { products: number; revisions: number }>();
    const bump = (sellerId: string, k: 'products' | 'revisions') => { const e = perSeller.get(sellerId) ?? { products: 0, revisions: 0 }; e[k]++; perSeller.set(sellerId, e); };
    const why = (e: unknown) => (e instanceof Error ? e.message : 'Could not be rejected');
    for (const id of [...new Set(productIds)]) {
      const p = await this.prisma.product.findUnique({ where: { id }, select: { name: true, sellerId: true } });
      try { await this.reject(admin, id, reason, false); rejected.products++; bump(p!.sellerId, 'products'); }
      catch (e) { failed.push({ id, name: p?.name ?? id, kind: 'product', reason: why(e) }); }
    }
    for (const id of [...new Set(revisionIds)]) {
      const r = await this.prisma.productRevision.findUnique({ where: { id }, select: { product: { select: { name: true, sellerId: true } } } });
      try { await this.rejectRevision(admin, id, reason, false); rejected.revisions++; bump(r!.product.sellerId, 'revisions'); }
      catch (e) { failed.push({ id, name: r?.product.name ?? id, kind: 'revision', reason: why(e) }); }
    }
    for (const [sellerId, n] of perSeller) {
      const parts = [n.products && `${n.products} new product${n.products === 1 ? '' : 's'} not approved`, n.revisions && `${n.revisions} change${n.revisions === 1 ? '' : 's'} not approved`].filter(Boolean);
      await this.notifications.notify(sellerId, { kind: 'PRODUCTS_REJECTED', title: parts.join(', '), body: reason, link: '/seller/products' });
    }
    return { rejected, failed };
  }

  async approveRevision(admin: AuthUser, revisionId: string, notify = true) {
    const rev = await this.prisma.productRevision.findUnique({ where: { id: revisionId }, include: { product: true } });
    if (!rev) throw new NotFoundException('Revision not found');
    if (rev.status !== 'PENDING') throw new ConflictException('Revision already decided');
    const c = rev.changes as unknown as CreateRevisionDto;

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.productRevision.updateMany({ where: { id: revisionId, status: 'PENDING' }, data: { status: 'APPLIED' } });
      if (claimed.count === 0) throw new ConflictException('Revision already decided');

      await this.transition(tx, rev.productId, 'REVISION_APPROVE', 'REVISION_APPROVE', admin.id, rev.product.status, {
        ...(c.name ? { name: c.name } : {}),
        ...(c.description !== undefined ? { description: c.description } : {}),
        ...(c.categoryId ? { categoryId: c.categoryId } : {}),
      });
      for (const s of c.skus ?? []) {
        await tx.sku.updateMany({ where: { id: s.skuId, productId: rev.productId }, data: { priceMinor: s.priceMinor, isActive: s.isActive, ...(s.name !== undefined ? { name: s.name.trim() || null } : {}) } });
      }
    });
    if (notify) await this.notifications.notify(rev.product.sellerId, { kind: 'EDIT_APPROVED', title: `Your changes to "${rev.product.name}" are live`, link: `/seller/products/${rev.productId}` });
    return this.prisma.product.findUnique({ where: { id: rev.productId } });
  }

  async rejectRevision(admin: AuthUser, revisionId: string, reason: string, notify = true) {
    const rev = await this.prisma.productRevision.findUnique({ where: { id: revisionId }, include: { product: true } });
    if (!rev) throw new NotFoundException('Revision not found');
    if (rev.status !== 'PENDING') throw new ConflictException('Revision already decided');

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.productRevision.updateMany({ where: { id: revisionId, status: 'PENDING' }, data: { status: 'REJECTED' } });
      if (claimed.count === 0) throw new ConflictException('Revision already decided');
      // The live product goes back to APPROVED, unchanged.
      await this.transition(tx, rev.productId, 'REVISION_REJECT', 'REVISION_REJECT', admin.id, rev.product.status, {}, reason);
    });
    if (notify) await this.notifications.notify(rev.product.sellerId, { kind: 'EDIT_REJECTED', title: `Your changes to "${rev.product.name}" were not approved`, body: reason, link: `/seller/products/${rev.productId}` });
    return this.prisma.product.findUnique({ where: { id: rev.productId } });
  }
}
