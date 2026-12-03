import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Observable, tap } from 'rxjs';
import { PrismaService } from '../prisma/prisma.service';
import { actionName, scrubBody, shouldAudit } from './audit.rules';

/**
 * Writes one row for every request that changes something, so "who changed this, and when" always
 * has an answer. Reads are not logged, and passwords and tokens are taken out of the body first.
 *
 * Writing the row never holds up the answer to the caller, and a failure to write it never turns a
 * working request into an error: an audit trail that can break the app would be worse than none.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(private prisma: PrismaService) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (ctx.getType() !== 'http') return next.handle();
    const req = ctx.switchToHttp().getRequest();
    const path: string = req.originalUrl || req.url || '';
    if (!shouldAudit(req.method ?? 'GET', path)) return next.handle();

    const write = (statusCode: number) => {
      const user = req.user as { id?: string; role?: string; email?: string } | undefined;
      // Only people with a login are worth a row. A failed sign-in has no user and is already rate limited.
      if (!user?.id) return;
      this.prisma.auditLog
        .create({
          data: {
            userId: user.id,
            email: typeof user.email === 'string' ? user.email : null,
            role: user.role ?? 'UNKNOWN',
            method: (req.method ?? 'GET').toUpperCase(),
            path: path.split('?')[0].slice(0, 500),
            action: actionName(req.method ?? 'GET', path),
            statusCode,
            ip: (req.ip ?? null)?.toString().slice(0, 60) ?? null,
            userAgent: (req.headers?.['user-agent'] ?? null)?.toString().slice(0, 300) ?? null,
            body: scrubBody(req.body) as never,
          },
        })
        .catch(() => undefined);
    };

    const res = ctx.switchToHttp().getResponse();
    return next.handle().pipe(
      tap({
        next: () => write(res.statusCode ?? 200),
        error: (e) => write(e?.status ?? e?.statusCode ?? 500),
      }),
    );
  }
}
