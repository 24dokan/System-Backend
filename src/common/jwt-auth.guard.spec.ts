import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';
import { RevokedSessions } from './revoked-sessions';

/** Shopper tokens open shopper routes only, and nobody else may use those routes. */
const make = (role: string | null, flags: { pub?: boolean; customer?: boolean; revoked?: RevokedSessions; iat?: number }) => {
  const reflector = { getAllAndOverride: (key: string) => (key === 'isPublic' ? !!flags.pub : key === 'customerArea' ? !!flags.customer : undefined) } as any;
  const jwt = { verifyAsync: async () => { if (!role) throw new Error('bad'); return { sub: 'u1', role, iat: flags.iat ?? 2_000_000_000 }; } } as any;
  const config = { getOrThrow: () => 'secret' } as any;
  const ctx = { getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: 'Bearer t' } }) }) } as any;
  return new JwtAuthGuard(reflector, jwt, config, flags.revoked ?? new RevokedSessions()).canActivate(ctx);
};

describe('JwtAuthGuard and shopper tokens', () => {
  it('lets a shopper into shopper routes', async () => { expect(await make('CUSTOMER', { customer: true })).toBe(true); });
  it('keeps shoppers out of staff routes', async () => { await expect(make('CUSTOMER', {})).rejects.toThrow(ForbiddenException); });
  it('keeps staff out of shopper routes', async () => {
    await expect(make('ADMIN', { customer: true })).rejects.toThrow(ForbiddenException);
    await expect(make('SELLER', { customer: true })).rejects.toThrow(ForbiddenException);
  });
  it('still lets staff into staff routes', async () => { expect(await make('ADMIN', {})).toBe(true); });
  it('rejects a bad token', async () => { await expect(make(null, {})).rejects.toThrow(UnauthorizedException); });
  it('does not check public routes', async () => { expect(await make('CUSTOMER', { pub: true })).toBe(true); });
});

describe('JwtAuthGuard and signing out', () => {
  it('turns away a token issued before the person signed out', async () => {
    const revoked = new RevokedSessions();
    revoked.revoke('u1', 1_700_000_000 * 1000);
    await expect(make('ADMIN', { revoked, iat: 1_699_999_000 })).rejects.toThrow(UnauthorizedException);
  });

  it('lets the token from the next sign-in through', async () => {
    const revoked = new RevokedSessions();
    revoked.revoke('u1', 1_700_000_000 * 1000);
    expect(await make('ADMIN', { revoked, iat: 1_700_000_050 })).toBe(true);
  });
});
