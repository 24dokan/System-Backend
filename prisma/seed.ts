import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { MAIN_CATEGORIES, ensureTree } from './catalogue';

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_ADMIN_EMAIL;
  const password = process.env.SEED_ADMIN_PASSWORD;
  if (!email || !password) throw new Error('Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD');
  await prisma.user.upsert({
    where: { email: email.toLowerCase() },
    update: {},
    create: { email: email.toLowerCase(), passwordHash: await argon2.hash(password), role: 'ADMIN' },
  });
  console.log(`Admin ready: ${email}`);
}


// ---- placeholder packages (Admin can edit all of this afterwards) ----
async function seedPackages() {
  const tiers = [
    { name: 'Silver', tagline: 'Ready your store', priceMinor: 129000, maxProducts: 100, maxMicroStores: 1, pickupFeeMinor: 700, displayOrder: 1 },
    { name: 'Gold', tagline: 'Set the goals', priceMinor: 329000, maxProducts: 1000, maxMicroStores: 1, displayOrder: 2 },
    { name: 'Platinum', tagline: 'Skyrocket your sales', priceMinor: 1000000, maxProducts: null, maxMicroStores: 3, isPopular: true, displayOrder: 3 },
    { name: 'Enterprise', tagline: 'Talk to us', priceMinor: null, maxProducts: null, maxMicroStores: 1, isContactUs: true, displayOrder: 4 },
  ];
  for (const t of tiers) {
    const maxSkus = t.maxProducts == null ? null : t.maxProducts * 10;
    await prisma.package.upsert({ where: { name: t.name }, update: {}, create: { ...t, maxSkus, currency: 'MYR', billingPeriod: 'YEARLY' } });
  }
  console.log('Packages ready');
}
// ---- marketplace categories (Admin can edit all of this afterwards) ----
async function seedCategories() {
  const ids = await ensureTree(prisma, MAIN_CATEGORIES);
  console.log(`Categories ready (${Object.keys(ids).length})`);
}
// ---- starter option library (Admin can edit all of this afterwards) ----
async function seedOptions() {
  const starter: Record<string, string[]> = {
    Size: ['XS', 'S', 'M', 'L', 'XL', 'XXL', '30ml', '50ml', '100ml'],
    Colour: ['Black', 'White', 'Grey', 'Red', 'Blue', 'Green', 'Yellow', 'Pink', 'Beige', 'Brown'],
    Material: ['Cotton', 'Linen', 'Polyester', 'Leather'],
  };
  for (const [name, values] of Object.entries(starter)) {
    const nameKey = name.toLowerCase();
    const def = await prisma.optionDefinition.upsert({ where: { nameKey }, update: {}, create: { name, nameKey, status: 'APPROVED' } });
    for (const [position, value] of values.entries()) {
      const valueKey = value.toLowerCase();
      await prisma.optionDefinitionValue.upsert({
        where: { definitionId_valueKey: { definitionId: def.id, valueKey } },
        update: {}, create: { definitionId: def.id, value, valueKey, position, status: 'APPROVED' },
      });
    }
  }
  console.log('Option library ready');
}
main()
  .then(seedPackages)
  .then(seedCategories)
  .then(seedOptions)
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
