import { Injectable, Logger } from '@nestjs/common';
import { AuthUser } from '../common/current-user.decorator';
import { paging, PageQuery } from '../common/paging';
import { PrismaService } from '../prisma/prisma.service';

export interface NewNotification {
  kind: string;
  title: string;
  body?: string | null;
  /** A path inside the seller portal, for example /seller/orders/abc. */
  link?: string | null;
}

/**
 * What happened to a seller's store, as a list they can read: an admin approved a product, a customer placed an order,
 * a payout was paid. Other parts of the system call `notify`; a seller reads the list here.
 */
@Injectable()
export class NotificationsService {
  private log = new Logger('Notifications');
  constructor(private prisma: PrismaService) {}

  /** Never throws: telling the seller must not make the real action (approving a product, taking an order) fail. */
  async notify(sellerId: string | null | undefined, n: NewNotification): Promise<void> {
    if (!sellerId) return;
    try {
      await this.prisma.notification.create({ data: { sellerId, kind: n.kind, title: n.title.slice(0, 200), body: n.body?.slice(0, 1000) ?? null, link: n.link ?? null } });
    } catch (e) {
      this.log.warn(`Could not save a notification for ${sellerId}: ${(e as Error).message}`);
    }
  }

  async list(user: AuthUser, q: PageQuery & { unread?: string }) {
    const sellerId = user.sellerId ?? '__none__';
    const { page, pageSize, limit, offset } = paging(q);
    const where = { sellerId, ...(q.unread === 'true' ? { readAt: null } : {}) };
    const [rows, total, unread] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: [{ createdAt: 'desc' }, { id: 'asc' }], take: limit, skip: offset }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { sellerId, readAt: null } }),
    ]);
    return { total, page, pageSize, unread, rows };
  }

  async unreadCount(user: AuthUser) {
    return { unread: await this.prisma.notification.count({ where: { sellerId: user.sellerId ?? '__none__', readAt: null } }) };
  }

  /** Marks the given notifications read, or every unread one when no ids are given. Only the seller's own are touched. */
  async markRead(user: AuthUser, ids?: string[]) {
    const sellerId = user.sellerId ?? '__none__';
    await this.prisma.notification.updateMany({
      where: { sellerId, readAt: null, ...(ids?.length ? { id: { in: ids } } : {}) },
      data: { readAt: new Date() },
    });
    return this.unreadCount(user);
  }
}
