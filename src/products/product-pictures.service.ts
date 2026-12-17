import { Injectable } from '@nestjs/common';
import { AuthUser } from '../common/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { FileVerdict, MAX_PICTURES_PER_PRODUCT, judgeNames, mergeGallery } from './product-code.rules';

/** Pictures can be attached while a product is a draft, was rejected, or waits for its first review (the imported case). */
const PICTURE_STATUSES = ['DRAFT', 'REJECTED', 'PENDING'];

export interface PictureCheck {
  filename: string;
  ok: boolean;
  code?: string;
  position?: number;
  productId?: string;
  productName?: string;
  problem?: string;
}

/**
 * Attaches pictures to products by the product code in the file name: imageName_productCode_position.jpg
 * The page asks `check` before uploading anything, then uploads the good files, then calls `assign`.
 */
@Injectable()
export class ProductPicturesService {
  constructor(private prisma: PrismaService) {}

  private async productsByCode(sellerId: string, codes: string[]) {
    const unique = [...new Set(codes)];
    if (!unique.length) return new Map<string, { id: string; name: string; status: string }>();
    const rows = await this.prisma.product.findMany({ where: { sellerId, code: { in: unique } }, select: { id: true, code: true, name: true, status: true } });
    return new Map(rows.map((r) => [r.code, r]));
  }

  private statusProblem(code: string, status: string) {
    return status === 'APPROVED' || status === 'PENDING_REVISION'
      ? `${code} is already live. Pictures of live products cannot be changed in bulk.`
      : undefined;
  }

  /** Says, for each file name, which product it will go to, or why it will not. Nothing is saved. */
  async check(user: AuthUser, filenames: string[]): Promise<{ files: PictureCheck[]; okCount: number }> {
    const verdicts = judgeNames(filenames.map((filename, i) => ({ key: String(i), filename })));
    const products = await this.productsByCode(user.sellerId!, verdicts.filter((v) => v.code).map((v) => v.code!));
    const files = verdicts.map((v) => this.describe(v, products));
    return { files, okCount: files.filter((f) => f.ok).length };
  }

  private describe(v: FileVerdict, products: Map<string, { id: string; name: string; status: string }>): PictureCheck {
    const base = { filename: v.filename, code: v.code, position: v.position };
    if (v.problem) return { ...base, ok: false, problem: v.problem };
    const p = products.get(v.code!);
    if (!p) return { ...base, ok: false, problem: `No product of yours has the code ${v.code}.` };
    const bad = this.statusProblem(v.code!, p.status);
    if (bad) return { ...base, ok: false, productId: p.id, productName: p.name, problem: bad };
    return { ...base, ok: true, productId: p.id, productName: p.name };
  }

  /** Attaches uploaded pictures to their products. Whatever cannot be placed is reported, the rest is saved. */
  async assign(user: AuthUser, mediaIds: string[]) {
    const ids = [...new Set(mediaIds)];
    const media = await this.prisma.media.findMany({
      where: { id: { in: ids }, sellerId: user.sellerId!, uploaded: true, kind: 'IMAGE' },
      select: { id: true, filename: true },
    });
    const problems: { filename: string; problem: string }[] = [];
    const known = new Set(media.map((m) => m.id));
    for (const id of ids) if (!known.has(id)) problems.push({ filename: id, problem: 'This upload was not found or is not finished.' });

    const verdicts = judgeNames(media.map((m) => ({ key: m.id, filename: m.filename ?? '' })));
    const products = await this.productsByCode(user.sellerId!, verdicts.filter((v) => v.code).map((v) => v.code!));

    const byProduct = new Map<string, { code: string; name: string; pics: { position: number; mediaId: string; filename: string }[] }>();
    for (const v of verdicts) {
      const c = this.describe(v, products);
      if (!c.ok) { problems.push({ filename: v.filename, problem: c.problem! }); continue; }
      const entry = byProduct.get(c.productId!) ?? { code: v.code!, name: c.productName!, pics: [] };
      entry.pics.push({ position: v.position!, mediaId: v.key, filename: v.filename });
      byProduct.set(c.productId!, entry);
    }

    const attached: { productId: string; code: string; productName: string; added: number; total: number }[] = [];
    for (const [productId, e] of byProduct) {
      const result = await this.prisma.$transaction(async (tx) => {
        // Look again inside the transaction: the product may have been approved or changed since the check.
        const fresh = await tx.product.findUnique({ where: { id: productId }, select: { status: true } });
        if (!fresh || !PICTURE_STATUSES.includes(fresh.status)) return 'status' as const;
        const current = await tx.productMedia.findMany({ where: { productId }, orderBy: { position: 'asc' }, select: { mediaId: true } });
        const merged = mergeGallery(current.map((c) => c.mediaId), e.pics.map(({ position, mediaId }) => ({ position, mediaId })));
        if (!merged) return 'full' as const;
        await tx.productMedia.deleteMany({ where: { productId } });
        await tx.productMedia.createMany({ data: merged.gallery.map((mediaId, position) => ({ productId, mediaId, position })) });
        return merged.gallery.length;
      });
      if (result === 'status') for (const f of e.pics) problems.push({ filename: f.filename, problem: `${e.code} is no longer open for picture changes.` });
      else if (result === 'full') for (const f of e.pics) problems.push({ filename: f.filename, problem: `${e.code} would have more than ${MAX_PICTURES_PER_PRODUCT} pictures.` });
      else attached.push({ productId, code: e.code, productName: e.name, added: e.pics.length, total: result });
    }
    attached.sort((a, b) => a.code.localeCompare(b.code));
    return { attached, problems };
  }
}
