import { Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PageQuery, paging } from '../common/paging';

export interface AuditQuery extends PageQuery {
  userId?: string;
  method?: string;
  from?: string;
  to?: string;
}

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  /** Newest first. Nothing here can be changed or removed through the API. */
  async list(q: AuditQuery) {
    const { page, pageSize, offset } = paging(q);
    const where = {
      ...(q.userId ? { userId: q.userId } : {}),
      ...(q.method ? { method: q.method.toUpperCase() } : {}),
      ...(q.from || q.to
        ? { createdAt: { ...(q.from ? { gte: new Date(q.from) } : {}), ...(q.to ? { lte: new Date(`${q.to}T23:59:59.999Z`) } : {}) } }
        : {}),
      ...(q.search ? { OR: [{ action: { contains: q.search, mode: 'insensitive' as const } }, { email: { contains: q.search, mode: 'insensitive' as const } }] } : {}),
    };
    const [rows, total] = await Promise.all([
      this.prisma.auditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: pageSize, skip: offset, include: { user: { select: { name: true, email: true } } } }),
      this.prisma.auditLog.count({ where }),
    ]);
    return {
      rows: rows.map((r) => ({ ...r, by: r.user?.name ?? r.user?.email ?? r.email ?? 'Removed user', user: undefined })),
      total,
      page,
      pageSize,
    };
  }
}
