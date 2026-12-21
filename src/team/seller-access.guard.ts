import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { loadSellerAccess } from './seller-access';
import { neededSellerPermission, sellerAllows } from './seller-permissions';

/**
 * Keeps a store's team logins to what the owner ticked. Runs for sellers only; the owner is never limited, and an
 * administrator working inside a seller account is already limited by their own staff role.
 */
@Injectable()
export class SellerAccessGuard implements CanActivate {
  constructor(private prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const user = req.user;
    if (!user || user.role !== 'SELLER' || user.actingAdminId) return true;
    const needed = neededSellerPermission(req.method, req.originalUrl ?? req.url ?? '');
    if (!needed) return true;
    const access = await loadSellerAccess(this.prisma, user.id);
    if (!access.active) throw new ForbiddenException('This login is switched off');
    if (access.isOwner || sellerAllows(access.permissions, needed)) return true;
    throw new ForbiddenException('This login does not have permission to do that. Ask the store owner to change it under Team.');
  }
}
