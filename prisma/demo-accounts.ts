/**
 * A handful of fixed logins for testing, on top of whatever the demo seed made.
 * Safe to run any number of times, and it never touches existing data:  npm run demo:accounts
 *
 * These fill the gaps the demo seed leaves: a shopper whose email you can remember, a seller with no
 * package at all, and a staff member who may edit products but is not an administrator of everything.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { DEMO_ADMIN_EMAIL, DEMO_ADMIN_PASSWORD, ensureDemoAdmin } from './demo-admin';

const PASSWORD = DEMO_ADMIN_PASSWORD;

async function main() {
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to create accounts with a published password when NODE_ENV=production.');
  }
  const prisma = new PrismaClient();
  const passwordHash = await argon2.hash(PASSWORD);
  try {
    await ensureDemoAdmin(prisma);

    // ---------- a shopper, with an address so checkout can be finished ----------
    const shopper = await prisma.customer.upsert({
      where: { email: 'shopper@example.com' },
      update: { passwordHash, isActive: true },
      create: { email: 'shopper@example.com', name: 'Test Shopper', passwordHash, phone: '012-3456789', city: 'Kuala Lumpur', marketingOptIn: true },
    });
    if (!(await prisma.customerAddress.count({ where: { customerId: shopper.id } }))) {
      await prisma.customerAddress.create({
        data: { customerId: shopper.id, recipient: 'Test Shopper', phone: '012-3456789', line1: '12, Jalan Contoh 3', city: 'Kuala Lumpur', state: 'Kuala Lumpur', postcode: '50450', isDefault: true },
      });
    }

    // ---------- a seller who never picked a package ----------
    // Approved, so they can sign in, but with no subscription: drafts are allowed, submitting is not.
    const store = await prisma.seller.upsert({
      where: { slug: 'test-store' },
      update: { status: 'APPROVED' },
      create: { name: 'Test Store', slug: 'test-store', status: 'APPROVED', about: 'A store for trying things out.' },
    });
    await prisma.user.upsert({
      where: { email: 'nopackage@example.com' },
      update: { passwordHash, isActive: true, role: 'SELLER', sellerId: store.id },
      create: { email: 'nopackage@example.com', passwordHash, role: 'SELLER', sellerId: store.id, name: 'Test Store owner' },
    });

    // ---------- staff who may add products but little else ----------
    const permissions = ['products.view', 'products.manage', 'sellers.view'];
    const editorRole = await prisma.staffRole.upsert({
      where: { name: 'Product editor (test)' },
      update: { permissions },
      create: { name: 'Product editor (test)', description: 'Adds and edits products for sellers, and nothing else', permissions },
    });
    await prisma.user.upsert({
      where: { email: 'producteditor@example.com' },
      update: { passwordHash, isActive: true, role: 'ADMIN', staffRoleId: editorRole.id },
      create: { email: 'producteditor@example.com', passwordHash, role: 'ADMIN', name: 'Pat (product editor)', staffRoleId: editorRole.id },
    });

    console.log(`Ready. Every one of these uses the password: ${PASSWORD}\n`);
    console.log(`  ${DEMO_ADMIN_EMAIL.padEnd(28)} back office, every permission`);
    console.log(`  ${'producteditor@example.com'.padEnd(28)} back office, may only add and edit products`);
    console.log(`  ${'nopackage@example.com'.padEnd(28)} seller portal, Test Store, no package yet`);
    console.log(`  ${'shopper@example.com'.padEnd(28)} the shop, with a saved address`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((e) => { console.error(e); process.exitCode = 1; });
