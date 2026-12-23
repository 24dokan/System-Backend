import { AuthService } from './auth.service';

const customer = (over: Record<string, unknown> = {}) => ({ id: 'c1', email: 'Ann@Shop.com', name: 'Ann', isActive: true, passwordHash: 'hash', emailVerifiedAt: new Date(), ...over });

function make(c: ReturnType<typeof customer> | null, opts: { mail?: boolean; userExists?: boolean } = {}) {
  const created: any[] = [];
  const tx: any = {
    seller: { create: async () => ({ id: 's1' }) },
    sellerProfile: { create: async () => ({}) },
    user: { create: async (a: any) => { created.push(a.data); return { id: 'u1', ...a.data }; } },
  };
  const prisma: any = {
    customer: { findUnique: async () => c },
    user: { findUnique: async () => (opts.userExists ? { id: 'x' } : null) },
    seller: { findUnique: async () => null },
    $transaction: async (fn: any) => fn(tx),
  };
  const config: any = { get: (k: string) => (opts.mail ? ({ MAIL_HOST: 'smtp.x', PUBLIC_WEB_URL: 'https://x' } as any)[k] : undefined) };
  const svc: any = new (AuthService as any)(prisma, {}, config, {}, {}, {}, {}, {});
  svc.issueTokens = async (u: any) => ({ accessToken: 'a', refreshToken: 'r', user: u });
  return { apply: (dto: any = { brandName: 'Nur Beauty' }) => svc.applyAsSeller('c1', dto), created };
}

describe('applying to sell', () => {
  it('needs a shopper account with a password', async () => {
    await expect(make(null).apply()).rejects.toThrow(/Create an account/);
    await expect(make(customer({ passwordHash: null })).apply()).rejects.toThrow(/Create an account/);
    await expect(make(customer({ isActive: false })).apply()).rejects.toThrow(/Create an account/);
  });
  it('needs a confirmed email once email is working', async () => {
    await expect(make(customer({ emailVerifiedAt: null }), { mail: true }).apply()).rejects.toThrow(/confirm your email/);
  });
  it('does not lock everyone out while email is not set up', async () => {
    const t = make(customer({ emailVerifiedAt: null }), { mail: false });
    await t.apply();
    expect(t.created[0].role).toBe('SELLER');
  });
  it('reuses the shopper email (lower case) and password, and refuses an address that is already a seller or staff login', async () => {
    const t = make(customer(), { mail: true });
    await t.apply();
    expect(t.created[0].email).toBe('ann@shop.com');
    expect(t.created[0].passwordHash).toBe('hash');
    await expect(make(customer(), { mail: true, userExists: true }).apply()).rejects.toThrow(/already has a seller or staff account/);
  });
});
