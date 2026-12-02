import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuthUser } from '../common/current-user.decorator';
import { paging } from '../common/paging';
import { normaliseEmail } from '../customers/customers.rules';
import { PrismaService } from '../prisma/prisma.service';
import { NewsletterDto, SubscriberDto, SubscriberQuery, UpdateNewsletterDto } from './dto/marketing.dto';
import { audience } from './marketing.rules';

/** Subscribers and newsletters. "Queue" fixes the audience; the email service sends them once it is connected. */
@Injectable()
export class NewslettersService {
  constructor(private prisma: PrismaService) {}

  // ---------- subscribers ----------
  async subscribers(q: SubscriberQuery) {
    const { page, pageSize, limit, offset } = paging(q);
    const s = q.search?.trim();
    const where: Prisma.SubscriberWhereInput = {
      ...(q.status === 'SUBSCRIBED' || q.status === 'UNSUBSCRIBED' ? { status: q.status } : {}),
      ...(s ? { OR: [{ email: { contains: s, mode: 'insensitive' as const } }, { name: { contains: s, mode: 'insensitive' as const } }] } : {}),
    };
    const [rows, total, counts] = await Promise.all([
      this.prisma.subscriber.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit, skip: offset }),
      this.prisma.subscriber.count({ where }),
      this.prisma.subscriber.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return { total, page, pageSize, counts: Object.fromEntries(counts.map((c) => [c.status, c._count._all])), rows };
  }

  async addSubscriber(dto: SubscriberDto) {
    const email = normaliseEmail(dto.email);
    const have = await this.prisma.subscriber.findUnique({ where: { email } });
    if (have?.status === 'SUBSCRIBED') throw new ConflictException('This email is already subscribed');
    if (have) return this.prisma.subscriber.update({ where: { email }, data: { status: 'SUBSCRIBED', unsubscribedAt: null, ...(dto.name ? { name: dto.name } : {}) } });
    return this.prisma.subscriber.create({ data: { email, name: dto.name } });
  }

  async unsubscribe(id: string) {
    const s = await this.prisma.subscriber.findUnique({ where: { id } });
    if (!s) throw new NotFoundException('Subscriber not found');
    return this.prisma.subscriber.update({ where: { id }, data: { status: 'UNSUBSCRIBED', unsubscribedAt: new Date() } });
  }

  /** Adds every customer who agreed to marketing emails and is not on the list yet. Never re-subscribes someone who left. */
  async syncCustomers() {
    const customers = await this.prisma.customer.findMany({ where: { marketingOptIn: true, isActive: true }, select: { id: true, email: true, name: true } });
    const have = new Set((await this.prisma.subscriber.findMany({ select: { email: true } })).map((s) => s.email));
    const fresh = customers.filter((c) => !have.has(c.email));
    if (fresh.length) await this.prisma.subscriber.createMany({ data: fresh.map((c) => ({ email: c.email, name: c.name, customerId: c.id, source: 'customer' })) });
    return { added: fresh.length };
  }

  // ---------- newsletters ----------
  async list() {
    const rows = await this.prisma.newsletter.findMany({ orderBy: { createdAt: 'desc' }, include: { group: { select: { name: true } } } });
    return rows.map(({ group, body, ...n }) => ({ ...n, groupName: group?.name ?? null, preview: body.slice(0, 120) }));
  }

  async get(id: string) {
    const n = await this.prisma.newsletter.findUnique({ where: { id }, include: { group: { select: { name: true } } } });
    if (!n) throw new NotFoundException('Newsletter not found');
    return { ...n, groupName: n.group?.name ?? null };
  }

  async create(user: AuthUser, dto: NewsletterDto) {
    await this.checkGroup(dto.groupId);
    return this.prisma.newsletter.create({ data: { subject: dto.subject.trim(), body: dto.body, groupId: dto.groupId ?? null, createdById: user.id } });
  }

  async update(id: string, dto: UpdateNewsletterDto) {
    const n = await this.get(id);
    if (n.status !== 'DRAFT') throw new BadRequestException('Only drafts can be edited');
    await this.checkGroup(dto.groupId);
    return this.prisma.newsletter.update({ where: { id }, data: { ...dto, updatedAt: new Date() } });
  }

  async remove(id: string) {
    const n = await this.get(id);
    if (n.status !== 'DRAFT') throw new BadRequestException('Only drafts can be deleted');
    await this.prisma.newsletter.delete({ where: { id } });
  }

  /** How many people would receive it right now. */
  async audienceSize(id: string) {
    const n = await this.get(id);
    return { recipients: (await this.recipients(n.groupId)).length };
  }

  async queue(id: string) {
    const n = await this.get(id);
    if (n.status !== 'DRAFT') throw new BadRequestException('This newsletter is already queued');
    const recipients = await this.recipients(n.groupId);
    if (!recipients.length) throw new BadRequestException('Nobody would receive this: there are no subscribers in the audience');
    return this.prisma.newsletter.update({ where: { id }, data: { status: 'QUEUED', recipientCount: recipients.length, queuedAt: new Date(), updatedAt: new Date() } });
  }

  private async recipients(groupId?: string | null) {
    const subs = await this.prisma.subscriber.findMany({ select: { email: true, status: true } });
    let emails: Set<string> | null = null;
    if (groupId) emails = new Set((await this.prisma.customer.findMany({ where: { groupId }, select: { email: true } })).map((c) => c.email.toLowerCase()));
    return audience(subs, emails);
  }

  private async checkGroup(groupId?: string | null) {
    if (groupId && !(await this.prisma.userGroup.findUnique({ where: { id: groupId } }))) throw new BadRequestException('Unknown customer group');
  }
}
