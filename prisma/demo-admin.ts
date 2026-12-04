/**
 * Makes sure the demo administrator exists, with every permission (an ADMIN with no staff role is a super admin).
 * Safe to run any number of times and does not touch any other data:  npm run demo:admin
 * The login page's "Open the back office" button signs in to this account.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';

export const DEMO_ADMIN_EMAIL = 'superadmin@example.com';
export const DEMO_ADMIN_PASSWORD = 'Demo#2026';

export async function ensureDemoAdmin(prisma: PrismaClient) {
  const passwordHash = await argon2.hash(DEMO_ADMIN_PASSWORD);
  await prisma.user.upsert({
    where: { email: DEMO_ADMIN_EMAIL },
    update: { passwordHash, role: 'ADMIN', staffRoleId: null, isActive: true },
    create: { email: DEMO_ADMIN_EMAIL, passwordHash, role: 'ADMIN', name: 'Demo Administrator' },
  });
}

if (require.main === module) {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to create a demo administrator with a published password when NODE_ENV=production.');
  }
  const prisma = new PrismaClient();
  ensureDemoAdmin(prisma)
    .then(() => console.log(`Demo administrator ready: ${DEMO_ADMIN_EMAIL}`))
    .finally(() => prisma.$disconnect());
}
