/**
 * Full demo data for testing every screen:
 *   25 sellers (9 in every account state, 16 that fill the catalogue), the full category tree (8 main categories, 104 leaf categories with 20 products each), product features, option library requests,
 *   about 40 products in every review state with pictures, 3 warehouses, 60 days of stock movements,
 *   orders from every channel in every state, returns in every state, promotions in every state,
 *   marketplace sync records, subscriptions and payments, staff with roles, exchange rates and translations.
 *
 * Run once on a fresh database after the normal seed:
 *   npx prisma migrate reset      (answer y; this empties the database and runs the normal seed)
 *   npm run seed:demo
 * It refuses to run twice. Every demo login uses the password in DEMO_PASSWORD below.
 * All people, companies and numbers here are made up.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { ensureDemoAdmin } from './demo-admin';
import { randomUUID } from 'crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs';
import { dirname, resolve } from 'path';
import { commissionOf, settlementTotals } from '../src/accounting/commission.rules';
import { planAllocation } from '../src/inventory/stock.rules';
import { initials, tilePng } from './demo-images';
import { DEMO_EXTRA_MAINS, MAIN_CATEGORIES, VARIANTS, ensureTree } from './catalogue';

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'Demo#2026';
const HISTORY_DAYS = 60; // how far back orders go

// ---------- small helpers ----------
const NOW = Date.now();
const ago = (days: number, hours = 0) => new Date(NOW - days * 86400_000 - hours * 3600_000);
const ahead = (days: number) => new Date(NOW + days * 86400_000);
// Fixed random numbers, so every run makes the same data.
let seed = 20261201;
const rand = () => { seed = (seed + 0x6d2b79f5) | 0; let t = seed; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const chance = (p: number) => rand() < p;
const between = (lo: number, hi: number) => lo + Math.floor(rand() * (hi - lo + 1));
const pick = <T>(xs: T[]): T => xs[Math.floor(rand() * xs.length)];
function weighted<T>(xs: T[], w: (x: T) => number): T {
  const total = xs.reduce((n, x) => n + w(x), 0);
  let r = rand() * total;
  for (const x of xs) { r -= w(x); if (r <= 0) return x; }
  return xs[xs.length - 1];
}
const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Reads STORAGE_DRIVER and STORAGE_LOCAL_DIR from .env, so pictures land where the backend looks for them. */
function storageSettings() {
  const env: Record<string, string> = {};
  if (existsSync('.env')) {
    for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?([^"#]*)"?/);
      if (m) env[m[1]] = m[2].trim();
    }
  }
  const driver = process.env.STORAGE_DRIVER || env.STORAGE_DRIVER || 'local';
  const dir = resolve(process.env.STORAGE_LOCAL_DIR || env.STORAGE_LOCAL_DIR || './storage');
  return { local: driver === 'local', dir };
}
const STORAGE = storageSettings();

/** Saves a placeholder picture and records it as an uploaded image belonging to the seller. */
async function picture(sellerId: string, text: string, colour: string) {
  const storageKey = `sellers/${sellerId}/original/${randomUUID()}.png`;
  const png = tilePng(text, colour);
  if (STORAGE.local) {
    const path = resolve(STORAGE.dir, storageKey);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, png);
  }
  // With cloud storage the file is not uploaded, so the record stays "not uploaded" and screens show "No photo".
  return prisma.media.create({ data: { sellerId, kind: 'IMAGE', storageKey, mimeType: 'image/png', sizeBytes: png.length, uploaded: STORAGE.local } });
}

// ---------- stock (same rules as StockService: nothing negative, reserved never above on hand) ----------
type Delta = { onHand?: number; reserved?: number; quarantine?: number; inspection?: number };
async function move(skuId: string, warehouseId: string, location: string, type: string, d: Delta, ref: string, at: Date, note?: string, userId?: string) {
  const row = await prisma.stockLevel.upsert({ where: { skuId_warehouseId_location: { skuId, warehouseId, location } }, update: {}, create: { skuId, warehouseId, location } });
  const u = await prisma.stockLevel.update({
    where: { id: row.id },
    data: { onHand: { increment: d.onHand ?? 0 }, reserved: { increment: d.reserved ?? 0 }, quarantine: { increment: d.quarantine ?? 0 }, inspection: { increment: d.inspection ?? 0 } },
  });
  if (u.onHand < 0 || u.reserved < 0 || u.quarantine < 0 || u.inspection < 0 || u.reserved > u.onHand) throw new Error(`Seed would make stock invalid for ${skuId} (${type} ${ref})`);
  await prisma.stockMovement.create({
    data: {
      skuId, warehouseId, location, type: type as never, onHandDelta: d.onHand ?? 0, reservedDelta: d.reserved ?? 0, quarantineDelta: d.quarantine ?? 0,
      inspectionDelta: d.inspection ?? 0, onHandAfter: u.onHand, refLabel: ref, note, userId, createdAt: at,
    },
  });
  return u;
}

/** Inserts many rows at once, 1000 at a time. */
async function bulk(model: string, rows: unknown[]) {
  for (let i = 0; i < rows.length; i += 1000) await (prisma as any)[model].createMany({ data: rows.slice(i, i + 1000) });
}

// ---------- the catalogue ----------
type ProductStatus = 'APPROVED' | 'PENDING' | 'REJECTED' | 'DRAFT' | 'PENDING_REVISION';
type ProductSpec = {
  key: string; // code prefix, e.g. NB-HFC
  name: string; category: string; description: string; status?: ProductStatus;
  options?: [string, string[]][];
  price: number; // sen
  prices?: Record<string, number>; // per variation code
  stock?: number; // units received per variation at the start
  demand?: number; // how popular (1 = normal)
  features?: Record<string, string>;
  reject?: string; // reason, for REJECTED
  revision?: { description?: string; name?: string; priceChange?: number }; // for PENDING_REVISION
};
type SellerSpec = {
  key: string; name: string; slug: string; email: string; colour: string; pkg: string;
  status: 'APPROVED' | 'PENDING' | 'SUSPENDED'; statusReason?: string;
  sub: 'ACTIVE' | 'AWAITING_PAYMENT' | 'PENDING_APPROVAL' | 'CANCELLED';
  profile: 'full' | 'partial' | 'none';
  person: [string, string]; legal: string; city: string; state: string; postcode: string; address: string; bank: string;
  products: ProductSpec[];
};

const SELLERS: SellerSpec[] = [
  {
    key: 'NB', name: 'Nur Beauty', slug: 'nur-beauty', email: 'nur@example.com', colour: '#c2477a', pkg: 'Gold', status: 'APPROVED', sub: 'ACTIVE', profile: 'full',
    person: ['Nurul', 'Aziz'], legal: 'Nur Beauty Enterprise (Demo)', city: 'Shah Alam', state: 'Selangor', postcode: '40150', address: '18 Jalan Kristal 7/3, Seksyen 7', bank: 'Demo Bank Berhad',
    products: [
      { key: 'NB-HFC', name: 'Hydrating Face Cream', category: 'Skincare', description: 'Lightweight daily moisturiser with hyaluronic acid. Suitable for all skin types.', options: [['Size', ['30ml', '50ml']]], price: 3990, prices: { 'NB-HFC-30ML': 3990, 'NB-HFC-50ML': 5990 }, stock: 30, demand: 3, features: { Brand: 'Nur Beauty', 'Country of origin': 'Malaysia', Ingredients: 'Aqua, glycerin, sodium hyaluronate' } },
      { key: 'NB-DSS', name: 'Daily Sunscreen SPF50', category: 'Skincare', description: 'Broad spectrum, no white cast, water resistant for 40 minutes.', price: 4500, stock: 15, demand: 2, features: { Brand: 'Nur Beauty', 'Country of origin': 'Korea' } },
      { key: 'NB-MLC', name: 'Matte Lipstick', category: 'Makeup', description: 'Long wear matte finish that does not dry the lips.', options: [['Colour', ['Ruby Red', 'Nude Pink', 'Coral']]], price: 2990, stock: 25, demand: 3, features: { Brand: 'Nur Beauty' } },
      { key: 'NB-GFC', name: 'Gentle Foam Cleanser', category: 'Skincare', description: 'Low pH cleanser for daily use.', options: [['Size', ['100ml', '200ml']]], price: 3200, prices: { 'NB-GFC-200ML': 5200 }, stock: 15, demand: 1.5 },
      { key: 'NB-ARG', name: 'Argan Hair Oil', category: 'Hair care', description: 'Nourishing oil for dry hair.', price: 5900, status: 'REJECTED', reject: 'The photos show another brand\'s label. Please upload photos of your own product.' },
      { key: 'NB-VCS', name: 'Vitamin C Serum', category: 'Skincare', description: 'Brightening serum with 15% vitamin C.', options: [['Size', ['30ml', '100ml']]], price: 7900, prices: { 'NB-VCS-100ML': 16900 }, status: 'PENDING', features: { Brand: 'Nur Beauty' } },
      { key: 'NB-NRM', name: 'Night Repair Mask', category: 'Skincare', description: 'Overnight mask with ceramides.', price: 6500, stock: 10, demand: 1, status: 'PENDING_REVISION', revision: { description: 'Overnight mask with ceramides and peptides. New formula from January.', priceChange: 6900 } },
    ],
  },
  {
    key: 'UT', name: 'Urban Threads', slug: 'urban-threads', email: 'urban@example.com', colour: '#2f5d8a', pkg: 'Gold', status: 'APPROVED', sub: 'ACTIVE', profile: 'full',
    person: ['Daniel', 'Wong'], legal: 'Urban Threads Sdn Bhd (Demo)', city: 'Petaling Jaya', state: 'Selangor', postcode: '46350', address: '7 Jalan 13/6, Seksyen 13', bank: 'Sample Bank Malaysia',
    products: [
      { key: 'UT-LOS', name: 'Linen Overshirt', category: 'Men Clothing', description: 'Relaxed fit overshirt in washed linen.', options: [['Size', ['M', 'L']], ['Colour', ['Beige', 'Navy']]], price: 15900, stock: 8, demand: 1.5, features: { Material: 'Linen', 'Care instructions': 'Machine wash cold' } },
      { key: 'UT-TEE', name: 'Cotton Tee', category: 'Men Clothing', description: '100% combed cotton crew neck.', options: [['Size', ['S', 'M', 'L', 'XL']]], price: 4990, stock: 20, demand: 3, features: { Material: 'Cotton' } },
      { key: 'UT-SCH', name: 'Slim Chinos', category: 'Men Clothing', description: 'Stretch cotton chinos with a slim leg.', options: [['Size', ['M', 'L']], ['Colour', ['Black', 'Beige']]], price: 12900, stock: 6, demand: 1, features: { Material: 'Cotton' } },
      { key: 'UT-CTB', name: 'Canvas Tote Bag', category: 'Accessories', description: 'Heavy canvas tote with an inside pocket.', price: 3900, stock: 18, demand: 1.5, features: { Material: 'Cotton' } },
      { key: 'UT-WDR', name: 'Wrap Midi Dress', category: 'Women Clothing', description: 'Viscose wrap dress with tie waist.', options: [['Size', ['S', 'M', 'L']]], price: 13900, stock: 6, demand: 1 },
      { key: 'UT-CSH', name: 'Chino Shorts', category: 'Men Clothing', description: 'Stretch chino shorts.', options: [['Size', ['M', 'L']]], price: 8900, status: 'PENDING' },
      { key: 'UT-WBN', name: 'Wool Beanie', category: 'Accessories', description: 'Draft, not sent for review yet.', price: 4500, status: 'DRAFT' },
    ],
  },
  {
    key: 'KC', name: 'Kopi Corner', slug: 'kopi-corner', email: 'kopi@example.com', colour: '#8a5a2b', pkg: 'Silver', status: 'APPROVED', sub: 'ACTIVE', profile: 'full',
    person: ['Ahmad', 'Faizal'], legal: 'Kopi Corner Trading (Demo)', city: 'Ipoh', state: 'Perak', postcode: '30300', address: '22 Jalan Sultan Iskandar', bank: 'Demo Bank Berhad',
    products: [
      { key: 'KC-CBP', name: 'Cold Brew Pack', category: 'Beverages', description: 'Smooth cold brew, ready to drink.', options: [['Pack size', ['6 bottles', '12 bottles']]], price: 4800, prices: { 'KC-CBP-6BOT': 4800, 'KC-CBP-12BOT': 8900 }, stock: 15, demand: 2.5, features: { 'Country of origin': 'Malaysia', Weight: '1.8 kg' } },
      { key: 'KC-KOB', name: 'Kopi O Beans 250g', category: 'Beverages', description: 'Dark roast beans, 250g bag.', price: 3200, stock: 30, demand: 3, features: { Weight: '250 g', 'Country of origin': 'Malaysia' } },
      { key: 'KC-TT3', name: 'Teh Tarik 3-in-1', category: 'Beverages', description: 'Instant pulled milk tea.', options: [['Pack size', ['10 sachets', '30 sachets']]], price: 1290, prices: { 'KC-TT3-30SAC': 3290 }, stock: 20, demand: 2 },
      { key: 'KC-KBB', name: 'Kaya Butter Biscuits', category: 'Snacks', description: 'Crisp biscuits with a kaya and butter filling.', price: 1590, stock: 20, demand: 1.5, features: { Weight: '200 g' } },
    ],
  },
  {
    key: 'LS', name: 'Little Sprouts', slug: 'little-sprouts', email: 'sprouts@example.com', colour: '#3f9a5b', pkg: 'Silver', status: 'APPROVED', sub: 'ACTIVE', profile: 'full',
    person: ['Mei', 'Lin'], legal: 'Little Sprouts Baby Co. (Demo)', city: 'George Town', state: 'Penang', postcode: '10450', address: '5 Lorong Burma', bank: 'Sample Bank Malaysia',
    products: [
      { key: 'LS-OBW', name: 'Organic Baby Wash', category: 'Baby care', description: 'Tear free wash for newborns.', options: [['Size', ['200ml', '500ml']]], price: 2490, prices: { 'LS-OBW-500ML': 4590 }, stock: 15, demand: 2, features: { Ingredients: 'Coco glucoside, aloe vera' } },
      { key: 'LS-BMS', name: 'Bamboo Muslin Swaddle', category: 'Baby care', description: 'Breathable bamboo muslin, 120 x 120 cm.', options: [['Colour', ['White', 'Green', 'Yellow']]], price: 3590, stock: 8, demand: 1.5, features: { Material: 'Bamboo' } },
      { key: 'LS-WSR', name: 'Wooden Stacking Rings', category: 'Toys', description: 'Seven rings in natural beech.', price: 4290, stock: 6, demand: 1, features: { Material: 'Wood', Warranty: 'None' } },
      { key: 'LS-BBS', name: 'Baby Bib Set', category: 'Baby care', description: 'Pack of five cotton bibs.', price: 2990, status: 'PENDING' },
    ],
  },
  {
    key: 'GL', name: 'Gadget Lab', slug: 'gadget-lab', email: 'gadget@example.com', colour: '#4b4f9e', pkg: 'Platinum', status: 'APPROVED', sub: 'ACTIVE', profile: 'full',
    person: ['Ravi', 'Kumar'], legal: 'Gadget Lab Technologies Sdn Bhd (Demo)', city: 'Cyberjaya', state: 'Selangor', postcode: '63000', address: '3 Persiaran Multimedia', bank: 'Demo Bank Berhad',
    products: [
      { key: 'GL-CHG', name: 'USB-C Fast Charger 20W', category: 'Phone accessories', description: 'Compact 20W wall charger.', price: 3900, stock: 10, demand: 2.5, features: { Brand: 'Gadget Lab', Warranty: '12 months' } },
      { key: 'GL-WEB', name: 'Wireless Earbuds', category: 'Audio', description: 'Bluetooth 5.3 earbuds with charging case.', options: [['Colour', ['Black', 'White']]], price: 12900, stock: 10, demand: 2, features: { Brand: 'Gadget Lab', Warranty: '12 months' } },
      { key: 'GL-CBL', name: 'Braided USB-C Cable', category: 'Phone accessories', description: 'Nylon braided, 60W.', options: [['Length', ['1m', '2m']]], price: 1900, prices: { 'GL-CBL-2M': 2500 }, stock: 20, demand: 2.5, features: { Warranty: '6 months' } },
      { key: 'GL-PST', name: 'Aluminium Phone Stand', category: 'Phone accessories', description: 'Adjustable desk stand.', options: [['Colour', ['Grey', 'Black']]], price: 4900, stock: 8, demand: 1, features: { Material: 'Aluminium' } },
      { key: 'GL-PWB', name: 'Power Bank 20000mAh', category: 'Phone accessories', description: '20000mAh with 22.5W output.', price: 8900, status: 'REJECTED', reject: 'Power banks need a SIRIM certificate. Please add it to the photos and send again.' },
      { key: 'GL-SPK', name: 'Mini Bluetooth Speaker', category: 'Audio', description: 'Pocket speaker, 10 hours play.', price: 7900, status: 'PENDING', features: { Brand: 'Gadget Lab' } },
    ],
  },
  {
    key: 'RL', name: 'Rumah Living', slug: 'rumah-living', email: 'rumah@example.com', colour: '#b07a3b', pkg: 'Gold', status: 'APPROVED', sub: 'ACTIVE', profile: 'full',
    person: ['Siti', 'Hajar'], legal: 'Rumah Living Home Store (Demo)', city: 'Johor Bahru', state: 'Johor', postcode: '81200', address: '10 Jalan Harmonium 23/4', bank: 'Sample Bank Malaysia',
    products: [
      { key: 'RL-CMS', name: 'Ceramic Mug Set', category: 'Kitchen', description: 'Set of four stoneware mugs.', options: [['Colour', ['White', 'Grey']]], price: 6900, stock: 8, demand: 1.5, features: { Material: 'Ceramic' } },
      { key: 'RL-LCC', name: 'Linen Cushion Cover', category: 'Decor', description: '45 x 45 cm, hidden zip.', options: [['Colour', ['Beige', 'Grey']]], price: 3500, stock: 12, demand: 1.5, features: { Material: 'Linen' } },
      { key: 'RL-BCB', name: 'Bamboo Cutting Board', category: 'Kitchen', description: 'Large board with juice groove.', price: 4500, stock: 6, demand: 1, features: { Material: 'Bamboo' } },
      { key: 'RL-SSC', name: 'Scented Soy Candle', category: 'Decor', description: 'Hand poured soy candle, 40 hours.', options: [['Scent', ['Lavender', 'Vanilla']]], price: 4900, status: 'PENDING' },
    ],
  },
  {
    key: 'GE', name: 'Glow Express', slug: 'glow-express', email: 'glow@example.com', colour: '#d0703a', pkg: 'Silver', status: 'SUSPENDED', sub: 'ACTIVE', profile: 'full',
    statusReason: 'Several orders were shipped late in the last month. Please contact us to agree a plan before selling again.',
    person: ['Farah', 'Iskandar'], legal: 'Glow Express (Demo)', city: 'Kuantan', state: 'Pahang', postcode: '25200', address: '14 Jalan Beserah', bank: 'Demo Bank Berhad',
    products: [{ key: 'GE-LTN', name: 'Glow Lip Tint', category: 'Makeup', description: 'Sheer tint with a dewy finish.', price: 2500, stock: 8, demand: 0.6 }],
  },
  {
    key: 'BB', name: 'Batik Bloom', slug: 'batik-bloom', email: 'batik@example.com', colour: '#7a3fa0', pkg: 'Gold', status: 'APPROVED', sub: 'AWAITING_PAYMENT', profile: 'partial',
    person: ['Aisyah', 'Rahim'], legal: 'Batik Bloom (Demo)', city: 'Kota Bharu', state: 'Kelantan', postcode: '15000', address: '2 Jalan Hospital', bank: 'Sample Bank Malaysia',
    products: [{ key: 'BB-SSF', name: 'Batik Silk Scarf', category: 'Accessories', description: 'Hand drawn batik on silk. Draft.', price: 18900, status: 'DRAFT' }],
  },
  {
    key: 'SB', name: 'Sweet Basket', slug: 'sweet-basket', email: 'sweet@example.com', colour: '#c9a227', pkg: 'Silver', status: 'PENDING', sub: 'PENDING_APPROVAL', profile: 'none',
    person: ['Grace', 'Tan'], legal: 'Sweet Basket Bakery (Demo)', city: 'Melaka', state: 'Melaka', postcode: '75000', address: '9 Jalan Hang Jebat', bank: 'Demo Bank Berhad',
    products: [],
  },
];

/**
 * The first demo sellers' products were written with short category names. Each name points at a leaf (or main) of the real tree.
 * Names the tree does not have (Beverages, Snacks, Kitchen, Decor) live in the demo-only Food & Drink and Home & Living mains.
 */
/** Two extra sellers for every main category. They list the generated products (20 or more in every leaf category). */
const CATALOGUE_SELLERS: [main: string, name: string, colour: string, person: [string, string], city: string, state: string][] = [
  ['Electronics', 'Volt Avenue', '#1f6feb', ['Hariz', 'Lim'], 'Kuala Lumpur', 'Kuala Lumpur'],
  ['Electronics', 'Circuit Corner', '#0b7285', ['Siva', 'Raj'], 'Cyberjaya', 'Selangor'],
  ["Women's Fashion", 'Bunga Atelier', '#d6336c', ['Aisyah', 'Karim'], 'Shah Alam', 'Selangor'],
  ["Women's Fashion", 'Pearl & Thread', '#9c36b5', ['Mei', 'Chan'], 'Ipoh', 'Perak'],
  ["Men's Fashion", 'Kapten Menswear', '#364fc7', ['Farid', 'Hamzah'], 'Johor Bahru', 'Johor'],
  ["Men's Fashion", 'Rustic Gent', '#5c3d2e', ['Kevin', 'Ong'], 'Georgetown', 'Penang'],
  ['Beauty & Health', 'Glow Pharmacy', '#e8590c', ['Siti', 'Noor'], 'Petaling Jaya', 'Selangor'],
  ['Beauty & Health', 'Herbal Hearth', '#2b8a3e', ['Grace', 'Teo'], 'Melaka', 'Melaka'],
  ['Baby & Toys', 'Little Sprout', '#f08c00', ['Farah', 'Idris'], 'Subang Jaya', 'Selangor'],
  ['Baby & Toys', 'Toy Tortoise', '#12b886', ['Daniel', 'Yap'], 'Seremban', 'Negeri Sembilan'],
  ['Sports & Outdoors', 'Rimba Outfitters', '#2f9e44', ['Azlan', 'Mat'], 'Kuantan', 'Pahang'],
  ['Sports & Outdoors', 'Pacer Sports', '#e03131', ['Jason', 'Koh'], 'Kota Kinabalu', 'Sabah'],
  ['Food & Drink', 'Kedai Kopi Mak', '#8d6e63', ['Mak', 'Cik'], 'Alor Setar', 'Kedah'],
  ['Food & Drink', 'Snack Station', '#fd7e14', ['Ravi', 'Nair'], 'Klang', 'Selangor'],
  ['Home & Living', 'Teduh Home', '#868e96', ['Nadia', 'Rosli'], 'Putrajaya', 'Putrajaya'],
  ['Home & Living', 'Anyam Living', '#a9814a', ['Lina', 'Foo'], 'Kuching', 'Sarawak'],
];
const CATALOGUE_SELLER_KEYS = CATALOGUE_SELLERS.map((_, i) => `CS${String(i + 1).padStart(2, '0')}`);
CATALOGUE_SELLERS.forEach(([, name, colour, person, city, state], i) => {
  const slug = slugify(name);
  SELLERS.push({
    key: CATALOGUE_SELLER_KEYS[i], name, slug, email: `${slug}@example.com`, colour, pkg: 'Platinum', status: 'APPROVED', sub: 'ACTIVE', profile: 'full',
    person, legal: `${name} (Demo)`, city, state, postcode: String(10000 + i * 3711).slice(0, 5), address: `${i + 1} Jalan Contoh`, bank: 'Demo Bank Berhad', products: [],
  });
});

const ALIASES: Record<string, string> = {
  'Skincare': "Beauty & Health/Beauty/Skin Care", 'Makeup': 'Beauty & Health/Beauty/Makeup', 'Hair care': 'Beauty & Health/Beauty/Personal Care',
  'Men Clothing': "Men's Fashion/Men Clothing/Shirts", 'Women Clothing': "Women's Fashion/Clothing/Dresses", 'Accessories': "Women's Fashion/Girls Fashion/Accessories",
  'Baby care': 'Baby & Toys/Baby & Toddler/Health & Safety', 'Toys': 'Baby & Toys/Toys & Games/Learning & Education',
  'Phone accessories': 'Electronics/Mobiles & Tablets/Accessories & Supplies', 'Audio': 'Electronics/TV , A/V , Gaming & Wearables/Audio',
  'Beverages': 'Food & Drink/Food & Drink/Beverages', 'Snacks': 'Food & Drink/Food & Drink/Snacks', 'Kitchen': 'Home & Living/Home & Living/Kitchen', 'Decor': 'Home & Living/Home & Living/Decor',
  'Beauty': 'Beauty & Health', 'Fashion': "Women's Fashion", 'Food & Drink': 'Food & Drink', 'Baby & Kids': 'Baby & Toys', 'Electronics': 'Electronics', 'Home & Living': 'Home & Living',
};

/** Short code for an option value: "30ml" -> 30ML, "6 bottles" -> 6BOT, "Ruby Red" -> RR, "M" -> M. */
function valueCode(v: string) {
  const num = v.match(/^(\d+)\s*([A-Za-z]*)/);
  if (num) return (num[1] + num[2].slice(0, 3)).toUpperCase();
  const words = v.split(/\s+/);
  return (words.length > 1 ? words.map((w) => w[0]).join('') : v.slice(0, 3)).toUpperCase();
}

async function main() {
  // 25 accounts that all share one printed password have no business on a live site.
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    throw new Error('Refusing to run the demo seed with NODE_ENV=production. It creates accounts with a shared, published password. Set ALLOW_DEMO_SEED=true only if you are certain this is not the live database.');
  }
  if (await prisma.seller.findUnique({ where: { slug: 'nur-beauty' } })) {
    throw new Error('Demo data already exists. To start again run: npx prisma migrate reset (it also runs the normal seed), then npm run seed:demo');
  }
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', staffRoleId: null }, orderBy: { createdAt: 'asc' } });
  if (!admin) throw new Error('Run the normal seed first (npx prisma db seed) so the administrator exists');
  const packages = Object.fromEntries((await prisma.package.findMany()).map((p) => [p.name, p]));
  if (!packages.Gold || !packages.Silver || !packages.Platinum) throw new Error('Packages are missing. Run: npx prisma db seed');
  const hash = await argon2.hash(DEMO_PASSWORD);
  await ensureDemoAdmin(prisma);
  console.log(STORAGE.local ? `Pictures go to ${STORAGE.dir}` : 'Cloud storage is set, so pictures are skipped');

  // ---------- staff ----------
  const role = (name: string, description: string, permissions: string[]) => prisma.staffRole.create({ data: { name, description, permissions } });
  const roles = {
    warehouse: await role('Warehouse staff', 'Stock, orders and returns', ['inventory.view', 'inventory.manage', 'orders.view', 'orders.manage', 'orders.cancel', 'returns.manage', 'products.view']),
    reviewer: await role('Catalogue reviewer', 'Reviews products, options and promotions', ['products.view', 'products.review', 'products.manage', 'options.manage', 'features.manage', 'promotions.review', 'sellers.view', 'seo.manage', 'translations.manage']),
    finance: await role('Finance', 'Subscriptions, payments, seller payouts and sales reports', ['payments.view', 'payments.confirm', 'accounting.view', 'accounting.manage', 'reports.view', 'sellers.view', 'sellers.view_sensitive', 'currency.manage', 'bank.manage']),
    marketing: await role('Marketing', 'Customers, banners, newsletters, campaigns and affiliates', ['customers.view', 'customers.manage', 'marketing.view', 'marketing.manage', 'website.view', 'website.manage', 'affiliates.view', 'affiliates.manage', 'products.view', 'reports.view']),
    support: await role('Seller support', 'Looks after sellers and their orders', ['sellers.view', 'sellers.approve', 'sellers.suspend', 'orders.view', 'products.view', 'inventory.view']),
  };
  const staff = async (email: string, name: string, roleId: string, isActive = true) =>
    prisma.user.create({ data: { email, passwordHash: hash, role: 'ADMIN', name, staffRoleId: roleId, isActive } });
  const hafiz = await staff('warehouse@example.com', 'Hafiz (Warehouse)', roles.warehouse.id);
  const aiman = await staff('warehouse2@example.com', 'Aiman (Warehouse, Penang)', roles.warehouse.id);
  const reviewer = await staff('reviewer@example.com', 'Mei (Reviewer)', roles.reviewer.id);
  const kavitha = await staff('finance@example.com', 'Kavitha (Finance)', roles.finance.id);
  await staff('marketing@example.com', 'Mei Ling (Marketing)', roles.marketing.id);
  await staff('support@example.com', 'Jason (Seller support)', roles.support.id);
  await staff('former@example.com', 'Former employee (deactivated)', roles.support.id, false);
  const workers = [admin.id, hafiz.id, hafiz.id, aiman.id];

  // ---------- categories ----------
  const tree = await ensureTree(prisma, [...MAIN_CATEGORIES, ...DEMO_EXTRA_MAINS]);
  const categories: Record<string, string> = { ...tree };
  const mainRate = new Map<string, number>([...MAIN_CATEGORIES, ...DEMO_EXTRA_MAINS].map((m) => [m.name, m.commission]));
  const rateOf: Record<string, number> = {};
  for (const [alias, path] of Object.entries(ALIASES)) {
    if (!tree[path]) throw new Error(`Demo category "${path}" is missing from prisma/catalogue.ts`);
    categories[alias] = tree[path];
    rateOf[alias] = mainRate.get(path.split('/')[0])!;
  }
  await prisma.category.create({ data: { name: 'Seasonal (Hari Raya)', parentId: categories['Food & Drink'], commissionPercent: 5, isActive: false } });

  // ---------- product features (extra fields) ----------
  const featureIds: Record<string, string> = {};
  for (const name of ['Brand', 'Material', 'Country of origin', 'Weight', 'Warranty', 'Ingredients', 'Care instructions']) {
    featureIds[name] = (await prisma.feature.upsert({ where: { name }, update: {}, create: { name } })).id;
  }

  // ---------- option library: everything the products use, plus requests waiting for a decision ----------
  const libraryValue = async (option: string, value: string, status: 'APPROVED' | 'PENDING' | 'REJECTED' = 'APPROVED', requestedBySellerId?: string, rejectionReason?: string) => {
    const nameKey = option.toLowerCase();
    const def = await prisma.optionDefinition.upsert({ where: { nameKey }, update: {}, create: { name: option, nameKey, status: status === 'REJECTED' ? 'APPROVED' : status, requestedBySellerId } });
    const valueKey = value.toLowerCase();
    const position = await prisma.optionDefinitionValue.count({ where: { definitionId: def.id } });
    await prisma.optionDefinitionValue.upsert({
      where: { definitionId_valueKey: { definitionId: def.id, valueKey } }, update: {},
      create: { definitionId: def.id, value, valueKey, position, status, requestedBySellerId, rejectionReason },
    });
  };

  // ---------- package features and bank details ----------
  if (!(await prisma.packageFeature.count())) {
    const rows: [string, string, Record<string, boolean | string>][] = [
      ['Product listings', 'Catalogue', { Silver: 'Up to 100', Gold: 'Up to 1,000', Platinum: 'Unlimited', Enterprise: 'Unlimited' }],
      ['Promotions', 'Catalogue', { Silver: true, Gold: true, Platinum: true, Enterprise: true }],
      ['Shopee, Lazada and TikTok orders', 'Orders', { Silver: true, Gold: true, Platinum: true, Enterprise: true }],
      ['Warehouse storage', 'Fulfilment', { Silver: 'Pay per pickup', Gold: true, Platinum: true, Enterprise: true }],
      ['Sales reports', 'Reports', { Silver: false, Gold: true, Platinum: true, Enterprise: true }],
      ['Dedicated account manager', 'Support', { Silver: false, Gold: false, Platinum: true, Enterprise: true }],
    ];
    for (const [i, [label, groupName, per]] of rows.entries()) {
      const f = await prisma.packageFeature.create({ data: { label, groupName, displayOrder: i } });
      for (const [pkgName, v] of Object.entries(per)) {
        if (!packages[pkgName]) continue;
        await prisma.packageFeatureLink.create({ data: { packageId: packages[pkgName].id, featureId: f.id, included: v !== false, note: typeof v === 'string' ? v : null } });
      }
    }
  }
  if (!(await prisma.paymentInstruction.count())) {
    await prisma.paymentInstruction.create({ data: { bankName: 'Demo Bank Berhad', accountName: '24Dokan Marketplace Sdn Bhd (Demo)', accountNumber: '5140 0000 1234', referenceHint: 'Use your store name as the payment reference' } });
  }

  // ---------- sellers, their profiles, subscriptions and products ----------
  type SkuInfo = { id: string; code: string; productId: string; productName: string; label: string; sellerKey: string; priceMinor: number; percent: number; demand: number; stock: number };
  const skus: SkuInfo[] = [];
  const sellerIds: Record<string, string> = {};
  const productIds: Record<string, string> = {};
  const productStatusByKey: Record<string, ProductStatus> = {};
  let sellerIndex = 0;

  for (const s of SELLERS) {
    sellerIndex++;
    // days since the seller joined: established sellers well before the opening stock, new ones recently
    const joined = s.status === 'PENDING' ? 2 : s.sub === 'AWAITING_PAYMENT' ? 6 : 100 - sellerIndex * 3;
    const seller = await prisma.seller.create({
      data: {
        name: s.name, slug: s.slug, status: s.status, statusReason: s.statusReason, createdAt: ago(s.key === 'KC' ? 480 : joined),
        metaTitle: s.status === 'APPROVED' ? `${s.name} | Official store on 24Dokan` : null,
        metaDescription: s.status === 'APPROVED' ? `Shop ${s.name} on 24Dokan. Fast delivery across Malaysia from our own warehouses.` : null,
      },
    });
    sellerIds[s.key] = seller.id;
    await prisma.user.create({ data: { email: s.email, passwordHash: hash, role: 'SELLER', sellerId: seller.id, name: `${s.person[0]} ${s.person[1]}`, createdAt: ago(joined) } });

    // logo and store share picture
    const logoMedia = await picture(seller.id, initials(s.name, 2), s.colour);
    await prisma.seller.update({ where: { id: seller.id }, data: { logoMediaId: logoMedia.id, shareImageMediaId: s.status === 'APPROVED' ? logoMedia.id : null } });

    // store profile. Made-up numbers only.
    if (s.profile !== 'none') {
      const n = 1000 + sellerIndex * 137;
      const full = s.profile === 'full';
      await prisma.sellerProfile.create({
        data: {
          sellerId: seller.id,
          contactFirstName: s.person[0], contactLastName: s.person[1], idNumber: full ? `900${sellerIndex}0${sellerIndex}-14-${n}` : null,
          contactEmail: s.email, contactPhone: `+60 12-000 ${n}`,
          legalName: s.legal, sstNumber: full ? `W10-0000-${n}0000` : null, sellerType: 'Company', companyAddress: s.address, country: 'Malaysia', state: s.state, city: s.city, postcode: s.postcode,
          womanOwned: ['Nurul', 'Mei', 'Siti', 'Farah', 'Aisyah', 'Grace'].includes(s.person[0]), malaysianOwned: true,
          bankName: full ? s.bank : null, bankAddress: full ? `${s.city}, ${s.state}` : null, bankAccountName: full ? s.legal : null, bankAccountNumber: full ? `0000${n}${sellerIndex}0000` : null,
          storeUrl: `https://${s.slug}.example.com`, productCategory: s.products[0]?.category ?? 'Other', productCountRange: '11-50', stockedInMalaysia: true, cartSystem: pick(['Shopify', 'WooCommerce', 'None']),
          techContactTitle: 'Mr/Ms', techContactName: `${s.person[0]} ${s.person[1]}`, techContactEmail: s.email, techContactMobile: `+60 12-000 ${n}`,
          tinNumber: full ? `C${n}0000${sellerIndex}0` : null, einvoiceContactName: full ? `${s.person[0]} ${s.person[1]}` : null, einvoiceEmail: full ? s.email : null,
          completedAt: full ? ago(joined - 1) : null,
        },
      });
    }

    // subscription history and payments
    const pkg = packages[s.pkg];
    const price = pkg.priceMinor ?? 0;
    if (s.sub === 'ACTIVE') {
      if (s.key === 'KC') {
        // an earlier plan that was replaced by the current one
        const old = await prisma.subscription.create({ data: { sellerId: seller.id, packageId: packages.Silver.id, status: 'EXPIRED', startsAt: ago(470), endsAt: ago(joined - 2), createdAt: ago(472) } });
        await prisma.subscriptionPayment.create({ data: { subscriptionId: old.id, amountMinor: packages.Silver.priceMinor ?? 0, currency: 'MYR', reference: 'KOPI-2025', confirmedById: admin.id, confirmedAt: ago(470) } });
      }
      const sub = await prisma.subscription.create({ data: { sellerId: seller.id, packageId: pkg.id, status: 'ACTIVE', startsAt: ago(joined - 2), endsAt: ahead(365 - joined), createdAt: ago(joined) } });
      await prisma.subscriptionPayment.create({ data: { subscriptionId: sub.id, amountMinor: price, currency: pkg.currency, reference: `${s.key}-${String(sellerIndex).padStart(4, '0')}`, confirmedById: admin.id, confirmedAt: ago(joined - 2) } });
    } else {
      await prisma.subscription.create({ data: { sellerId: seller.id, packageId: pkg.id, status: s.sub, createdAt: ago(s.sub === 'PENDING_APPROVAL' ? 1 : 4) } });
    }

    // products
    for (const p of s.products) {
      const status = p.status ?? 'APPROVED';
      const live = status === 'APPROVED' || status === 'PENDING_REVISION';
      const created = ago(Math.max(1, joined - between(3, 8)));
      const product = await prisma.product.create({
        data: {
          sellerId: seller.id, categoryId: categories[p.category], name: p.name, description: p.description, status, receivable: live, createdAt: created,
          seoSlug: live ? `${slugify(p.name)}-${s.slug}` : null,
          metaTitle: live ? `${p.name} | ${s.name}` : null,
          metaDescription: live ? p.description.slice(0, 150) : null,
        },
      });
      productIds[p.key] = product.id;
      productStatusByKey[p.key] = status;

      // pictures: a cover and, for live products, a second one
      const cover = await picture(seller.id, initials(p.name), s.colour);
      await prisma.productMedia.create({ data: { productId: product.id, mediaId: cover.id, position: 0 } });
      if (live) {
        const second = await picture(seller.id, valueCode(p.options?.[0]?.[1][0] ?? s.key), s.colour);
        await prisma.productMedia.create({ data: { productId: product.id, mediaId: second.id, position: 1 } });
        await prisma.product.update({ where: { id: product.id }, data: { shareImageMediaId: cover.id } });
      }

      // features
      for (const [name, value] of Object.entries(p.features ?? {})) {
        await prisma.productFeature.create({ data: { productId: product.id, featureId: featureIds[name], value } });
      }

      // options, every combination as a variation
      const opts: { values: { id: string; value: string }[] }[] = [];
      for (const [i, [optName, values]] of (p.options ?? []).entries()) {
        const optionPending = status === 'PENDING' && optName === 'Scent'; // the seller asked for a new option
        for (const v of values) await libraryValue(optName, v, optionPending ? 'PENDING' : 'APPROVED', optionPending ? seller.id : undefined);
        const po = await prisma.productOption.create({ data: { productId: product.id, name: optName, position: i } });
        const vals = [];
        for (const [j, v] of values.entries()) vals.push(await prisma.productOptionValue.create({ data: { optionId: po.id, value: v, position: j } }));
        opts.push({ values: vals });
      }
      let combos: { id: string; value: string }[][] = [[]];
      for (const o of opts) combos = combos.flatMap((c) => o.values.map((v) => [...c, v]));
      for (const c of combos) {
        const code = c.length ? `${p.key}-${c.map((v) => valueCode(v.value)).join('-')}` : p.key;
        const priceMinor = p.prices?.[code] ?? p.price;
        const lowStockLevel = Math.max(3, Math.round((p.stock ?? 0) / 3)); // alert at about a third of a normal delivery
        const sku = await prisma.sku.create({ data: { productId: product.id, code, priceMinor, lowStockLevel, createdAt: created, values: { create: c.map((v) => ({ optionValueId: v.id })) } } });
        skus.push({ id: sku.id, code, productId: product.id, productName: p.name, label: c.map((v) => v.value).join(' / '), sellerKey: s.key, priceMinor, percent: rateOf[p.category], demand: p.demand ?? 1, stock: live ? p.stock ?? 0 : 0 });
      }

      // review history
      const ev = (action: string, at: Date, actorId: string, reason?: string) => prisma.approvalEvent.create({ data: { productId: product.id, action: action as never, actorId, reason, createdAt: at } });
      const sellerUser = await prisma.user.findFirstOrThrow({ where: { sellerId: seller.id } });
      if (status !== 'DRAFT') await ev('SUBMIT', created, sellerUser.id);
      if (live) await ev('APPROVE', ago(joined - between(9, 11)), pick([admin.id, reviewer.id]));
      if (status === 'REJECTED') await ev('REJECT', ago(between(2, 6)), reviewer.id, p.reject);
      if (status === 'PENDING_REVISION' && p.revision) {
        const productSkus = skus.filter((k) => k.productId === product.id);
        const newPrice = p.revision.priceChange;
        await prisma.productRevision.create({
          data: {
            productId: product.id, createdAt: ago(1),
            changes: {
              ...(p.revision.description ? { description: p.revision.description } : {}),
              ...(p.revision.name ? { name: p.revision.name } : {}),
              ...(newPrice ? { skus: productSkus.map((k) => ({ skuId: k.id, priceMinor: newPrice })) } : {}),
            },
          },
        });
        await ev('REVISION_SUBMIT', ago(1), sellerUser.id);
      }
    }
  }

  // more option library requests for the review screen
  await libraryValue('Colour', 'Burgundy', 'PENDING', sellerIds.UT);
  await libraryValue('Size', 'Biggest', 'REJECTED', sellerIds.UT, 'Use a real size such as XL or XXL.');
  const vibe = await prisma.optionDefinition.create({ data: { name: 'Vibe', nameKey: 'vibe', status: 'REJECTED', requestedBySellerId: sellerIds.RL, rejectionReason: 'Not a product option. Put this in the description instead.' } });
  await prisma.optionDefinitionValue.create({ data: { definitionId: vibe.id, value: 'Cosy', valueKey: 'cosy', status: 'REJECTED', requestedBySellerId: sellerIds.RL } });

  // ---------- warehouses ----------
  const kl = await prisma.warehouse.create({ data: { code: 'KL', name: 'KL Main Warehouse', city: 'Shah Alam', address: 'Lot 5, Jalan Industri 2, 40000 Shah Alam, Selangor', contact: 'Hafiz, 03-0000 1111', createdAt: ago(90) } });
  const pg = await prisma.warehouse.create({ data: { code: 'PG', name: 'Penang Hub', city: 'Bayan Lepas', address: '12 Jalan Perindustrian, 11900 Bayan Lepas', contact: 'Aiman, 04-000 2222', createdAt: ago(90) } });
  await prisma.warehouse.create({ data: { code: 'JB', name: 'Johor Bahru Hub', city: 'Johor Bahru', address: 'Opening next year', isActive: false, createdAt: ago(20) } });

  // Shelf for each variation: one letter per seller, numbered within the seller.
  const shelfOf: Record<string, string> = {};
  const shelfCount: Record<string, number> = {};
  for (const k of skus) {
    const letter = String.fromCharCode(65 + Object.keys(sellerIds).indexOf(k.sellerKey));
    shelfCount[letter] = (shelfCount[letter] ?? 0) + 1;
    shelfOf[k.id] = `${letter}-${String(Math.ceil(shelfCount[letter] / 2)).padStart(2, '0')}`;
  }
  const liveSkus = skus.filter((k) => k.stock > 0);

  // ---------- day by day: deliveries, orders, packing, shipping, returns ----------
  let inboundNo = 0;
  let orderNo = 10000;
  let returnNo = 2000;
  type Line = { itemId: string; sku: SkuInfo; qty: number; allocs: { location: string; qty: number }[] };
  type OpenOrder = { id: string; number: number; wh: string; lines: Line[]; plan: { day: number; action: 'PACK' | 'READY' | 'SHIP' | 'CANCEL' }[]; packed: boolean; shipped: boolean; cancelled: boolean; sellerKey: string; shippedAt?: Date; itemsMinor: number; commissionMinor: number };
  const orders: OpenOrder[] = [];
  type PendingReturn = { code: string; day: number; skuId: string; wh: string; location: string; qty: number; outcome: 'RESTOCKED' | 'DAMAGED' | 'SELLER_CHECK' };
  const inspections: PendingReturn[] = [];
  const scheduledReturns: { day: number; order: OpenOrder }[] = [];

  const receive = async (sellerKey: string, wh: { id: string }, day: number, lines: { sku: SkuInfo; good: number; damaged?: number; location?: string }[], note?: string) => {
    if (!lines.length) return;
    const code = `IN-${String(++inboundNo).padStart(4, '0')}`;
    const at = ago(day, 3);
    const who = wh.id === pg.id ? aiman.id : hafiz.id;
    await prisma.inboundShipment.create({
      data: {
        code, sellerId: sellerIds[sellerKey], warehouseId: wh.id, expectedDate: at, status: 'RECEIVED', receivedAt: at, note, createdById: admin.id, createdAt: ago(day + 4),
        lines: { create: lines.map((l) => ({ skuId: l.sku.id, expectedQty: l.good + (l.damaged ?? 0), receivedQty: l.good, damagedQty: l.damaged ?? 0, location: l.location ?? shelfOf[l.sku.id] })) },
      },
    });
    for (const l of lines) {
      const loc = l.location ?? shelfOf[l.sku.id];
      if (l.good) await move(l.sku.id, wh.id, loc, 'RECEIVED', { onHand: l.good }, code, at, undefined, who);
      if (l.damaged) await move(l.sku.id, wh.id, loc, 'RECEIVED', { quarantine: l.damaged }, code, at, 'Damaged on arrival', who);
    }
  };

  const sellable = async (skuId: string, wh: string) => {
    const rows = await prisma.stockLevel.findMany({ where: { skuId, warehouseId: wh }, select: { id: true, location: true, onHand: true, reserved: true } });
    return { rows, total: rows.reduce((n, r) => n + r.onHand - r.reserved, 0) };
  };

  const customers: [string, string, string][] = [
    ['Aina Rahman', '012-000 1001', '12 Jalan Bunga Raya, 50300 Kuala Lumpur'], ['Tan Wei Ming', '019-000 1002', '8 Lorong Cempaka, 10450 George Town, Penang'],
    ['Nurul Huda', '017-000 1003', '45 Jalan Setia 3, 81100 Johor Bahru'], ['Daniel Lee', '016-000 1004', '3 Persiaran Hijau, 47500 Subang Jaya'],
    ['Siti Aminah', '013-000 1005', '22 Jalan Pantai, 88000 Kota Kinabalu'], ['Arjun Nair', '011-000 1006', '17 Jalan Ampang, 50450 Kuala Lumpur'],
    ['Lim Hui Min', '012-000 1007', '6 Jalan Tun Abdul Razak, 30100 Ipoh'], ['Hafizah Omar', '019-000 1008', '29 Jalan Kenari, 43300 Seri Kembangan'],
    ['Chong Kar Wai', '016-000 1009', '88 Jalan Bukit Bintang, 55100 Kuala Lumpur'], ['Priya Devi', '017-000 1010', '4 Lorong Delima, 11700 Gelugor, Penang'],
    ['Muhammad Irfan', '013-000 1011', '15 Jalan Sri Pinang, 93200 Kuching'], ['Wong Mei Ling', '011-000 1012', '31 Jalan Melaka Raya, 75000 Melaka'],
  ];
  const sources = ['SHOPEE', 'SHOPEE', 'SHOPEE', 'LAZADA', 'LAZADA', 'TIKTOK', 'TIKTOK', 'STOREFRONT'];
  const sellerWeight: Record<string, number> = { NB: 3, UT: 2.5, KC: 3, LS: 1.5, GL: 2.5, RL: 1.5, GE: 0.4 };
  const orderEvent = (orderId: string, action: string, at: Date, note?: string, userId = pick(workers)) => prisma.orderEvent.create({ data: { orderId, action, userId, note, createdAt: at } });

  const placeOrder = async (day: number) => {
    const sellerKey = weighted(Object.keys(sellerWeight).filter((k) => k !== 'GE' || day > 20), (k) => sellerWeight[k]); // Glow Express stopped selling when suspended
    const candidates = liveSkus.filter((k) => k.sellerKey === sellerKey);
    const wanted: { sku: SkuInfo; qty: number }[] = [];
    const lineCount = chance(0.65) ? 1 : chance(0.7) ? 2 : 3;
    for (let i = 0; i < lineCount; i++) {
      const sku = weighted(candidates, (k) => k.demand);
      if (!wanted.some((w) => w.sku.id === sku.id)) wanted.push({ sku, qty: chance(0.75) ? 1 : chance(0.7) ? 2 : 3 });
    }
    // Penang ships about one order in five when it has the stock, otherwise KL
    const linesAt = async (whId: string) => {
      const out: { sku: SkuInfo; qty: number; rows: Awaited<ReturnType<typeof sellable>>['rows'] }[] = [];
      for (const w of wanted) { const st = await sellable(w.sku.id, whId); if (st.total >= w.qty) out.push({ ...w, rows: st.rows }); }
      return out;
    };
    let wh = chance(0.2) ? pg.id : kl.id;
    let lines = await linesAt(wh);
    if (!lines.length && wh === pg.id) { wh = kl.id; lines = await linesAt(wh); }
    if (!lines.length) return; // sold out: the customer could not buy

    const number = ++orderNo;
    const source = pick(sources);
    const c = pick(customers);
    const placedAt = ago(day, between(2, 12));
    const itemsMinor = lines.reduce((n, l) => n + l.sku.priceMinor * l.qty, 0);
    const commissionMinor = lines.reduce((n, l) => n + commissionOf(l.sku.priceMinor, l.qty, l.sku.percent), 0);
    const shippingMinor = itemsMinor >= 15000 ? 0 : pick([490, 600, 800]);
    const discountMinor = chance(0.2) ? pick([300, 500, 1000]) : 0;
    const order = await prisma.order.create({
      data: {
        number, source: source as never, externalRef: source === 'STOREFRONT' ? null : `${source.slice(0, 2)}${260000000 + number * 7}`,
        sellerId: sellerIds[sellerKey], warehouseId: wh, status: 'TO_PACK', customerName: c[0], customerPhone: c[1], address: c[2],
        itemsMinor, shippingMinor, discountMinor, totalMinor: itemsMinor + shippingMinor - discountMinor, commissionMinor, placedAt, createdAt: placedAt,
        note: chance(0.08) ? pick(['Please wrap as a gift', 'Call before delivery', 'Leave with the guard house']) : null,
        createdById: source === 'STOREFRONT' ? admin.id : pick(workers),
      },
    });
    await orderEvent(order.id, 'CREATED', placedAt, source === 'STOREFRONT' ? undefined : `Imported from ${source[0] + source.slice(1).toLowerCase()}`);
    const label = `#${number}`;
    const open: OpenOrder = { id: order.id, number, wh, lines: [], plan: [], packed: false, shipped: false, cancelled: false, sellerKey, itemsMinor, commissionMinor };
    for (const l of lines) {
      const item = await prisma.orderItem.create({ data: { orderId: order.id, skuId: l.sku.id, productName: l.sku.productName, variationLabel: l.sku.label, skuCode: l.sku.code, qty: l.qty, unitPriceMinor: l.sku.priceMinor, commissionPercent: l.sku.percent } });
      const plan = planAllocation(l.rows, l.qty);
      const allocs = [];
      for (const a of plan.allocations) {
        const row = l.rows.find((r) => r.id === a.stockLevelId)!;
        await move(l.sku.id, wh, row.location, 'RESERVED', { reserved: a.qty }, label, placedAt);
        await prisma.stockAllocation.create({ data: { orderItemId: item.id, stockLevelId: row.id, qty: a.qty } });
        allocs.push({ location: row.location, qty: a.qty });
      }
      open.lines.push({ itemId: item.id, sku: l.sku, qty: l.qty, allocs });
    }
    // What happens next, by day. Steps that fall in the future have not happened yet, so recent orders stay open.
    const r = rand();
    if (day >= 3 && day <= 6 && chance(0.12)) { /* forgotten in the warehouse: still waiting to be packed */ }
    else if (r < 0.035) open.plan.push({ day, action: 'CANCEL' }); // cancelled before packing
    else if (day >= 4 && day <= 8 && chance(0.1)) open.plan.push({ day: day - 1, action: 'PACK' }); // packed but the courier never came
    else {
      const packDay = day - (chance(0.15) ? 0 : chance(0.75) ? 1 : 2);
      open.plan.push({ day: packDay, action: 'PACK' });
      if (r < 0.065) open.plan.push({ day: packDay - 1, action: 'CANCEL' }); // cancelled after packing
      else {
        const readyDay = packDay - (chance(0.4) ? 0 : 1);
        open.plan.push({ day: readyDay, action: 'READY' }, { day: readyDay - 1, action: 'SHIP' });
      }
    }
    orders.push(open);
  };

  const cancelReasons = ['Customer changed their mind', 'Customer ordered the wrong variation', 'Address could not be reached', 'Duplicate order from the marketplace', 'Payment was not completed'];
  // Who collects the parcel. About 1 in 25 shipped orders has no courier written down, so the check for that has something to find.
  const COURIERS: [string, string][] = [['J&T Express', 'JT'], ['Ninja Van', 'NV'], ['Pos Laju', 'EP'], ['SPX Express', 'MY']];
  const couriers = new Map<string, { courier: string | null; trackingNo: string | null }>();
  const courierFor = (o: OpenOrder) => {
    if (couriers.has(o.id)) return couriers.get(o.id)!;
    const [name, prefix] = pick(COURIERS);
    const given = chance(0.04) ? { courier: null, trackingNo: null } : { courier: name, trackingNo: `${prefix}${String(between(10000000, 99999999))}${String(o.number).slice(-4)}` };
    couriers.set(o.id, given);
    return given;
  };
  const runStep = async (o: OpenOrder, action: 'PACK' | 'READY' | 'SHIP' | 'CANCEL', day: number) => {
    const at = ago(day, rand());
    const label = `#${o.number}`;
    const who = o.wh === pg.id ? aiman.id : pick(workers);
    if (action === 'PACK') {
      await prisma.order.update({ where: { id: o.id }, data: { status: 'PACKED', packedAt: at } });
      await orderEvent(o.id, 'PACKED', at, undefined, who);
      o.packed = true;
    } else if (action === 'READY') {
      await prisma.order.update({ where: { id: o.id }, data: { status: 'WAITING_PICKUP', ...courierFor(o) } });
      await orderEvent(o.id, 'READY_FOR_PICKUP', at, undefined, who);
    } else if (action === 'SHIP') {
      for (const l of o.lines) for (const a of l.allocs) await move(l.sku.id, o.wh, a.location, 'SHIPPED', { onHand: -a.qty, reserved: -a.qty }, label, at, undefined, who);
      await prisma.stockAllocation.deleteMany({ where: { orderItemId: { in: o.lines.map((l) => l.itemId) } } });
      const given = couriers.get(o.id) ?? courierFor(o);
      await prisma.order.update({ where: { id: o.id }, data: { status: 'SHIPPED', shippedAt: at, ...given } });
      await orderEvent(o.id, 'SHIPPED', at, given.courier ? `Collected by ${given.courier}` : undefined, who);
      o.shipped = true;
      o.shippedAt = at;
      if (chance(0.09) && day >= 2) scheduledReturns.push({ day: day - between(2, Math.min(6, day)), order: o });
    } else {
      const reason = pick(cancelReasons);
      for (const l of o.lines) {
        for (const a of l.allocs) {
          if (o.packed) {
            // packed units go to inspection and wait for a check
            await move(l.sku.id, o.wh, a.location, 'RETURNED', { onHand: -a.qty, reserved: -a.qty, inspection: a.qty }, label, at, reason, who);
            const code = `R-${++returnNo}`;
            await prisma.returnRecord.create({ data: { code, orderId: o.id, orderItemId: l.itemId, skuId: l.sku.id, warehouseId: o.wh, qty: a.qty, location: a.location, reason: `Order cancelled after packing: ${reason}`, createdById: who, receivedAt: at } });
            inspections.push({ code, day: day - 1, skuId: l.sku.id, wh: o.wh, location: a.location, qty: a.qty, outcome: 'RESTOCKED' });
          } else await move(l.sku.id, o.wh, a.location, 'RELEASED', { reserved: -a.qty }, label, at, reason, who);
        }
      }
      await prisma.stockAllocation.deleteMany({ where: { orderItemId: { in: o.lines.map((l) => l.itemId) } } });
      await prisma.order.update({ where: { id: o.id }, data: { status: 'CANCELLED', cancelReason: reason, cancelledAt: at } });
      await orderEvent(o.id, 'CANCELLED', at, reason, who);
      o.cancelled = true;
    }
  };

  const returnReasons: [string, 'RESTOCKED' | 'DAMAGED' | 'SELLER_CHECK'][] = [
    ['Did not fit', 'RESTOCKED'], ['Customer received the wrong item', 'RESTOCKED'], ['Changed mind, unopened', 'RESTOCKED'],
    ['Did not like it, unused', 'RESTOCKED'], ['Arrived damaged', 'DAMAGED'], ['Seal broken', 'DAMAGED'], ['Colour different from the photo', 'SELLER_CHECK'],
  ];
  const receiveReturn = async (o: OpenOrder, day: number) => {
    const l = pick(o.lines);
    const a = l.allocs[0];
    const qty = 1;
    const [reason, picked] = pick(returnReasons);
    const outcome = picked === 'SELLER_CHECK' && day > 12 ? 'RESTOCKED' : picked; // old cases were long ago settled with the seller
    const code = `R-${++returnNo}`;
    const at = ago(day, 4);
    await move(l.sku.id, o.wh, a.location, 'RETURNED', { inspection: qty }, code, at, reason, hafiz.id);
    await prisma.returnRecord.create({ data: { code, orderId: o.id, orderItemId: l.itemId, skuId: l.sku.id, warehouseId: o.wh, qty, location: a.location, reason, receivedAt: at, createdById: hafiz.id } });
    await orderEvent(o.id, 'RETURN_RECEIVED', at, `${code}: ${qty} unit(s)`, hafiz.id);
    if (!(day >= 5 && day <= 12 && chance(0.25))) inspections.push({ code, day: day - between(0, 2), skuId: l.sku.id, wh: o.wh, location: a.location, qty, outcome }); // some are forgotten
  };
  const inspect = async (p: PendingReturn) => {
    const at = ago(p.day, 1);
    const notes = { RESTOCKED: 'Checked, as new. Back on the shelf.', DAMAGED: 'Not sellable, moved to quarantine.', SELLER_CHECK: 'Asked the seller to decide.' };
    if (p.outcome === 'RESTOCKED') await move(p.skuId, p.wh, p.location, 'RESTOCKED', { inspection: -p.qty, onHand: p.qty }, p.code, at, notes.RESTOCKED, hafiz.id);
    if (p.outcome === 'DAMAGED') await move(p.skuId, p.wh, p.location, 'DAMAGED', { inspection: -p.qty, quarantine: p.qty }, p.code, at, notes.DAMAGED, hafiz.id);
    await prisma.returnRecord.update({
      where: { code: p.code },
      data: { status: p.outcome, inspectionNote: notes[p.outcome], ...(p.outcome !== 'SELLER_CHECK' ? { inspectedAt: at, inspectedById: hafiz.id } : {}) },
    });
  };

  // Deliveries: everything at the start, restocks for popular items, and small Penang batches.
  const bySeller = (key: string) => liveSkus.filter((k) => k.sellerKey === key);
  const deliveries: Record<number, () => Promise<void>> = {
    [HISTORY_DAYS + 2]: async () => {
      for (const key of Object.keys(sellerWeight)) {
        const lines = bySeller(key).map((k, i) => ({ sku: k, good: k.stock, damaged: i === 0 && key === 'NB' ? 2 : undefined }));
        await receive(key, kl, HISTORY_DAYS + 2, lines, 'Opening stock');
      }
    },
    [HISTORY_DAYS]: async () => {
      for (const key of ['NB', 'KC', 'GL', 'UT']) await receive(key, pg, HISTORY_DAYS, bySeller(key).filter((k) => k.demand >= 2).map((k) => ({ sku: k, good: Math.ceil(k.stock / 3), location: `P-${shelfOf[k.id]}` })), 'Stock for the Penang hub');
    },
    32: async () => {
      for (const key of ['NB', 'UT', 'KC', 'GL', 'LS', 'RL']) await receive(key, kl, 32, bySeller(key).filter((k) => k.demand >= 1.5).map((k) => ({ sku: k, good: Math.ceil(k.stock * 0.8), damaged: chance(0.1) ? 1 : undefined })), 'Monthly restock');
    },
    12: async () => {
      for (const key of ['NB', 'KC', 'UT']) await receive(key, kl, 12, bySeller(key).filter((k) => k.demand >= 2.5).map((k) => ({ sku: k, good: Math.ceil(k.stock * 0.6) })), 'Top up before the 12.12 sale');
    },
  };

  // Stock checks and corrections on the shelves.
  const corrections: Record<number, () => Promise<void>> = {
    40: async () => { const k = liveSkus.find((x) => x.code === 'UT-TEE-S')!; await move(k.id, kl.id, shelfOf[k.id], 'ADJUSTED', { onHand: 3 }, 'Stock count', ago(40, 2), 'Cycle count: three more found than recorded', hafiz.id); },
    27: async () => { const k = liveSkus.find((x) => x.code === 'NB-DSS')!; const st = await sellable(k.id, kl.id); if (st.total >= 1) await move(k.id, kl.id, shelfOf[k.id], 'ADJUSTED', { onHand: -1 }, 'Lost', ago(27, 2), 'One unit missing after a shelf check', hafiz.id); },
    18: async () => { const k = liveSkus.find((x) => x.code === 'RL-CMS-WHI')!; const st = await sellable(k.id, kl.id); if (st.total >= 1) await move(k.id, kl.id, shelfOf[k.id], 'DAMAGED', { onHand: -1, quarantine: 1 }, 'Damaged', ago(18, 2), 'Mug chipped, found while picking', hafiz.id); },
    9: async () => { const k = liveSkus.find((x) => x.code === 'KC-KBB')!; const st = await sellable(k.id, kl.id); if (st.total >= 2) await move(k.id, kl.id, shelfOf[k.id], 'ADJUSTED', { onHand: -2 }, 'Expired', ago(9, 2), 'Two packs past their best before date', hafiz.id); },
  };

  for (let day = HISTORY_DAYS + 2; day >= 0; day--) {
    await deliveries[day]?.();
    await corrections[day]?.();
    // new orders (placed 2 to 12 hours before the day ends), then the steps planned for today, oldest orders first
    if (day <= HISTORY_DAYS) {
      const weekend = [0, 6].includes(ago(day).getDay());
      const sale = day <= 3; // a busy few days at the end, so there is plenty to pack
      const count = between(2, 4) + (weekend ? 2 : 0) + (sale ? 3 : 0) + (day <= 1 ? 4 : 0);
      for (let i = 0; i < count; i++) await placeOrder(day);
    }
    for (const o of orders) for (const step of o.plan.filter((p) => p.day === day)) if (!o.cancelled) await runStep(o, step.action, day);
    for (const r of scheduledReturns.filter((x) => x.day === day)) await receiveReturn(r.order, day);
    for (const p of inspections.filter((x) => x.day === day)) await inspect(p);
  }

  // Make sure every return state shows up at least once.
  const shippedOrders = orders.filter((o) => o.shipped && o.wh === kl.id);
  const ensureReturn = async (outcome: 'TO_INSPECT' | 'SELLER_CHECK', want: number, nth: number) => {
    if ((await prisma.returnRecord.count({ where: { status: outcome } })) >= want) return;
    const o = shippedOrders[shippedOrders.length - 5 - nth];
    if (!o) return;
    const l = o.lines[0];
    const code = `R-${++returnNo}`;
    await move(l.sku.id, o.wh, l.allocs[0].location, 'RETURNED', { inspection: 1 }, code, ago(0, 3), 'Customer received the wrong item', hafiz.id);
    await prisma.returnRecord.create({ data: { code, orderId: o.id, orderItemId: l.itemId, skuId: l.sku.id, warehouseId: o.wh, qty: 1, location: l.allocs[0].location, reason: outcome === 'SELLER_CHECK' ? 'Colour different from the photo' : 'Customer received the wrong item', status: outcome, inspectionNote: outcome === 'SELLER_CHECK' ? 'Asked the seller to decide.' : null, receivedAt: ago(0, 3), createdById: hafiz.id } });
    await orderEvent(o.id, 'RETURN_RECEIVED', ago(0, 3), `${code}: 1 unit(s)`, hafiz.id);
  };
  for (let i = 0; i < 3; i++) await ensureReturn('TO_INSPECT', 3, i * 2);
  await ensureReturn('SELLER_CHECK', 1, 7);

  // One variation sold out completely, so "out of stock" can be tested.
  {
    const k = liveSkus.find((x) => x.code === 'GL-PST-BLA')!;
    for (const wh of [kl.id, pg.id]) {
      const st = await sellable(k.id, wh);
      for (const r of st.rows) if (r.onHand - r.reserved > 0) await move(k.id, wh, r.location, 'ADJUSTED', { onHand: -(r.onHand - r.reserved) }, 'Stock count', ago(0, 5), 'Stock count: none left on the shelf', hafiz.id);
    }
  }

  // ---------- deliveries still to come, and one that was called off ----------
  const expected = async (sellerKey: string, wh: { id: string }, inDays: number, lines: [string, number][], note?: string, status: 'EXPECTED' | 'CANCELLED' = 'EXPECTED') => {
    const code = `IN-${String(++inboundNo).padStart(4, '0')}`;
    await prisma.inboundShipment.create({
      data: {
        code, sellerId: sellerIds[sellerKey], warehouseId: wh.id, expectedDate: inDays >= 0 ? ahead(inDays) : ago(-inDays), status, note, createdById: admin.id, createdAt: ago(3),
        lines: { create: lines.map(([c, q]) => ({ skuId: skus.find((k) => k.code === c)!.id, expectedQty: q })) },
      },
    });
  };
  await expected('UT', kl, 2, [['UT-TEE-M', 60], ['UT-LOS-L-NAV', 20], ['UT-WDR-M', 15]], 'Restock for the weekend sale');
  await expected('GL', kl, 5, [['GL-PST-BLA', 30], ['GL-CHG', 40]], 'Phone stands are sold out');
  await expected('KC', pg, 0, [['KC-KOB', 40]], 'Arriving today');
  await expected('LS', kl, -1, [['LS-WSR', 10]], 'Late. Seller says the courier lost a day');
  await expected('RL', kl, -10, [['RL-BCB', 20]], 'Seller cancelled, supplier ran out', 'CANCELLED');

  // ---------- marketplace sync: most variations were sent yesterday, some have changed since ----------
  for (const k of liveSkus) {
    if (chance(0.15)) continue; // never sent
    const rows = await prisma.stockLevel.findMany({ where: { skuId: k.id } });
    const now = rows.reduce((n, r) => n + r.onHand - r.reserved, 0);
    const synced = chance(0.6) ? now : Math.max(0, now + pick([-5, -2, 3, 6, 10]));
    await prisma.marketplaceSync.create({ data: { skuId: k.id, syncedQty: synced, syncedAt: ago(1, between(1, 8)) } });
  }

  // ---------- seller payouts ----------
  // Each seller's older shipped orders were paid out in batches; the last two weeks are still to be paid.
  let settlementNo = 0;
  const settle = async (sellerKey: string, fromDays: number, toDays: number, status: 'PAID' | 'PENDING', note?: string) => {
    const batch = orders.filter((o) => o.sellerKey === sellerKey && o.shipped && !o.cancelled && o.shippedAt && o.shippedAt <= ago(toDays) && o.shippedAt > ago(fromDays));
    if (!batch.length) return;
    const t = settlementTotals(batch);
    const code = `S-${String(++settlementNo).padStart(4, '0')}`;
    const upTo = ago(toDays);
    const paidAt = ago(toDays - 2);
    const st = await prisma.settlement.create({
      data: {
        code, sellerId: sellerIds[sellerKey], status, ...t, upTo, note, createdById: kavitha.id, createdAt: ago(toDays - 1),
        ...(status === 'PAID' ? { paidAt, paidById: kavitha.id, paymentRef: `FPX${between(10000000, 99999999)}` } : {}),
      },
    });
    await prisma.order.updateMany({ where: { id: { in: batch.map((o) => o.id) } }, data: { settlementId: st.id } });
    for (const o of batch) o.shippedAt = undefined; // each order goes into one payout only
  };
  for (const key of ['NB', 'UT', 'KC', 'LS', 'GL']) await settle(key, 80, 30, 'PAID', 'Monthly payout');
  for (const key of ['NB', 'UT', 'KC']) await settle(key, 30, 16, 'PAID', 'Fortnightly payout');
  await settle('GL', 30, 16, 'PENDING', 'Waiting for the bank transfer');
  await settle('LS', 30, 16, 'PENDING');
  await settle('GE', 80, 20, 'PAID', 'Final payout before the account was suspended');
  await settle('RL', 80, 32, 'PAID', 'Monthly payout');
  // Rumah Living has not been paid for a while, so the "sellers waiting to be paid" check has something to show.
  const cancelled = orders.filter((o) => o.sellerKey === 'UT' && o.shipped && o.shippedAt).slice(0, 3);
  if (cancelled.length) {
    const t = settlementTotals(cancelled);
    await prisma.settlement.create({
      data: { code: `S-${String(++settlementNo).padStart(4, '0')}`, sellerId: sellerIds.UT, status: 'CANCELLED', ...t, upTo: ago(12), note: 'Bank details were wrong', createdById: kavitha.id, createdAt: ago(10), cancelledAt: ago(9), cancelReason: 'The seller changed bank account. Payout will be made again once the new account is confirmed.' },
    });
  }

  // ---------- seller team logins ----------
  const teamMember = async (email: string, name: string, sellerKey: string, isActive = true) =>
    prisma.user.create({ data: { email, passwordHash: hash, role: 'SELLER', sellerId: sellerIds[sellerKey], name, isActive, createdAt: ago(40) } });
  await teamMember('nur.packer@example.com', 'Farah (packing)', 'NB');
  await teamMember('nur.admin@example.com', 'Adam (accounts)', 'NB');
  await teamMember('nur.old@example.com', 'Left the company', 'NB', false);
  await teamMember('urban.helper@example.com', 'Chloe (customer service)', 'UT');

  // ---------- promotions ----------
  const promo = (sellerKey: string, productKey: string, name: string, type: 'PERCENT' | 'FIXED', value: number, startsAt: Date, endsAt: Date, status: 'APPROVED' | 'PENDING' | 'REJECTED' | 'CANCELLED', extra: { skuCode?: string; rejectReason?: string } = {}) =>
    prisma.promotion.create({
      data: {
        sellerId: sellerIds[sellerKey], productId: productIds[productKey], skuId: extra.skuCode ? skus.find((k) => k.code === extra.skuCode)!.id : null,
        name, type, value, startsAt, endsAt, status, rejectReason: extra.rejectReason,
        decidedById: status === 'APPROVED' || status === 'REJECTED' ? reviewer.id : null, decidedAt: status === 'APPROVED' || status === 'REJECTED' ? ago(3) : null,
        createdAt: ago(5),
      },
    });
  await promo('NB', 'NB-HFC', '12.12 Skincare sale', 'PERCENT', 15, ago(2), ahead(12), 'APPROVED');
  await promo('KC', 'KC-KOB', 'Coffee week', 'FIXED', 400, ago(1), ahead(6), 'APPROVED');
  await promo('GL', 'GL-WEB', 'Earbuds launch price', 'PERCENT', 20, ago(30), ago(16), 'APPROVED'); // ended
  await promo('UT', 'UT-LOS', 'Weekend overshirt deal', 'FIXED', 2000, ahead(2), ahead(9), 'PENDING');
  await promo('LS', 'LS-BMS', 'New parents bundle', 'PERCENT', 10, ahead(1), ahead(30), 'PENDING', { skuCode: 'LS-BMS-WHI' });
  await promo('RL', 'RL-CMS', 'Year end home sale', 'PERCENT', 25, ahead(20), ahead(35), 'PENDING');
  await promo('KC', 'KC-CBP', 'Half price cold brew', 'PERCENT', 50, ahead(1), ahead(5), 'REJECTED', { skuCode: 'KC-CBP-12BOT', rejectReason: 'A 50% discount would take the price below cost. Please keep it to 30% or less.' });
  await promo('UT', 'UT-TEE', 'Tee 3 for 2', 'PERCENT', 33, ago(10), ago(3), 'CANCELLED');

  // ---------- currency history ----------
  await prisma.exchangeRate.createMany({
    data: [
      { currency: 'SGD', rateToBase: 3.41, note: 'Demo rate', createdById: admin.id, createdAt: ago(60) },
      { currency: 'SGD', rateToBase: 3.44, note: 'Demo rate', createdById: admin.id, createdAt: ago(30) },
      { currency: 'SGD', rateToBase: 3.45, note: 'Demo rate', createdById: admin.id, createdAt: ago(2) },
      { currency: 'USD', rateToBase: 4.68, note: 'Demo rate', createdById: admin.id, createdAt: ago(45) },
      { currency: 'USD', rateToBase: 4.72, note: 'Demo rate', createdById: admin.id, createdAt: ago(2) },
      { currency: 'CNY', rateToBase: 0.65, note: 'Demo rate', createdById: admin.id, createdAt: ago(10) },
    ],
  });

  // ---------- translations (Malay) ----------
  const ms: [string, string, string, string][] = [
    ['category', categories.Beauty, 'name', 'Kecantikan'], ['category', categories.Fashion, 'name', 'Fesyen'], ['category', categories['Food & Drink'], 'name', 'Makanan & Minuman'],
    ['category', categories['Baby & Kids'], 'name', 'Bayi & Kanak-kanak'], ['category', categories.Electronics, 'name', 'Elektronik'], ['category', categories['Home & Living'], 'name', 'Rumah & Kediaman'],
    ['product', productIds['NB-HFC'], 'name', 'Krim Muka Pelembap'], ['product', productIds['KC-KOB'], 'name', 'Biji Kopi O 250g'], ['product', productIds['UT-TEE'], 'name', 'Baju-T Kapas'],
    ['package', packages.Gold.id, 'tagline', 'Tetapkan matlamat'],
  ];
  for (const [entityType, entityId, field, text] of ms) await prisma.translation.create({ data: { entityType, entityId, field, locale: 'ms', text } });

  // ---------- who looked at sensitive seller details ----------
  for (const key of ['NB', 'UT', 'GL']) await prisma.sellerProfileView.create({ data: { sellerId: sellerIds[key], userId: admin.id, createdAt: ago(between(1, 20)) } });


  // ---------- customers, baskets, marketing and affiliates ----------
  const groupRows = await Promise.all([
    prisma.userGroup.create({ data: { name: 'Retail', description: 'Everyday shoppers' } }),
    prisma.userGroup.create({ data: { name: 'VIP', description: 'Repeat customers who get early access to sales' } }),
    prisma.userGroup.create({ data: { name: 'Wholesale', description: 'Shops and cafes buying in bulk' } }),
    prisma.userGroup.create({ data: { name: 'Staff & friends', description: 'Team and family accounts', isActive: false } }),
  ]);
  const NAMES = ['Aisyah Rahman', 'Wei Jie Tan', 'Priya Nair', 'Farid Ismail', 'Siti Nurhaliza', 'Kumar Rajan', 'Michelle Lim', 'Hakim Zulkifli', 'Jasmine Wong', 'Arjun Singh', 'Nadia Hamid', 'Daniel Lee', 'Fatimah Yusof', 'Ravi Chandran', 'Chloe Ng', 'Izzat Karim', 'Mei Ting Goh', 'Syafiq Aziz', 'Deepa Menon', 'Alvin Chong', 'Zara Abdullah', 'Benjamin Ooi', 'Lina Mokhtar', 'Haziq Omar', 'Sharon Teo', 'Imran Shah', 'Yuki Tanaka', 'Amirul Hakim', 'Grace Lau', 'Naufal Rosli'];
  const CITIES = ['Kuala Lumpur', 'Petaling Jaya', 'Penang', 'Johor Bahru', 'Ipoh', 'Kuching', 'Kota Kinabalu', 'Shah Alam', 'Melaka'];
  const shoppers: { id: string; email: string; name: string }[] = [];
  for (const [i, name] of NAMES.entries()) {
    const email = `${name.toLowerCase().replace(/[^a-z]+/g, '.')}@mail.example.com`;
    const c = await prisma.customer.create({ data: {
      email, name, passwordHash: hash, phone: `01${between(1, 9)}-${between(2000000, 9999999)}`, city: pick(CITIES), createdAt: ago(between(2, 90)),
      lastSeenAt: chance(0.8) ? ago(between(0, 20)) : null, marketingOptIn: chance(0.6), isActive: i !== 13,
      groupId: i % 7 === 0 ? groupRows[1].id : i % 11 === 0 ? groupRows[2].id : chance(0.7) ? groupRows[0].id : null,
      notes: i === 3 ? 'Prefers WhatsApp over phone calls.' : null,
    } });
    shoppers.push({ id: c.id, email, name });
  }

  // Give every shopper an address, and turn a slice of the existing orders into storefront orders they placed themselves.
  const STATES = ['Kuala Lumpur', 'Selangor', 'Penang', 'Johor', 'Perak', 'Sarawak', 'Sabah', 'Selangor', 'Melaka'];
  for (const [i, c] of shoppers.entries()) {
    const k = i % CITIES.length;
    await prisma.customerAddress.create({ data: {
      customerId: c.id, recipient: c.name, phone: `012-${between(2000000, 9999999)}`, line1: `${between(1, 99)}, Jalan Demo ${between(1, 30)}`, line2: chance(0.4) ? `Taman Contoh ${between(1, 9)}` : null,
      city: CITIES[k], state: STATES[k], postcode: String(between(10000, 98000)), isDefault: true,
    } });
  }
  const own = await prisma.order.findMany({ where: { source: 'STOREFRONT' }, orderBy: { number: 'asc' }, select: { id: true, status: true }, take: 40 });
  for (const [i, o] of own.entries()) {
    const c = shoppers[i % shoppers.length];
    const bank = i % 3 === 0;
    await prisma.order.update({ where: { id: o.id }, data: {
      customerId: c.id, customerName: c.name, paymentMethod: bank ? 'BANK_TRANSFER' : 'COD',
      paidAt: bank && o.status !== 'CANCELLED' && o.status !== 'TO_PACK' ? ago(between(1, 40)) : null, paymentRef: bank && o.status !== 'CANCELLED' && o.status !== 'TO_PACK' ? `TRF${between(100000, 999999)}` : null,
    } });
  }

  // Baskets: some bought, some still being filled (under a day), and many abandoned for 1 to 14 days.
  const live = skus.filter((x) => x.stock > 0);
  const makeCart = async (who: { id: string; email: string } | null, guestEmail: string | null, idleDays: number, idleHours: number, converted: boolean, reminders = 0) => {
    const items = new Map<string, { qty: number; price: number }>();
    for (let k = between(1, 3); k > 0; k--) { const sk = pick(live); items.set(sk.id, { qty: between(1, 3), price: sk.priceMinor }); }
    const at = ago(idleDays, idleHours);
    await prisma.cart.create({ data: {
      customerId: who?.id, email: who ? null : guestEmail, status: converted ? 'CONVERTED' : 'ACTIVE', createdAt: new Date(at.getTime() - between(1, 6) * 3600_000), updatedAt: at,
      convertedAt: converted ? at : null, remindersSent: reminders, lastReminderAt: reminders ? new Date(at.getTime() + 26 * 3600_000) : null,
      items: { create: [...items].map(([skuId, v]) => ({ skuId, qty: v.qty, unitPriceMinor: v.price })) },
    } });
  };
  for (const c of shoppers.slice(0, 8)) await makeCart(c, null, 0, between(1, 10), false); // still shopping
  for (const c of shoppers.slice(8, 14)) await makeCart(c, null, between(5, 20), 0, true); // bought
  for (const [i, c] of shoppers.slice(14, 26).entries()) await makeCart(c, null, between(1, 14), between(0, 20), false, i % 4 === 0 ? 1 : i % 5 === 0 ? 3 : 0);
  for (const e of ['guest.shopper1@mail.example.com', 'guest.shopper2@mail.example.com']) await makeCart(null, e, between(2, 6), 3, false);
  await makeCart(null, null, 3, 2, false); // a guest we cannot contact

  // Filters
  const cat = (n: string) => categories[n];
  await prisma.productFilter.createMany({ data: [
    { name: 'Price', kind: 'PRICE', position: 1 },
    { name: 'Colour', kind: 'OPTION', optionName: 'Colour', position: 2 },
    { name: 'Size', kind: 'OPTION', optionName: 'Size', categoryId: cat('Fashion'), position: 3 },
    { name: 'Material', kind: 'FEATURE', featureId: featureIds['Material'] ?? Object.values(featureIds)[0], position: 4 },
    { name: 'Availability', kind: 'STOCK', position: 5 },
    { name: 'Brand', kind: 'FEATURE', featureId: featureIds['Brand'] ?? Object.values(featureIds)[1], categoryId: cat('Beauty'), position: 6, isActive: false },
  ] });

  // Newsletter subscribers: the opted-in shoppers, a few outsiders, and some who left.
  await prisma.subscriber.createMany({ data: [
    ...(await prisma.customer.findMany({ where: { marketingOptIn: true, isActive: true } })).map((c) => ({ email: c.email, name: c.name, customerId: c.id, source: 'customer', createdAt: ago(between(1, 60)) })),
    { email: 'blogger.aina@mail.example.com', name: 'Aina (blogger)', source: 'footer form', createdAt: ago(12) },
    { email: 'cafe.owner@mail.example.com', name: 'Cafe owner', source: 'footer form', createdAt: ago(25) },
    { email: 'left.us@mail.example.com', name: 'Left Us', source: 'footer form', status: 'UNSUBSCRIBED' as const, createdAt: ago(40), unsubscribedAt: ago(8) },
  ] });
  const subsNow = await prisma.subscriber.count({ where: { status: 'SUBSCRIBED' } });
  await prisma.newsletter.createMany({ data: [
    { subject: 'Hari Raya picks are here', body: 'Hi,\n\nOur sellers have new gift sets for the season. Take a look at the new arrivals.\n\n24Dokan', status: 'QUEUED', recipientCount: subsNow, queuedAt: ago(14), createdById: admin.id, createdAt: ago(15), updatedAt: ago(14) },
    { subject: 'VIP early access: 11.11 sale', body: 'You get a 24 hour head start on the 11.11 sale.\n\nThanks for being one of our best shoppers.', status: 'DRAFT', groupId: groupRows[1].id, createdById: admin.id, createdAt: ago(2), updatedAt: ago(1) },
    { subject: 'Welcome to 24Dokan', body: 'Thanks for joining. Here is how to find your first favourite product.', status: 'DRAFT', createdById: admin.id, createdAt: ago(1), updatedAt: ago(1) },
  ] });

  // Banners, campaigns and ad bookings
  const bn = async (title: string, subtitle: string, colour: string, placement: 'HOME_TOP' | 'HOME_MIDDLE' | 'CATEGORY' | 'SIDEBAR', extra: object = {}) =>
    prisma.banner.create({ data: { title, subtitle, colour, placement, ...extra } });
  const bHome = await bn('Free shipping over RM80', 'On orders from any seller this month', '#0f766e', 'HOME_TOP', { position: 1, startsAt: ago(10), endsAt: ahead(20), clicks: 412 });
  const bMid = await bn('New: Nur Beauty skin care', 'Fresh arrivals from a top seller', '#be185d', 'HOME_MIDDLE', { position: 1, clicks: 138 });
  const bSoon = await bn('12.12 sale preview', 'Get ready for the biggest sale of the year', '#7c3aed', 'HOME_TOP', { position: 2, startsAt: ahead(5), endsAt: ahead(12) });
  await bn('Kopi Corner: coffee week', 'Single origin beans, 15% off', '#92400e', 'CATEGORY', { position: 1, startsAt: ago(30), endsAt: ago(23), clicks: 77 });
  await bn('Back to school', 'Bags, stationery and more', '#1d4ed8', 'SIDEBAR', { position: 1, isActive: false });
  const camp = (name: string, channel: any, status: any, budget: number, spent: number, extra: object = {}) =>
    prisma.campaign.create({ data: { name, channel, status, budgetMinor: budget, spentMinor: spent, createdById: admin.id, ...extra } });
  const cShip = await camp('Free shipping month', 'BANNER', 'ACTIVE', 300000, 118000, { startsAt: ago(10), endsAt: ahead(20), goal: 'Lift average order value', bannerId: bHome.id });
  await camp('Raya email push', 'EMAIL', 'ENDED', 80000, 92000, { startsAt: ago(30), endsAt: ago(14), goal: 'Reactivate lapsed shoppers', notes: 'Spent over budget because of extra design work.' });
  await camp('12.12 sale', 'PROMOTION', 'DRAFT', 500000, 0, { startsAt: ahead(5), endsAt: ahead(12), bannerId: bSoon.id });
  await camp('Influencer partners', 'AFFILIATE', 'ACTIVE', 150000, 41000, { startsAt: ago(20), goal: 'Find new shoppers' });
  // What a banner opens when it is clicked: one goes to a store, one to a campaign.
  await prisma.banner.update({ where: { id: bMid.id }, data: { linkSellerId: sellerIds.NB } });
  await prisma.banner.update({ where: { id: bHome.id }, data: { linkCampaignId: cShip.id } });
  let adNo = 0;
  const book = async (sellerKey: string | null, placement: 'HOME_TOP' | 'HOME_MIDDLE' | 'CATEGORY' | 'SIDEBAR', from: Date, to: Date, price: number, status: any, extra: object = {}) =>
    prisma.adBooking.create({ data: { code: `AD-${String(++adNo).padStart(4, '0')}`, sellerId: sellerKey ? sellerIds[sellerKey] : null, placement, startsAt: from, endsAt: to, priceMinor: price, status, ...extra } });
  await book('NB', 'HOME_MIDDLE', ago(9), ahead(5), 120000, 'LIVE', { bannerId: bMid.id, note: 'Two weeks, paid by transfer' });
  await book('KC', 'CATEGORY', ago(30), ago(23), 45000, 'DONE', { note: 'Coffee week' });
  await book('UT', 'HOME_TOP', ahead(12), ahead(19), 90000, 'BOOKED', { note: 'Fashion week' });
  await book('GL', 'SIDEBAR', ahead(2), ahead(9), 30000, 'CANCELLED', { note: 'Seller was suspended' });
  await book(null, 'HOME_TOP', ago(10), ahead(10), 0, 'LIVE', { bannerId: bHome.id, campaignId: cShip.id, note: '24Dokan own banner' });

  // Affiliates earn on real shipped orders.
  const shippedForAff = await prisma.order.findMany({ where: { status: 'SHIPPED' }, orderBy: { number: 'asc' }, select: { id: true, number: true, itemsMinor: true }, take: 400 });
  const affs = [
    { name: 'Amira Hassan', email: 'amira@creators.example.com', code: 'AMIRA4821', percent: 5, status: 'ACTIVE' as const, n: 9 },
    { name: 'Tech With Ken', email: 'ken@creators.example.com', code: 'TECHKEN2210', percent: 7.5, status: 'ACTIVE' as const, n: 6 },
    { name: 'Daily Deals MY', email: 'deals@creators.example.com', code: 'DEALS0937', percent: 4, status: 'SUSPENDED' as const, n: 3 },
    { name: 'Kak Ros Reviews', email: 'rosreviews@creators.example.com', code: 'KAKROS3305', percent: 5, status: 'PENDING' as const, n: 0 },
  ];
  let ai = 0;
  for (const a of affs) {
    const row = await prisma.affiliate.create({ data: { name: a.name, email: a.email, code: a.code, status: a.status, commissionPercent: a.percent, payoutDetails: 'Maybank 1122 3344 5566', createdAt: ago(between(20, 70)) } });
    for (let k = 0; k < a.n; k++) {
      const o = shippedForAff[(ai += 7) % shippedForAff.length];
      if (!o || (await prisma.affiliateReferral.findUnique({ where: { orderId: o.id } }))) continue;
      const st = k < 3 ? 'PAID' : k < 6 ? 'APPROVED' : 'PENDING';
      await prisma.affiliateReferral.create({ data: {
        affiliateId: row.id, orderId: o.id, orderNumber: o.number, orderMinor: o.itemsMinor, percent: a.percent, amountMinor: Math.floor((o.itemsMinor * Math.round(a.percent * 100) + 5000) / 10000),
        status: st, paidAt: st === 'PAID' ? ago(between(1, 9)) : null, paymentRef: st === 'PAID' ? `AFF-${a.code}-${k + 1}` : null, createdAt: ago(between(3, 25)),
      } });
    }
  }

  // ---------- the website: home page, an extra page, and a custom widget ----------
  const sellerRows = await prisma.seller.findMany({ where: { status: 'APPROVED' }, orderBy: { name: 'asc' }, take: 8, select: { id: true, name: true } });
  for (const [i, sr] of sellerRows.entries()) await prisma.seller.update({ where: { id: sr.id }, data: { about: i % 4 === 3 ? null : `${sr.name} is a local brand on 24Dokan. We pack every order ourselves and ship within one working day. Message us if you need help choosing.` } });
  const topCats = await prisma.category.findMany({ where: { parentId: null, isActive: true }, orderBy: { name: 'asc' }, take: 6, select: { id: true } });
  const sampleProducts = await prisma.product.findMany({ where: { status: 'APPROVED' }, orderBy: { createdAt: 'desc' }, take: 6, select: { id: true } });
  const perks = await prisma.siteWidget.create({ data: {
    name: 'Shopping promises', heightPx: 96,
    html: '<ul class="perks"><li><b>Free shipping</b><span>from RM80 per seller</span></li><li><b>Cash on delivery</b><span>pay when it arrives</span></li><li><b>Easy returns</b><span>talk to the seller</span></li></ul>',
    css: 'body{margin:0;font-family:system-ui,sans-serif}.perks{display:flex;gap:12px;margin:0;padding:0;list-style:none}.perks li{flex:1;background:#ecfdf5;border-radius:8px;padding:14px;text-align:center}.perks b{display:block;color:#065f46}.perks span{font-size:13px;color:#047857}',
    js: '',
  } });
  const clock = await prisma.siteWidget.create({ data: {
    name: 'Live product count', heightPx: 70,
    html: '<p id="n">Counting our products…</p>', css: 'body{margin:0;font-family:system-ui,sans-serif;text-align:center;color:#334155}',
    js: 'dokan.get("/api/store/products?pageSize=1").then(function(r){document.getElementById("n").textContent=r.total+" products from local sellers are waiting for you."})',
  } });
  const home = await prisma.sitePage.create({ data: { slug: 'home', title: 'Home page', status: 'PUBLISHED' } });
  const homeBlocks: [string, string, object][] = [
    ['BANNERS', 'Top banners', { mode: 'PLACEMENT', placement: 'HOME_TOP', layout: 'SLIDER' }],
    ['WIDGET', 'Shopping promises', { widgetId: perks.id }],
    ['CATEGORIES', 'Shop by category', { ids: [], style: 'CHIPS' }],
    ['PRODUCTS', 'On sale now', { source: 'SALE', limit: 10, layout: 'GRID', seeAllUrl: '/shop?onSale=1' }],
    ['BANNERS', 'Middle banners', { mode: 'PLACEMENT', placement: 'HOME_MIDDLE', layout: 'TILES' }],
    ['PRODUCTS', 'Best sellers this month', { source: 'BEST', limit: 10, layout: 'ROW' }],
    ['STORES', 'Stores we love', { sellerIds: sellerRows.slice(0, 4).map((x) => x.id) }],
    ['PRODUCTS', 'Staff picks', { source: 'HAND', productIds: sampleProducts.map((x) => x.id), limit: 6, layout: 'GRID' }],
    ['PRODUCTS', 'New arrivals', { source: 'NEW', limit: 10, layout: 'GRID', seeAllUrl: '/shop?sort=newest' }],
    ['WIDGET', 'Live product count', { widgetId: clock.id }],
  ];
  for (const [i, [type, title, config]] of homeBlocks.entries()) await prisma.siteBlock.create({ data: { pageId: home.id, type: type as any, title, position: i, config: config as any } });
  const offers = await prisma.sitePage.create({ data: { slug: 'year-end-offers', title: 'Year-end offers', status: 'PUBLISHED', metaTitle: 'Year-end offers on 24Dokan', metaDescription: 'The best deals from our local sellers this season.' } });
  const offerBlocks: [string, string, object][] = [
    ['TEXT', null as any, { heading: 'Year-end offers', body: 'Prices drop across our sellers until the end of the month. Free shipping from RM80 per seller.', align: 'CENTER' }],
    ['PRODUCTS', 'Everything on sale', { source: 'SALE', limit: 12, layout: 'GRID' }],
    ...(topCats[0] ? [['PRODUCTS', 'From our first category', { source: 'CATEGORY', categoryId: topCats[0].id, limit: 6, layout: 'ROW' }] as [string, string, object]] : []),
  ];
  for (const [i, [type, title, config]] of offerBlocks.entries()) await prisma.siteBlock.create({ data: { pageId: offers.id, type: type as any, title, position: i, config: config as any } });
  await prisma.sitePage.create({ data: { slug: 'new-year-teaser', title: 'New year teaser (draft)', status: 'DRAFT' } });

  // ---------- the rest of the catalogue: at least 20 products in every leaf category ----------
  const PER_LEAF = 20;
  const COUNTRIES = ['Malaysia', 'China', 'Japan', 'Korea', 'Vietnam', 'Thailand'];
  const catalogueUsers: Record<string, string> = {};
  const covers = new Map<string, string>();
  const libraryDone = new Set<string>();
  const rows = { product: [] as any[], media: [] as any[], feature: [] as any[], option: [] as any[], optionValue: [] as any[], sku: [] as any[], skuValue: [] as any[], event: [] as any[], level: [] as any[], movement: [] as any[], promo: [] as any[] };
  let made = 0;
  const leafCounts: Record<string, number> = {};
  for (const main of [...MAIN_CATEGORIES, ...DEMO_EXTRA_MAINS]) {
    const keys = CATALOGUE_SELLERS.flatMap(([m], i) => (m === main.name ? [CATALOGUE_SELLER_KEYS[i]] : []));
    for (const [subName, leaves] of main.subs) {
      for (const [leafName, low, high, variant, bases] of leaves) {
        const categoryId = tree[`${main.name}/${subName}/${leafName}`];
        for (let i = 0; i < PER_LEAF; i++) {
          const key = keys[i % keys.length];
          const sellerSpec = SELLERS.find((x) => x.key === key)!;
          const sellerId = sellerIds[key];
          if (!catalogueUsers[key]) catalogueUsers[key] = (await prisma.user.findFirstOrThrow({ where: { sellerId } })).id;
          const base = bases[i % bases.length];
          const mod = main.mods[Math.floor(i / bases.length) % main.mods.length];
          const name = `${mod} ${base}`;
          made++;
          const id = randomUUID();
          const created = ago(between(5, 45));
          const cover = covers.get(`${sellerId}|${base}`) ?? (await picture(sellerId, initials(base), sellerSpec.colour)).id;
          covers.set(`${sellerId}|${base}`, cover);
          rows.product.push({
            id, sellerId, categoryId, name, description: `${name} from ${sellerSpec.name}. A demo listing in ${leafName}, made up for testing.`, status: 'APPROVED', receivable: true, createdAt: created,
            seoSlug: `${slugify(name)}-${slugify(leafName)}-${made}`, metaTitle: `${name} | ${sellerSpec.name}`, metaDescription: `Buy ${name} from ${sellerSpec.name} on 24Dokan.`, shareImageMediaId: cover,
          });
          rows.media.push({ productId: id, mediaId: cover, position: 0 });
          rows.feature.push({ productId: id, featureId: featureIds['Brand'], value: mod }, { productId: id, featureId: featureIds['Country of origin'], value: COUNTRIES[(made * 7) % COUNTRIES.length] });
          rows.event.push({ productId: id, action: 'SUBMIT', actorId: catalogueUsers[key], createdAt: created }, { productId: id, action: 'APPROVE', actorId: admin.id, createdAt: ago(between(1, 4)) });

          const spec = variant === 'none' ? null : VARIANTS[variant];
          const baseRM = Math.round(low + (high - low) * ((i * 37 + leafName.length * 11) % 100) / 100);
          const valueIds: string[] = [];
          if (spec) {
            for (const v of spec.values) if (!libraryDone.has(`${spec.option}|${v}`)) { libraryDone.add(`${spec.option}|${v}`); await libraryValue(spec.option, v); }
            const optionId = randomUUID();
            rows.option.push({ id: optionId, productId: id, name: spec.option, position: 0 });
            for (const [j, v] of spec.values.entries()) { const vid = randomUUID(); valueIds.push(vid); rows.optionValue.push({ id: vid, optionId, value: v, position: j }); }
          }
          const values = spec ? spec.values : [null];
          const letter = String.fromCharCode(65 + Object.keys(sellerIds).indexOf(key));
          for (const [j, v] of values.entries()) {
            const skuId = randomUUID();
            const code = `G${String(made).padStart(5, '0')}${v ? `-${valueCode(v)}` : ''}`;
            const priceMinor = Math.max(100, (baseRM + (spec ? spec.step * j : 0)) * 100 - 10);
            const qty = between(6, 80);
            rows.sku.push({ id: skuId, productId: id, code, priceMinor, lowStockLevel: 5, createdAt: created });
            if (v) rows.skuValue.push({ skuId, optionValueId: valueIds[j] });
            const location = `${letter}-${String(100 + (made % 60)).padStart(3, '0')}`;
            rows.level.push({ skuId, warehouseId: kl.id, location, onHand: qty });
            rows.movement.push({ skuId, warehouseId: kl.id, location, type: 'RECEIVED', onHandDelta: qty, onHandAfter: qty, refLabel: 'IN-DEMO', note: 'Opening stock', userId: admin.id, createdAt: ago(between(20, 50)) });
          }
          if (made % 7 === 0) rows.promo.push({ sellerId, productId: id, name: 'Year-end sale', type: 'PERCENT', value: 10 + (made % 3) * 5, startsAt: ago(5), endsAt: ahead(20), status: 'APPROVED', decidedById: admin.id, decidedAt: ago(5), createdAt: ago(6) });
          leafCounts[`${main.name}/${subName}/${leafName}`] = (leafCounts[`${main.name}/${subName}/${leafName}`] ?? 0) + 1;
        }
      }
    }
  }
  await bulk('product', rows.product); await bulk('productMedia', rows.media); await bulk('productFeature', rows.feature);
  await bulk('productOption', rows.option); await bulk('productOptionValue', rows.optionValue);
  await bulk('sku', rows.sku); await bulk('skuOptionValue', rows.skuValue); await bulk('approvalEvent', rows.event);
  await bulk('stockLevel', rows.level); await bulk('stockMovement', rows.movement); await bulk('promotion', rows.promo);
  console.log(`Catalogue filled: ${made} products in ${Object.keys(leafCounts).length} leaf categories (${PER_LEAF} each), ${rows.sku.length} variations`);

  // ---------- counters so new numbers carry on ----------
  const counter = (name: string, value: number) => prisma.counter.upsert({ where: { name }, update: { value }, create: { name, value } });
  await counter('order', orderNo); await counter('inbound', inboundNo); await counter('return', returnNo); await counter('settlement', settlementNo); await counter('adbooking', adNo);

  // ---------- summary ----------
  const byStatus = await prisma.order.groupBy({ by: ['status'], _count: true });
  const returnsByStatus = await prisma.returnRecord.groupBy({ by: ['status'], _count: true });
  console.log(`Demo data ready: ${SELLERS.length} sellers, ${Object.keys(productIds).length + made} products, ${skus.length} variations, ${inboundNo} deliveries.`);
  console.log(`Orders #10001-#${orderNo}: ${byStatus.map((s) => `${s.status} ${s._count}`).join(', ')}`);
  console.log(`Returns: ${returnsByStatus.map((s) => `${s.status} ${s._count}`).join(', ')}`);
  console.log(`Logins, password ${DEMO_PASSWORD}:`);
  console.log(`  Sellers: ${SELLERS.map((s) => `${s.email} (${s.name}${s.status !== 'APPROVED' ? `, ${s.status.toLowerCase()}` : s.sub !== 'ACTIVE' ? ', awaiting payment' : ''})`).join(', ')}`);
  console.log(`  Shoppers (storefront), e.g. ${shoppers[0].email}, same password`);
  console.log('  Staff: warehouse@, warehouse2@, reviewer@, finance@, support@, marketing@example.com');
  console.log('  Team logins: nur.packer@, nur.admin@, urban.helper@example.com (they work in their store but cannot manage the team)');
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
