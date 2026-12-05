import { orderFor } from '../common/sorting';
import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { paging } from '../common/paging';
import { PrismaService } from '../prisma/prisma.service';
import { ABANDONED_AFTER_HOURS, canRemind, cartValue, idleHours, normaliseEmail } from './customers.rules';
import { CartQuery, CreateCustomerDto, CustomerQuery, GroupDto, UpdateCustomerDto, UpdateGroupDto } from './dto/customers.dto';

@Injectable()
export class CustomersService {
  constructor(private prisma: PrismaService) {}

  // ---------- customers ----------
  async list(q: CustomerQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const s = q.search?.trim();
    const where: Prisma.CustomerWhereInput = {
      ...(q.groupId ? { groupId: q.groupId } : {}),
      ...(q.optIn === 'yes' ? { marketingOptIn: true } : q.optIn === 'no' ? { marketingOptIn: false } : {}),
      ...(q.active === 'yes' ? { isActive: true } : q.active === 'no' ? { isActive: false } : {}),
      ...(s ? { OR: [{ name: { contains: s, mode: 'insensitive' as const } }, { email: { contains: s, mode: 'insensitive' as const } }, { phone: { contains: s } }] } : {}),
    };
    const [rows, total, optIn] = await Promise.all([
      this.prisma.customer.findMany({ where, orderBy: orderFor(q.sort, { name: (d) => ({ name: d }), group: (d) => ({ group: { name: d } }), city: (d) => ({ city: d }), joined: (d) => ({ createdAt: d }), status: (d) => ({ isActive: d }) }, [{ createdAt: 'desc' }, { id: 'asc' }]), take: limit, skip: offset, include: { group: { select: { id: true, name: true } } } }),
      this.prisma.customer.count({ where }),
      this.prisma.customer.count({ where: { marketingOptIn: true } }),
    ]);
    return { total, page, pageSize, optIn, rows };
  }

  async create(dto: CreateCustomerDto) {
    const email = normaliseEmail(dto.email);
    if (await this.prisma.customer.findUnique({ where: { email } })) throw new ConflictException('A customer with this email already exists');
    if (dto.groupId) await this.group(dto.groupId);
    return this.prisma.customer.create({ data: { ...dto, email } });
  }

  async get(id: string) {
    const c = await this.prisma.customer.findUnique({
      where: { id },
      include: { group: { select: { id: true, name: true } }, carts: { orderBy: { updatedAt: 'desc' }, take: 10, include: { items: { select: { qty: true, unitPriceMinor: true } } } } },
    });
    if (!c) throw new NotFoundException('Customer not found');
    const subscribed = await this.prisma.subscriber.findUnique({ where: { email: c.email }, select: { status: true } });
    return { ...c, newsletter: subscribed?.status ?? null, carts: c.carts.map(({ items, ...k }) => ({ ...k, itemCount: items.reduce((n, i) => n + i.qty, 0), valueMinor: cartValue(items) })) };
  }

  async update(id: string, dto: UpdateCustomerDto) {
    await this.get(id);
    if (dto.groupId) await this.group(dto.groupId);
    return this.prisma.customer.update({ where: { id }, data: dto });
  }

  // ---------- groups ----------
  async groups() {
    const rows = await this.prisma.userGroup.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { customers: true } } } });
    return rows.map(({ _count, ...g }) => ({ ...g, customerCount: _count.customers }));
  }
  private async group(id: string) {
    const g = await this.prisma.userGroup.findUnique({ where: { id } });
    if (!g) throw new NotFoundException('Group not found');
    return g;
  }
  async createGroup(dto: GroupDto) {
    if (await this.prisma.userGroup.findUnique({ where: { name: dto.name.trim() } })) throw new ConflictException('A group with this name already exists');
    return this.prisma.userGroup.create({ data: { name: dto.name.trim(), description: dto.description } });
  }
  async updateGroup(id: string, dto: UpdateGroupDto) {
    await this.group(id);
    if (dto.name) { const clash = await this.prisma.userGroup.findUnique({ where: { name: dto.name.trim() } }); if (clash && clash.id !== id) throw new ConflictException('A group with this name already exists'); }
    return this.prisma.userGroup.update({ where: { id }, data: { ...dto, ...(dto.name ? { name: dto.name.trim() } : {}) } });
  }
  /** Deleting a group keeps its customers; they simply have no group. */
  async deleteGroup(id: string) {
    await this.group(id);
    await this.prisma.userGroup.delete({ where: { id } });
  }

  // ---------- abandoned carts ----------
  async abandoned(q: CartQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const hours = q.hours ?? ABANDONED_AFTER_HOURS;
    const before = new Date(Date.now() - hours * 3600_000);
    const s = q.search?.trim();
    const where: Prisma.CartWhereInput = {
      status: 'ACTIVE', updatedAt: { lte: before }, items: { some: {} },
      ...(s ? { OR: [{ email: { contains: s, mode: 'insensitive' as const } }, { customer: { OR: [{ name: { contains: s, mode: 'insensitive' as const } }, { email: { contains: s, mode: 'insensitive' as const } }] } }] } : {}),
    };
    const [carts, total, all] = await Promise.all([
      this.prisma.cart.findMany({ where, orderBy: { updatedAt: 'asc' }, take: limit, skip: offset, include: { customer: { select: { id: true, name: true, email: true } }, items: { select: { qty: true, unitPriceMinor: true } } } }),
      this.prisma.cart.count({ where }),
      this.prisma.cartItem.findMany({ where: { cart: where }, select: { qty: true, unitPriceMinor: true } }),
    ]);
    const now = new Date();
    return {
      total, page, pageSize, hours, totalValueMinor: cartValue(all),
      rows: carts.map(({ items, customer, ...c }) => ({ ...c, customer, who: customer?.name ?? c.email ?? 'Guest', contact: customer?.email ?? c.email ?? null, itemCount: items.reduce((n, i) => n + i.qty, 0), valueMinor: cartValue(items), idleHours: idleHours(c.updatedAt, now) })),
    };
  }

  async cart(id: string) {
    const c = await this.prisma.cart.findUnique({
      where: { id },
      include: { customer: { select: { id: true, name: true, email: true } }, items: { include: { sku: { select: { code: true, product: { select: { id: true, name: true } } } } } } },
    });
    if (!c) throw new NotFoundException('Basket not found');
    return { ...c, valueMinor: cartValue(c.items), items: c.items.map(({ sku, ...i }) => ({ ...i, code: sku.code, productId: sku.product.id, product: sku.product.name })) };
  }

  /** Records that a reminder was sent. The email itself goes out once the email service is connected. */
  async remind(id: string) {
    const c = await this.prisma.cart.findUnique({ where: { id }, include: { customer: { select: { email: true } }, items: { select: { id: true } } } });
    if (!c) throw new NotFoundException('Basket not found');
    if (c.status !== 'ACTIVE' || !c.items.length) throw new BadRequestException('Only baskets with items that were not bought can be reminded');
    const ok = canRemind({ email: c.email, customerEmail: c.customer?.email, remindersSent: c.remindersSent, lastReminderAt: c.lastReminderAt }, new Date());
    if (!ok.ok) throw new BadRequestException(ok.reason);
    return this.prisma.cart.update({ where: { id }, data: { remindersSent: { increment: 1 }, lastReminderAt: new Date() }, select: { id: true, remindersSent: true, lastReminderAt: true } });
  }
}
