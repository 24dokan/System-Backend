import { CanActivate, ExecutionContext, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PermissionsService } from '../permissions/permissions.service';
import { PrismaService } from '../prisma/prisma.service';

export const ACTING_HEADER = 'x-acting-seller';

/**
 * Lets an administrator act for a seller: add products, create orders, change stock, anything the seller can do.
 * The back office sends the header `X-Acting-Seller: <seller id>` from the seller screens. For that request the person is
 * treated as that seller, so every seller route works with no change. Their own id stays on the request, so the
 * audit log still shows who really did it. Anyone who is not an administrator with the permission is turned away.
 * Runs straight after sign-in is checked, and before roles are.
 */
@Injectable()
export class ActingAsGuard implements CanActivate {
  constructor(private permissions: PermissionsService, private prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const req = ctx.switchToHttp().getRequest();
    const raw = req.headers?.[ACTING_HEADER];
    if (!raw) return true;
    const sellerId = Array.isArray(raw) ? raw[0] : String(raw);
    // The header means nothing to a shopper or a seller, and a public route has no user to switch.
    if (!req.user) return true;
    if (req.user.role !== 'ADMIN') throw new ForbiddenException('Only an administrator can work inside a seller account');
    const access = await this.permissions.accessFor(req.user.id);
    const allowed = ['sellers.act_as', 'products.manage'];
    if (!access.active || !(access.superAdmin || allowed.some((k) => access.permissions.includes(k)))) {
      throw new ForbiddenException('Your role does not allow working inside a seller account');
    }
    if (!/^[0-9a-f-]{36}$/i.test(sellerId)) throw new NotFoundException('Seller not found');
    const seller = await this.prisma.seller.findUnique({ where: { id: sellerId }, select: { id: true } });
    if (!seller) throw new NotFoundException('Seller not found');
    req.user = { ...req.user, role: 'SELLER', sellerId: seller.id, actingAdminId: req.user.id };
    return true;
  }
}
