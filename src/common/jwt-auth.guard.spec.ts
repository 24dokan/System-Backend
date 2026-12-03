import { ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { JwtAuthGuard } from './jwt-auth.guard';

/** Shopper tokens open shopper routes only, and nobody else may use those routes. */
const make = (role: string | null, flags: { pub?: boolean; customer?: boolean }) => {
  const reflector = { getAllAndOverride: (key: string) => (key === 'isPublic' ? !!flags.pub : key === 'customerArea' ? !!flags.customer : undefined) } as any;
  const jwt = { verifyAsync: async () => { if (!role) throw new Error('bad'); return { sub: 'u1', role }; } } as any;
  const config = { getOrThrow: () => 'secret' } as any;
  const ctx = { getHandler: () => null, getClass: () => null, switchToHttp: () => ({ getRequest: () => ({ headers: { authorization: 'Bearer t' } }) }) } as any;
  return new JwtAuthGuard(reflector, jwt, config).canActivate(ctx);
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
