import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { AuthUser } from '../common/current-user.decorator';
import { PrismaService } from '../prisma/prisma.service';
import { UploadUrlDto } from './dto/media.dto';
import { SNIFF_BYTES, uploadBytesProblem } from './image-sniff';
import { ALLOWED, baseName, checkUpload } from './media.rules';
import { StorageService } from './storage.service';

@Injectable()
export class MediaService {
  constructor(private prisma: PrismaService, private storage: StorageService) {}

  /** Step 1: reserve a media row and hand back a short-lived URL the browser uploads to directly. */
  async createUpload(user: AuthUser, dto: UploadUrlDto) {
    const problem = checkUpload(dto.mimeType, dto.sizeBytes);
    if (problem) throw new BadRequestException(problem);
    const ext = (dto.filename.split('.').pop() ?? '').replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase();
    // Originals are never overwritten: every upload gets its own key.
    // Staff uploads (banner pictures) belong to no seller, so they are kept apart.
    const owner = user.sellerId ?? null;
    const storageKey = `${owner ? `sellers/${owner}` : 'house'}/original/${randomUUID()}${ext ? `.${ext}` : ''}`;
    const media = await this.prisma.media.create({
      data: { sellerId: owner, kind: ALLOWED[dto.mimeType].kind, storageKey, mimeType: dto.mimeType, sizeBytes: dto.sizeBytes, filename: baseName(dto.filename) },
    });
    const target = await this.storage.presignUpload(storageKey, dto.mimeType, dto.sizeBytes);
    return { id: media.id, uploadUrl: target.url, method: target.method, headers: target.headers, expiresInSeconds: 600 };
  }

  /**
   * Stores a picture the server itself fetched (for example from a Shopify store) as one of the seller's pictures.
   * The bytes are checked the same way an upload is: allowed type, size, and the first bytes must be a real picture.
   */
  async storeFromServer(sellerId: string, filename: string, mimeType: string, bytes: Buffer) {
    const problem = checkUpload(mimeType, bytes.length) ?? (ALLOWED[mimeType]?.kind === 'IMAGE' ? uploadBytesProblem(mimeType, bytes.subarray(0, SNIFF_BYTES)) : 'Only pictures can be fetched');
    if (problem) throw new BadRequestException(problem);
    const ext = filename.split('.').pop()?.replace(/[^a-z0-9]/gi, '').slice(0, 8).toLowerCase();
    const storageKey = `sellers/${sellerId}/original/${randomUUID()}${ext ? `.${ext}` : ''}`;
    const target = await this.storage.presignUpload(storageKey, mimeType, bytes.length);
    const res = await fetch(target.url, { method: target.method, headers: target.headers, body: new Uint8Array(bytes) });
    if (!res.ok) throw new BadRequestException(`Storing the picture failed (${res.status})`);
    return this.prisma.media.create({
      data: { sellerId, kind: ALLOWED[mimeType].kind, storageKey, mimeType, sizeBytes: bytes.length, uploaded: true, filename: baseName(filename) },
    });
  }

  /**
   * Step 2: after uploading, the client confirms. We check the file really arrived at the declared size,
   * and that its first bytes are a picture of the type the uploader said. The browser decides the type
   * when it asks for the link, and anyone can write anything there, so the bytes are what we trust.
   */
  async confirm(user: AuthUser, id: string) {
    const media = await this.getOwned(user, id);
    const size = await this.storage.objectSize(media.storageKey);
    if (size === null) throw new BadRequestException('File has not been uploaded yet');
    if (size !== media.sizeBytes) throw new BadRequestException('Uploaded file size does not match what was declared');
    const head = await this.storage.readHead(media.storageKey, SNIFF_BYTES);
    if (head) {
      const problem = uploadBytesProblem(media.mimeType, head);
      if (problem) {
        // Not a picture, so it does not stay on the server waiting to be served to someone.
        await this.storage.remove(media.storageKey).catch(() => undefined);
        await this.prisma.media.delete({ where: { id } }).catch(() => undefined);
        throw new BadRequestException(problem);
      }
    }
    return this.prisma.media.update({ where: { id }, data: { uploaded: true } });
  }

  async downloadUrl(user: AuthUser, id: string) {
    const media = await this.getOwned(user, id);
    if (!media.uploaded) throw new NotFoundException('Media not found');
    return { url: await this.storage.presignDownload(media.storageKey) };
  }

  /** A picture anyone may see: only files used by a live product, a live seller's logo or share image. */
  async publicDownloadUrl(id: string) {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media || !media.uploaded) throw new NotFoundException('Picture not found');
    const live = { status: { in: ['APPROVED' as const, 'PENDING_REVISION' as const] }, seller: { status: 'APPROVED' as const } };
    const [onProduct, onSeller, asShare, onBanner, onPage] = await Promise.all([
      this.prisma.productMedia.count({ where: { mediaId: id, product: live } }),
      this.prisma.seller.count({ where: { OR: [{ logoMediaId: id }, { bannerMediaId: id }, { shareImageMediaId: id }], status: 'APPROVED' } }),
      this.prisma.product.count({ where: { shareImageMediaId: id, ...live } }),
      this.prisma.banner.count({ where: { mediaId: id, isActive: true } }),
      // A picture used in the text of a page block, such as a marketplace logo on the become-a-seller page.
      this.prisma.$queryRaw<{ n: number }[]>`SELECT 1 AS n FROM "SiteBlock" WHERE "isActive" = true AND config::text LIKE ${'%' + id + '%'} LIMIT 1`,
    ]);
    if (!onProduct && !onSeller && !asShare && !onBanner && !(onPage as unknown[]).length) throw new NotFoundException('Picture not found');
    return { url: await this.storage.presignDownload(media.storageKey) };
  }

  /**
   * A picture the marketing team may look at while making a banner: one of the house uploads, or one
   * already on a banner. It never reaches into a seller's own files.
   */
  async houseDownloadUrl(id: string) {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media || !media.uploaded) throw new NotFoundException('Picture not found');
    const onBanner = media.sellerId === null ? 1 : await this.prisma.banner.count({ where: { mediaId: id } });
    if (!onBanner) throw new NotFoundException('Picture not found');
    return { url: await this.storage.presignDownload(media.storageKey) };
  }

  list(user: AuthUser) {
    return this.prisma.media.findMany({ where: { sellerId: user.sellerId!, uploaded: true }, orderBy: { createdAt: 'desc' } });
  }

  private async getOwned(user: AuthUser, id: string) {
    const media = await this.prisma.media.findUnique({ where: { id } });
    if (!media || (user.role !== 'ADMIN' && media.sellerId !== user.sellerId)) throw new NotFoundException('Media not found');
    return media;
  }
}
