import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { SellerStatus } from '@prisma/client';
import { NotificationsService } from '../notifications/notifications.service';
import { PrismaService } from '../prisma/prisma.service';
import { SubscriptionsService } from '../packages/subscriptions.service';

@Injectable()
export class SellersService {
  constructor(private prisma: PrismaService, private subscriptions: SubscriptionsService, private notifications: NotificationsService) {}

  list(status?: SellerStatus) {
    return this.prisma.seller.findMany({ where: { status }, orderBy: { createdAt: 'desc' }, include: { profile: { select: { completedAt: true } } } });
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
