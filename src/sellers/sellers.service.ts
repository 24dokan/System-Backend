import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SellerStatus } from '@prisma/client';
import * as argon2 from 'argon2';
import { ConflictException } from '@nestjs/common';
import { slugify } from '../common/slugify';
import { CreateVendorDto } from './dto/create-vendor.dto';
import { newTemporaryPassword } from './vendor.rules';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionsService } from '../packages/subscriptions.service';

@Injectable()
export class SellersService {
  constructor(private prisma: PrismaService, private subscriptions: SubscriptionsService, private notifications: NotificationsService) {}

  list(status?: SellerStatus) {
    return this.prisma.seller.findMany({ where: { status }, orderBy: { createdAt: 'desc' }, include: { profile: { select: { completedAt: true } } } });
  }

  /**
   * An administrator opens a vendor account directly. The login's email counts as confirmed (the administrator vouches for it),
   * so none of the shopper-account and email steps apply. The password is made here and handed back once.
   */
  async createVendor(dto: CreateVendorDto) {
    const email = dto.email.toLowerCase().trim();
    if (await this.prisma.user.findUnique({ where: { email } })) throw new ConflictException('This email already has a login. Use another address or sign in with it.');
    const base = slugify(dto.brandName);
    let slug = base;
    for (let i = 2; await this.prisma.seller.findUnique({ where: { slug } }); i++) slug = `${base}-${i}`;
    const temporaryPassword = newTemporaryPassword();
    const [first, ...rest] = dto.ownerName.trim().split(/\s+/);
    const seller = await this.prisma.$transaction(async (tx) => {
      const s = await tx.seller.create({ data: { name: dto.brandName.trim(), slug } });
      await tx.sellerProfile.create({ data: { sellerId: s.id, contactFirstName: first, contactLastName: rest.join(' ') || null, contactEmail: email, contactPhone: dto.phone?.trim() || null } });
      await tx.user.create({ data: { email, name: dto.ownerName.trim(), passwordHash: await argon2.hash(temporaryPassword), role: 'SELLER', sellerId: s.id, emailVerifiedAt: new Date() } });
      return s;
    });
    if (dto.approve !== false) await this.setStatus(seller.id, 'APPROVED');
    return { sellerId: seller.id, name: seller.name, email, approved: dto.approve !== false, temporaryPassword };
  }

  /** Gives the store owner's login a new temporary password, shown once, and signs out their other sessions. */
  async resetOwnerPassword(sellerId: string) {
    const owner = await this.prisma.user.findFirst({ where: { sellerId, role: 'SELLER' }, orderBy: { createdAt: 'asc' }, select: { id: true, email: true } });
    if (!owner) throw new NotFoundException('This seller has no login');
    const temporaryPassword = newTemporaryPassword();
    await this.prisma.user.update({ where: { id: owner.id }, data: { passwordHash: await argon2.hash(temporaryPassword), tokenVersion: { increment: 1 } } });
    return { email: owner.email, temporaryPassword };
  }

  /** Names only, for pickers on warehouse and order forms. */
  options() {
    return this.prisma.seller.findMany({ where: { status: 'APPROVED' }, select: { id: true, name: true }, orderBy: { name: 'asc' } });
  }

  async get(id: string) {
    const seller = await this.prisma.seller.findUnique({ where: { id } });
    if (!seller) throw new NotFoundException('Seller not found');
    return seller;
  }

  /** A seller may only use its own uploaded pictures as logo or store banner. */
  async updateProfile(id: string, data: { name?: string; logoMediaId?: string; bannerMediaId?: string; about?: string }) {
    for (const mediaId of [data.logoMediaId, data.bannerMediaId]) {
      if (mediaId && !(await this.prisma.media.findFirst({ where: { id: mediaId, sellerId: id, uploaded: true, kind: 'IMAGE' }, select: { id: true } }))) throw new BadRequestException('Choose a picture you have uploaded');
    }
    return this.prisma.seller.update({ where: { id }, data: { ...data, ...(data.about !== undefined ? { about: data.about.trim() || null } : {}) } });
  }

  async setStatus(id: string, status: SellerStatus, reason?: string) {
    const seller = await this.get(id);
    if (seller.status === status) throw new BadRequestException(`Seller already ${status}`);
    if (status === 'SUSPENDED' && !reason?.trim()) throw new BadRequestException('Give a reason so the seller knows what to change');
    const updated = await this.prisma.seller.update({ where: { id }, data: { status, statusReason: status === 'SUSPENDED' ? reason!.trim() : null } });
    // Billing starts only after the Admin approves the account.
    if (status === 'APPROVED') await this.subscriptions.onSellerApproved(id);
    await this.notifications.notify(id, status === 'APPROVED'
      ? { kind: 'ACCOUNT_APPROVED', title: 'Your seller account was approved', body: 'You can now fill in your store profile and add products.', link: '/seller/profile' }
      : { kind: 'ACCOUNT_STATUS', title: status === 'SUSPENDED' ? 'Your seller account was suspended' : 'Your seller account status changed', body: reason?.trim() || null });
    return updated;
  }
}
