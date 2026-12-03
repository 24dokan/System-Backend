import { CanActivate, ExecutionContext, ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { CUSTOMER_KEY, PUBLIC_KEY } from './roles.decorator';
import { RevokedSessions } from './revoked-sessions';

/** Global guard: every route needs a valid access token unless marked @Public(). */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private reflector: Reflector,
    private jwt: JwtService,
    private config: ConfigService,
    private revoked: RevokedSessions,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(PUBLIC_KEY, [
      ctx.getHandler(),
      ctx.getClass(),
    ]);
    if (isPublic) return true;

    const req = ctx.switchToHttp().getRequest();
    const [type, token] = (req.headers.authorization ?? '').split(' ');
    if (type !== 'Bearer' || !token) throw new UnauthorizedException();
    try {
      const payload = await this.jwt.verifyAsync(token, {
        secret: this.config.getOrThrow('JWT_ACCESS_SECRET'),
      });
      // Signed out, password changed, or two-step login changed: tokens from before that moment are done.
      if (this.revoked.isRevoked(payload.sub, payload.iat)) throw new UnauthorizedException();
      req.user = { id: payload.sub, role: payload.role, sellerId: payload.sellerId ?? null };
    } catch {
      throw new UnauthorizedException();
    }
    // Shopper tokens open shopper routes only; staff, seller and warehouse tokens never open them.
    const customerRoute = !!this.reflector.getAllAndOverride<boolean>(CUSTOMER_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (customerRoute !== (req.user.role === 'CUSTOMER')) throw new ForbiddenException();
    return true;
  }
}
