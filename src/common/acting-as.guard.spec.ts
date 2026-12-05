import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { ActingAsGuard } from './acting-as.guard';

const SELLER = '11111111-1111-1111-1111-111111111111';
const make = (opts: { user?: any; header?: string; superAdmin?: boolean; perms?: string[]; sellerExists?: boolean }) => {
  const req: any = { headers: opts.header ? { 'x-acting-seller': opts.header } : {}, user: opts.user };
  const perms = { accessFor: async () => ({ active: true, superAdmin: !!opts.superAdmin, permissions: opts.perms ?? [] }) } as any;
  const prisma = { seller: { findUnique: async () => (opts.sellerExists === false ? null : { id: SELLER }) } } as any;
  const ctx = { switchToHttp: () => ({ getRequest: () => req }) } as any;
  return { req, run: () => new ActingAsGuard(perms, prisma).canActivate(ctx) };
};
const admin = { id: 'a1', role: 'ADMIN', sellerId: null };

describe('ActingAsGuard', () => {
  it('does nothing without the header', async () => {
    const t = make({ user: admin });
    expect(await t.run()).toBe(true);
    expect(t.req.user.role).toBe('ADMIN');
  });
  it('turns a super administrator into the seller for that request, keeping who they really are', async () => {
    const t = make({ user: admin, header: SELLER, superAdmin: true });
    expect(await t.run()).toBe(true);
    expect(t.req.user).toEqual({ id: 'a1', role: 'SELLER', sellerId: SELLER, actingAdminId: 'a1' });
  });
  it('lets staff with the permission do it, and nobody else', async () => {
    expect(await make({ user: admin, header: SELLER, perms: ['sellers.act_as'] }).run()).toBe(true);
    await expect(make({ user: admin, header: SELLER, perms: ['sellers.view'] }).run()).rejects.toThrow(ForbiddenException);
  });
  it('refuses sellers and shoppers who send the header', async () => {
    await expect(make({ user: { id: 's1', role: 'SELLER', sellerId: SELLER }, header: SELLER }).run()).rejects.toThrow(ForbiddenException);
    await expect(make({ user: { id: 'c1', role: 'CUSTOMER', sellerId: null }, header: SELLER }).run()).rejects.toThrow(ForbiddenException);
  });
  it('refuses an unknown or malformed seller', async () => {
    await expect(make({ user: admin, header: SELLER, superAdmin: true, sellerExists: false }).run()).rejects.toThrow(NotFoundException);
    await expect(make({ user: admin, header: "x'; drop", superAdmin: true }).run()).rejects.toThrow(NotFoundException);
  });
  it('ignores the header on public routes that have no user', async () => {
    expect(await make({ header: SELLER }).run()).toBe(true);
  });
});
