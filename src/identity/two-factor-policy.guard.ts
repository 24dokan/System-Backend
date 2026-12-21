import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';

/** Which roles must use two-step login, from REQUIRE_2FA (for example "ADMIN" or "ADMIN,SELLER"). Empty means nobody is forced. */
export function rolesRequiring2fa(raw: string | undefined): string[] {
  return (raw ?? '').split(',').map((s) => s.trim().toUpperCase()).filter((s) => s === 'ADMIN' || s === 'SELLER' || s === 'WAREHOUSE_STAFF');
}

/**
 * When the owner of the system makes two-step login compulsory for a role, people of that role who have not turned it on
 * can still sign in, but only reach the sign-in and security routes until they do. Their screen sends them to set it up.
 */
@Injectable()
export class TwoFactorPolicyGuard implements CanActivate {
  constructor(private config: ConfigService, private prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const roles = rolesRequiring2fa(this.config.get<string>('REQUIRE_2FA'));
    if (!roles.length) return true;
    const req = ctx.switchToHttp().getRequest();
    const user = req.user;
    // Shoppers are not covered. An administrator working inside a seller's account is covered as the administrator.
    const role = user?.actingAdminId ? 'ADMIN' : user?.role;
    if (!user || !roles.includes(role)) return true;
    const path: string = (req.originalUrl ?? req.url ?? '').split('?')[0];
    if (/^\/api\/auth(\/|$)/.test(path) || /^\/api\/email\/(verify|confirm-password)$/.test(path)) return true;
    const row = await this.prisma.user.findUnique({ where: { id: user.actingAdminId ?? user.id }, select: { twoFactorEnabled: true } });
    if (row?.twoFactorEnabled) return true;
    throw new ForbiddenException('Two-step login is required for your account. Turn it on under Your sign-in, then try again.');
  }
}
