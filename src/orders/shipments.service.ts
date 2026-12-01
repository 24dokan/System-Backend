import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { OrderStatus, Prisma } from '@prisma/client';
import { AuthUser } from '../common/current-user.decorator';
import { paging } from '../common/paging';
import { PrismaService } from '../prisma/prisma.service';
import { ShipmentQuery, TrackingDto } from './dto/orders.dto';

const STAGES: OrderStatus[] = ['PACKED', 'WAITING_PICKUP', 'SHIPPED'];

/** Parcels that are packed, waiting for the courier, or already on their way. */
@Injectable()
export class ShipmentsService {
  constructor(private prisma: PrismaService) {}

  async list(q: ShipmentQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const s = q.search?.trim();
    const num = s && /^#?\d+$/.test(s) ? Number(s.replace('#', '')) : null;
    const ids = q.ids?.split(',').map((x) => x.trim()).filter(Boolean).slice(0, 100);
    const where: Prisma.OrderWhereInput = {
      status: q.stage ? (q.stage as OrderStatus) : { in: STAGES },
      ...(ids?.length ? { id: { in: ids } } : {}),
      ...(q.sellerId ? { sellerId: q.sellerId } : {}),
      ...(q.courier ? { courier: q.courier } : {}),
      ...(s ? { OR: [
        ...(num !== null ? [{ number: num }] : []),
        { customerName: { contains: s, mode: 'insensitive' as const } }, { trackingNo: { contains: s, mode: 'insensitive' as const } },
        { externalRef: { contains: s, mode: 'insensitive' as const } }, { seller: { name: { contains: s, mode: 'insensitive' as const } } },
      ] } : {}),
    };
    const [rows, total, counts, couriers] = await Promise.all([
      this.prisma.order.findMany({
        where, orderBy: [{ createdAt: 'desc' }], take: limit, skip: offset,
        include: {
          seller: { select: { name: true } }, warehouse: { select: { name: true } },
          items: { select: { skuCode: true, productName: true, variationLabel: true, qty: true }, orderBy: { skuCode: 'asc' } },
        },
      }),
      this.prisma.order.count({ where }),
      this.prisma.order.groupBy({ by: ['status'], where: { status: { in: STAGES } }, _count: { _all: true } }),
      this.prisma.order.findMany({ where: { courier: { not: null } }, distinct: ['courier'], select: { courier: true }, orderBy: { courier: 'asc' } }),
    ]);
    return {
      total, page, pageSize,
      counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])),
      couriers: couriers.map((c) => c.courier),
      rows: rows.map(({ seller, warehouse, ...o }) => ({ ...o, seller: seller.name, warehouse: warehouse.name })),
    };
  }

  /** Sets or corrects the courier and tracking number of a parcel that is packed or on its way. */
  async setTracking(user: AuthUser, id: string, dto: TrackingDto) {
    const courier = dto.courier?.trim();
    const trackingNo = dto.trackingNo?.trim();
    if (courier === undefined && trackingNo === undefined) throw new BadRequestException('Give a courier or a tracking number');
    const o = await this.prisma.order.findUnique({ where: { id }, select: { status: true } });
    if (!o) throw new NotFoundException('Order not found');
    if (!STAGES.includes(o.status)) throw new BadRequestException('Only packed or shipped orders have tracking');
    await this.prisma.$transaction([
      this.prisma.order.update({ where: { id }, data: { ...(courier !== undefined ? { courier: courier || null } : {}), ...(trackingNo !== undefined ? { trackingNo: trackingNo || null } : {}) } }),
      this.prisma.orderEvent.create({ data: { orderId: id, action: 'TRACKING', userId: user.id, note: [courier && `Courier: ${courier}`, trackingNo && `Tracking: ${trackingNo}`].filter(Boolean).join(', ') || 'Cleared' } }),
    ]);
    return { ok: true };
  }
}
