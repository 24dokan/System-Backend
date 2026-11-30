/**
 * Demo data for testing: sellers, products, stock, orders in every state, returns, promotions, staff.
 * Run once on a fresh database after the normal seed:  npm run seed:demo
 * It refuses to run twice. All demo logins use the password in DEMO_PASSWORD below.
 */
import { PrismaClient } from '@prisma/client';
import * as argon2 from 'argon2';
import { planAllocation } from '../src/inventory/stock.rules';

const prisma = new PrismaClient();
const DEMO_PASSWORD = 'Demo#2026';
const ago = (days: number, hours = 0) => new Date(Date.now() - days * 86400_000 - hours * 3600_000);
const ahead = (days: number) => new Date(Date.now() + days * 86400_000);

// ---------- stock helper (same rules as StockService: nothing negative, reserved never above on hand) ----------
type Delta = { onHand?: number; reserved?: number; quarantine?: number; inspection?: number };
async function move(skuId: string, warehouseId: string, location: string, type: string, d: Delta, ref: string, at: Date, note?: string) {
  const row = await prisma.stockLevel.upsert({ where: { skuId_warehouseId_location: { skuId, warehouseId, location } }, update: {}, create: { skuId, warehouseId, location } });
  const u = await prisma.stockLevel.update({
    where: { id: row.id },
    data: { onHand: { increment: d.onHand ?? 0 }, reserved: { increment: d.reserved ?? 0 }, quarantine: { increment: d.quarantine ?? 0 }, inspection: { increment: d.inspection ?? 0 } },
  });
  if (u.onHand < 0 || u.reserved < 0 || u.quarantine < 0 || u.inspection < 0 || u.reserved > u.onHand) throw new Error(`Seed would make stock invalid for ${skuId} (${type} ${ref})`);
  await prisma.stockMovement.create({
    data: {
      skuId, warehouseId, location, type: type as never, onHandDelta: d.onHand ?? 0, reservedDelta: d.reserved ?? 0, quarantineDelta: d.quarantine ?? 0,
      inspectionDelta: d.inspection ?? 0, onHandAfter: u.onHand, refLabel: ref, note, createdAt: at,
    },
  });
  return row.id;
}

async function main() {
  if (await prisma.seller.findUnique({ where: { slug: 'nur-beauty' } })) throw new Error('Demo data already exists. To start again run: npx prisma migrate reset, then npx prisma db seed, then npm run seed:demo');
  const admin = await prisma.user.findFirst({ where: { role: 'ADMIN', staffRoleId: null } });
  if (!admin) throw new Error('Run the normal seed first (npx prisma db seed) so the administrator exists');
  const hash = await argon2.hash(DEMO_PASSWORD);
  const gold = await prisma.package.findUnique({ where: { name: 'Gold' } });
  const silver = await prisma.package.findUnique({ where: { name: 'Silver' } });
  if (!gold || !silver) throw new Error('Packages are missing. Run: npx prisma db seed');

  // ---------- staff ----------
  const roles = {
    warehouse: await prisma.staffRole.create({ data: { name: 'Warehouse staff', description: 'Stock, orders and returns', permissions: ['inventory.view', 'inventory.manage', 'orders.view', 'orders.manage', 'orders.cancel', 'returns.manage', 'products.view'] } }),
    reviewer: await prisma.staffRole.create({ data: { name: 'Catalogue reviewer', description: 'Reviews products, options and promotions', permissions: ['products.view', 'products.review', 'options.manage', 'promotions.review', 'sellers.view', 'seo.manage'] } }),
  };
  await prisma.user.create({ data: { email: 'warehouse@example.com', passwordHash: hash, role: 'ADMIN', name: 'Hafiz (Warehouse)', staffRoleId: roles.warehouse.id } });
  await prisma.user.create({ data: { email: 'reviewer@example.com', passwordHash: hash, role: 'ADMIN', name: 'Mei (Reviewer)', staffRoleId: roles.reviewer.id } });

  // ---------- categories ----------
  const cat = async (name: string, parentId: string | null = null) =>
    (await prisma.category.findFirst({ where: { name, parentId } })) ?? prisma.category.create({ data: { name, parentId, commissionPercent: 8 } });
  const beauty = await cat('Beauty'); const skincare = await cat('Skincare', beauty.id); const makeup = await cat('Makeup', beauty.id);
  const fashion = await cat('Fashion'); const menClothing = await cat('Men Clothing', fashion.id);
  const food = await cat('Food & Drink'); const beverages = await cat('Beverages', food.id);

  // ---------- sellers ----------
  const mkSeller = async (name: string, slug: string, email: string, status: 'APPROVED' | 'PENDING', pkg: { id: string }) => {
    const seller = await prisma.seller.create({ data: { name, slug, status } });
    await prisma.user.create({ data: { email, passwordHash: hash, role: 'SELLER', sellerId: seller.id, name } });
    if (status === 'APPROVED') await prisma.sellerProfile.create({ data: { sellerId: seller.id, completedAt: new Date() } });
    await prisma.subscription.create({
      data: status === 'APPROVED'
        ? { sellerId: seller.id, packageId: pkg.id, status: 'ACTIVE', startsAt: ago(30), endsAt: ahead(335) }
        : { sellerId: seller.id, packageId: pkg.id, status: 'PENDING_APPROVAL' },
    });
    return seller;
  };
  const nur = await mkSeller('Nur Beauty', 'nur-beauty', 'nur@example.com', 'APPROVED', gold);
  const urban = await mkSeller('Urban Threads', 'urban-threads', 'urban@example.com', 'APPROVED', gold);
  const kopi = await mkSeller('Kopi Corner', 'kopi-corner', 'kopi@example.com', 'APPROVED', gold);
  await mkSeller('Sweet Basket', 'sweet-basket', 'sweet@example.com', 'PENDING', silver);

  // ---------- products ----------
  type Spec = { sellerId: string; categoryId: string; name: string; description: string; status: 'APPROVED' | 'PENDING'; options: { name: string; values: string[] }[]; price: number; prices?: Record<string, number>; code: (v: string[]) => string };
  const skus: Record<string, { id: string; productId: string; sellerId: string; priceMinor: number; productName: string; label: string }> = {};
  const productIds: Record<string, string> = {};
  const makeProduct = async (s: Spec) => {
    const p = await prisma.product.create({ data: { sellerId: s.sellerId, categoryId: s.categoryId, name: s.name, description: s.description, status: s.status, receivable: s.status === 'APPROVED' } });
    productIds[s.name] = p.id;
    const opts: { id: string; values: { id: string; value: string }[] }[] = [];
    for (const [i, o] of s.options.entries()) {
      const po = await prisma.productOption.create({ data: { productId: p.id, name: o.name, position: i } });
      const vals = [];
      for (const [j, v] of o.values.entries()) vals.push(await prisma.productOptionValue.create({ data: { optionId: po.id, value: v, position: j } }));
      opts.push({ id: po.id, values: vals });
    }
    // every combination of option values (or one plain variation when there are no options)
    let combos: { id: string; value: string }[][] = [[]];
    for (const o of opts) combos = combos.flatMap((c) => o.values.map((v) => [...c, v]));
    for (const c of combos) {
      const code = s.code(c.map((v) => v.value));
      const priceMinor = s.prices?.[code] ?? s.price;
      const sku = await prisma.sku.create({ data: { productId: p.id, code, priceMinor, values: { create: c.map((v) => ({ optionValueId: v.id })) } } });
      skus[code] = { id: sku.id, productId: p.id, sellerId: s.sellerId, priceMinor, productName: s.name, label: c.map((v) => v.value).join(' / ') };
    }
  };
  const abbr = (v: string) => v.replace(/[^A-Za-z0-9]/g, '').slice(0, 3).toUpperCase();
  await makeProduct({ sellerId: nur.id, categoryId: skincare.id, name: 'Hydrating Face Cream', description: 'Lightweight daily moisturiser with hyaluronic acid. Suitable for all skin types.', status: 'APPROVED', options: [{ name: 'Size', values: ['30ml', '50ml'] }], price: 3990, prices: { 'NB-HFC-50': 5990 }, code: (v) => `NB-HFC-${parseInt(v[0])}` });
  await makeProduct({ sellerId: nur.id, categoryId: skincare.id, name: 'Daily Sunscreen SPF50', description: 'Broad spectrum, no white cast.', status: 'APPROVED', options: [], price: 4500, code: () => 'NB-DSS-50' });
  await makeProduct({ sellerId: nur.id, categoryId: makeup.id, name: 'Matte Lipstick', description: 'Long wear matte finish.', status: 'APPROVED', options: [{ name: 'Colour', values: ['Ruby Red', 'Nude Pink'] }], price: 2990, code: (v) => `NB-MLC-${v[0] === 'Ruby Red' ? 'RR' : 'NP'}` });
  await makeProduct({ sellerId: nur.id, categoryId: skincare.id, name: 'Vitamin C Serum', description: 'Brightening serum. Waiting for review.', status: 'PENDING', options: [{ name: 'Size', values: ['30ml', '100ml'] }], price: 7900, prices: { 'NB-VCS-100': 16900 }, code: (v) => `NB-VCS-${parseInt(v[0])}` });
  await makeProduct({ sellerId: urban.id, categoryId: menClothing.id, name: 'Linen Overshirt', description: 'Relaxed fit overshirt in washed linen.', status: 'APPROVED', options: [{ name: 'Size', values: ['M', 'L'] }, { name: 'Colour', values: ['Sand', 'Navy'] }], price: 15900, code: (v) => `UT-LOS-${v[0]}-${v[1] === 'Sand' ? 'SD' : 'NV'}` });
  await makeProduct({ sellerId: urban.id, categoryId: menClothing.id, name: 'Cotton Tee', description: '100% combed cotton crew neck.', status: 'APPROVED', options: [{ name: 'Size', values: ['S', 'M', 'L'] }], price: 4990, code: (v) => `UT-TEE-${v[0]}` });
  await makeProduct({ sellerId: urban.id, categoryId: menClothing.id, name: 'Chino Shorts', description: 'Stretch chino shorts. Waiting for review.', status: 'PENDING', options: [{ name: 'Size', values: ['M', 'L'] }], price: 8900, code: (v) => `UT-CSH-${v[0]}` });
  await makeProduct({ sellerId: kopi.id, categoryId: beverages.id, name: 'Cold Brew Pack', description: 'Smooth cold brew, ready to drink.', status: 'APPROVED', options: [{ name: 'Size', values: ['6 bottles', '12 bottles'] }], price: 4800, prices: { 'KC-CBP-12': 8900 }, code: (v) => `KC-CBP-${parseInt(v[0])}` });
  await makeProduct({ sellerId: kopi.id, categoryId: beverages.id, name: 'Kopi O Beans 250g', description: 'Dark roast beans, 250g bag.', status: 'APPROVED', options: [], price: 3200, code: () => 'KC-KOB-250' });
  void abbr;

  // ---------- warehouses ----------
  const kl = await prisma.warehouse.create({ data: { code: 'KL', name: 'KL Main Warehouse', city: 'Kuala Lumpur', address: 'Lot 5, Jalan Industri 2, 40000 Shah Alam, Selangor', contact: 'Hafiz, 03 1234 5678' } });
  const pg = await prisma.warehouse.create({ data: { code: 'PG', name: 'Penang Hub', city: 'George Town', address: '12 Lebuh Kimberley, 10100 George Town', contact: 'Aiman, 04 222 3344' } });
  await prisma.warehouse.create({ data: { code: 'JB', name: 'Johor Bahru Hub', city: 'Johor Bahru', isActive: false } });

  // ---------- inbound shipments (received 20 to 18 days ago) ----------
  let inboundNo = 0;
  const receive = async (sellerId: string, warehouseId: string, daysAgo: number, lines: { code: string; good: number; damaged?: number; location: string }[]) => {
    const code = `IN-${String(++inboundNo).padStart(4, '0')}`;
    const at = ago(daysAgo);
    await prisma.inboundShipment.create({
      data: {
        code, sellerId, warehouseId, expectedDate: at, status: 'RECEIVED', receivedAt: at, createdById: admin.id, createdAt: ago(daysAgo + 3),
        lines: { create: lines.map((l) => ({ skuId: skus[l.code].id, expectedQty: l.good + (l.damaged ?? 0), receivedQty: l.good, damagedQty: l.damaged ?? 0, location: l.location })) },
      },
    });
    for (const l of lines) {
      if (l.good) await move(skus[l.code].id, warehouseId, l.location, 'RECEIVED', { onHand: l.good }, code, at, undefined);
      if (l.damaged) await move(skus[l.code].id, warehouseId, l.location, 'RECEIVED', { quarantine: l.damaged }, code, at, 'Damaged on arrival');
    }
  };
  await receive(nur.id, kl.id, 20, [
    { code: 'NB-HFC-30', good: 60, location: 'A-01' }, { code: 'NB-HFC-50', good: 8, location: 'A-02' }, { code: 'NB-DSS-50', good: 12, damaged: 2, location: 'A-03' },
    { code: 'NB-MLC-RR', good: 120, location: 'A-04' }, { code: 'NB-MLC-NP', good: 45, location: 'A-04' },
  ]);
  await receive(nur.id, pg.id, 19, [{ code: 'NB-HFC-50', good: 4, location: 'P-01' }, { code: 'NB-MLC-RR', good: 30, location: 'P-02' }]);
  await receive(urban.id, kl.id, 20, [
    { code: 'UT-LOS-M-SD', good: 20, location: 'B-01' }, { code: 'UT-LOS-M-NV', good: 15, location: 'B-01' }, { code: 'UT-LOS-L-SD', good: 18, location: 'B-02' }, { code: 'UT-LOS-L-NV', good: 14, location: 'B-02' },
    { code: 'UT-TEE-S', good: 40, location: 'B-03' }, { code: 'UT-TEE-M', good: 55, location: 'B-03' }, { code: 'UT-TEE-L', good: 35, location: 'B-04' },
  ]);
  await receive(kopi.id, kl.id, 18, [{ code: 'KC-CBP-6', good: 14, location: 'C-01' }, { code: 'KC-CBP-12', good: 25, location: 'C-01' }, { code: 'KC-KOB-250', good: 70, location: 'C-02' }]);
  // one still on its way
  const expectedCode = `IN-${String(++inboundNo).padStart(4, '0')}`;
  await prisma.inboundShipment.create({
    data: {
      code: expectedCode, sellerId: urban.id, warehouseId: kl.id, expectedDate: ahead(3), status: 'EXPECTED', note: 'Restock for the weekend sale', createdById: admin.id,
      lines: { create: [{ skuId: skus['UT-TEE-M'].id, expectedQty: 60 }, { skuId: skus['UT-LOS-L-NV'].id, expectedQty: 30 }] },
    },
  });
  // a stock count correction and a loss, for the movement history
  await move(skus['NB-DSS-50'].id, kl.id, 'A-03', 'ADJUSTED', { onHand: -1 }, 'Lost', ago(14), 'One unit missing after a shelf check');
  await move(skus['UT-TEE-S'].id, kl.id, 'B-03', 'ADJUSTED', { onHand: 3 }, 'Stock count', ago(9), 'Cycle count, three extra found');

  // ---------- orders ----------
  let orderNo = 10000;
  let returnNo = 2000;
  const customers = [['Aina Rahman', '0123456789', '12 Jalan Bunga, 50000 Kuala Lumpur'], ['Tan Wei Ming', '0198765432', '8 Lorong Cempaka, 10450 George Town, Penang'], ['Nurul Huda', '0172223344', '45 Jalan Setia 3, 81100 Johor Bahru'],
    ['Daniel Lee', '0165551212', '3 Persiaran Hijau, 47500 Subang Jaya'], ['Siti Aminah', '0139998877', '22 Jalan Pantai, 88000 Kota Kinabalu']];
  type Item = [string, number]; // sku code, qty
  type OrderSpec = { source: string; seller: { id: string }; wh: { id: string }; days: number; items: Item[]; status: 'TO_PACK' | 'PACKED' | 'WAITING_PICKUP' | 'SHIPPED' | 'CANCELLED'; cancelAfterPack?: boolean; reason?: string; shipping?: number; discount?: number };
  const createOrder = async (o: OrderSpec) => {
    const number = ++orderNo;
    const c = customers[number % customers.length];
    const placedAt = ago(o.days, 2);
    const itemsMinor = o.items.reduce((n, [code, q]) => n + skus[code].priceMinor * q, 0);
    const shipping = o.shipping ?? 600;
    const discount = o.discount ?? 0;
    const ref = `${o.source.slice(0, 2)}${number}${o.source === 'STOREFRONT' ? '' : 'X'}`;
    const order = await prisma.order.create({
      data: {
        number, source: o.source as never, externalRef: o.source === 'STOREFRONT' ? null : ref, sellerId: o.seller.id, warehouseId: o.wh.id, status: 'TO_PACK', customerName: c[0], customerPhone: c[1], address: c[2],
        itemsMinor, shippingMinor: shipping, discountMinor: discount, totalMinor: itemsMinor + shipping - discount, placedAt, createdAt: placedAt, createdById: admin.id,
        events: { create: { action: 'CREATED', userId: admin.id, createdAt: placedAt } },
      },
    });
    const label = `#${number}`;
    const itemRows: { id: string; skuId: string; qty: number; allocs: { levelId: string; location: string; qty: number }[] }[] = [];
    for (const [code, qty] of o.items) {
      const s = skus[code];
      const item = await prisma.orderItem.create({ data: { orderId: order.id, skuId: s.id, productName: s.productName, variationLabel: s.label, skuCode: code, qty, unitPriceMinor: s.priceMinor } });
      const rows = await prisma.stockLevel.findMany({ where: { skuId: s.id, warehouseId: o.wh.id }, select: { id: true, location: true, onHand: true, reserved: true } });
      const plan = planAllocation(rows, qty);
      if (plan.short) throw new Error(`Seed: not enough stock of ${code} for order ${label}`);
      const allocs = [];
      for (const a of plan.allocations) {
        const row = rows.find((r) => r.id === a.stockLevelId)!;
        await move(s.id, o.wh.id, row.location, 'RESERVED', { reserved: a.qty }, label, placedAt);
        await prisma.stockAllocation.create({ data: { orderItemId: item.id, stockLevelId: row.id, qty: a.qty } });
        allocs.push({ levelId: row.id, location: row.location, qty: a.qty });
      }
      itemRows.push({ id: item.id, skuId: s.id, qty, allocs });
    }
    const ev = (action: string, at: Date, note?: string) => prisma.orderEvent.create({ data: { orderId: order.id, action, userId: admin.id, createdAt: at, note } });
    const packedAt = ago(o.days, 0);
    const shippedAt = ago(Math.max(0, o.days - 1), 0);
    const wasPacked = o.status !== 'TO_PACK' && !(o.status === 'CANCELLED' && !o.cancelAfterPack);
    if (wasPacked) { await ev('PACKED', packedAt); await prisma.order.update({ where: { id: order.id }, data: { status: 'PACKED', packedAt } }); }
    if (o.status === 'WAITING_PICKUP' || o.status === 'SHIPPED') { await ev('READY_FOR_PICKUP', packedAt); await prisma.order.update({ where: { id: order.id }, data: { status: 'WAITING_PICKUP' } }); }
    if (o.status === 'SHIPPED') {
      for (const it of itemRows) for (const a of it.allocs) await move(it.skuId, o.wh.id, a.location, 'SHIPPED', { onHand: -a.qty, reserved: -a.qty }, label, shippedAt);
      await prisma.stockAllocation.deleteMany({ where: { orderItemId: { in: itemRows.map((i) => i.id) } } });
      await ev('SHIPPED', shippedAt);
      await prisma.order.update({ where: { id: order.id }, data: { status: 'SHIPPED', shippedAt } });
    }
    if (o.status === 'CANCELLED') {
      const at = ago(o.days, -1);
      for (const it of itemRows) {
        for (const a of it.allocs) {
          if (o.cancelAfterPack) {
            await move(it.skuId, o.wh.id, a.location, 'RETURNED', { onHand: -a.qty, reserved: -a.qty, inspection: a.qty }, label, at, o.reason);
            await prisma.returnRecord.create({ data: { code: `R-${++returnNo}`, orderId: order.id, orderItemId: it.id, skuId: it.skuId, warehouseId: o.wh.id, qty: a.qty, location: a.location, reason: `Order cancelled after packing: ${o.reason}`, createdById: admin.id, receivedAt: at } });
          } else await move(it.skuId, o.wh.id, a.location, 'RELEASED', { reserved: -a.qty }, label, at, o.reason);
        }
      }
      await prisma.stockAllocation.deleteMany({ where: { orderItemId: { in: itemRows.map((i) => i.id) } } });
      await ev('CANCELLED', at, o.reason);
      await prisma.order.update({ where: { id: order.id }, data: { status: 'CANCELLED', cancelReason: o.reason, cancelledAt: at } });
    }
    return { order, itemRows };
  };

  const o1 = await createOrder({ source: 'SHOPEE', seller: nur, wh: kl, days: 13, items: [['NB-HFC-30', 2], ['NB-DSS-50', 1]], status: 'SHIPPED' });
  await createOrder({ source: 'LAZADA', seller: urban, wh: kl, days: 12, items: [['UT-LOS-M-SD', 1]], status: 'SHIPPED' });
  await createOrder({ source: 'TIKTOK', seller: nur, wh: kl, days: 10, items: [['NB-MLC-RR', 3]], status: 'SHIPPED' });
  await createOrder({ source: 'SHOPEE', seller: kopi, wh: kl, days: 9, items: [['KC-CBP-6', 2]], status: 'SHIPPED' });
  const o5 = await createOrder({ source: 'SHOPEE', seller: nur, wh: kl, days: 7, items: [['NB-HFC-50', 2]], status: 'SHIPPED' });
  const o6 = await createOrder({ source: 'LAZADA', seller: urban, wh: kl, days: 6, items: [['UT-TEE-M', 2], ['UT-LOS-L-NV', 1]], status: 'SHIPPED', discount: 500 });
  await createOrder({ source: 'SHOPEE', seller: nur, wh: kl, days: 5, items: [['NB-DSS-50', 2]], status: 'CANCELLED', reason: 'Customer changed their mind' });
  await createOrder({ source: 'TIKTOK', seller: urban, wh: kl, days: 4, items: [['UT-LOS-M-NV', 1]], status: 'CANCELLED', cancelAfterPack: true, reason: 'Wrong size ordered, customer asked to cancel' });
  await createOrder({ source: 'SHOPEE', seller: kopi, wh: kl, days: 3, items: [['KC-CBP-6', 3], ['KC-KOB-250', 2]], status: 'SHIPPED' });
  await createOrder({ source: 'LAZADA', seller: nur, wh: pg, days: 2, items: [['NB-MLC-RR', 2]], status: 'WAITING_PICKUP' });
  await createOrder({ source: 'SHOPEE', seller: urban, wh: kl, days: 2, items: [['UT-TEE-S', 1]], status: 'PACKED' });
  await createOrder({ source: 'SHOPEE', seller: nur, wh: kl, days: 1, items: [['NB-HFC-30', 1]], status: 'PACKED' });
  await createOrder({ source: 'TIKTOK', seller: kopi, wh: kl, days: 1, items: [['KC-CBP-12', 1]], status: 'TO_PACK' });
  await createOrder({ source: 'STOREFRONT', seller: nur, wh: kl, days: 0, items: [['NB-HFC-30', 2], ['NB-MLC-NP', 1]], status: 'TO_PACK' });
  await createOrder({ source: 'SHOPEE', seller: urban, wh: kl, days: 0, items: [['UT-LOS-L-SD', 2], ['UT-TEE-L', 1]], status: 'TO_PACK' });
  await createOrder({ source: 'LAZADA', seller: kopi, wh: kl, days: 0, items: [['KC-CBP-6', 1]], status: 'TO_PACK' });

  // ---------- returns from shipped orders ----------
  const doReturn = async (o: Awaited<ReturnType<typeof createOrder>>, itemIndex: number, qty: number, reason: string, outcome: 'TO_INSPECT' | 'RESTOCKED' | 'DAMAGED' | 'SELLER_CHECK', daysAgo: number) => {
    const it = o.itemRows[itemIndex];
    const at = ago(daysAgo);
    const code = `R-${++returnNo}`;
    await move(it.skuId, o.order.warehouseId, '', 'RETURNED', { inspection: qty }, code, at, reason);
    await prisma.returnRecord.create({ data: { code, orderId: o.order.id, orderItemId: it.id, skuId: it.skuId, warehouseId: o.order.warehouseId, qty, location: '', reason, status: outcome, receivedAt: at, createdById: admin.id } });
    await prisma.orderEvent.create({ data: { orderId: o.order.id, action: 'RETURN_RECEIVED', note: `${code}: ${qty} unit(s)`, userId: admin.id, createdAt: at } });
    if (outcome === 'RESTOCKED') await move(it.skuId, o.order.warehouseId, '', 'RESTOCKED', { inspection: -qty, onHand: qty }, code, ago(daysAgo - 1), 'Unopened, in perfect condition');
    if (outcome === 'DAMAGED') await move(it.skuId, o.order.warehouseId, '', 'DAMAGED', { inspection: -qty, quarantine: qty }, code, ago(daysAgo - 1), 'Seal broken');
    if (outcome !== 'TO_INSPECT' && outcome !== 'SELLER_CHECK') await prisma.returnRecord.updateMany({ where: { code }, data: { inspectedAt: ago(daysAgo - 1), inspectedById: admin.id, inspectionNote: outcome === 'RESTOCKED' ? 'Unopened, in perfect condition' : 'Seal broken' } });
  };
  await doReturn(o5, 0, 1, 'Customer received the wrong item', 'TO_INSPECT', 2);
  await doReturn(o6, 1, 1, 'Did not fit', 'RESTOCKED', 3);
  await doReturn(o1, 0, 1, 'Cream jar arrived cracked', 'DAMAGED', 8);
  await doReturn(o6, 0, 1, 'Colour different from the photo', 'SELLER_CHECK', 1);

  // ---------- promotions ----------
  await prisma.promotion.create({ data: { sellerId: nur.id, productId: productIds['Hydrating Face Cream'], name: '12.12 Skincare sale', type: 'PERCENT', value: 15, startsAt: ago(2), endsAt: ahead(10), status: 'APPROVED', decidedById: admin.id, decidedAt: ago(3) } });
  await prisma.promotion.create({ data: { sellerId: urban.id, productId: productIds['Linen Overshirt'], name: 'Weekend overshirt deal', type: 'FIXED', value: 2000, startsAt: ahead(2), endsAt: ahead(9), status: 'PENDING' } });
  await prisma.promotion.create({ data: { sellerId: kopi.id, productId: productIds['Cold Brew Pack'], skuId: skus['KC-CBP-12'].id, name: 'Half price cold brew', type: 'PERCENT', value: 50, startsAt: ahead(1), endsAt: ahead(5), status: 'REJECTED', rejectReason: 'A 50% discount would take the price below cost. Please keep it to 30% or less.', decidedById: admin.id, decidedAt: ago(1) } });

  // ---------- currency ----------
  await prisma.exchangeRate.createMany({ data: [{ currency: 'SGD', rateToBase: 3.45, note: 'Demo rate' }, { currency: 'USD', rateToBase: 4.72, note: 'Demo rate' }] });

  // ---------- counters so new numbers carry on ----------
  const counter = (name: string, value: number) => prisma.counter.upsert({ where: { name }, update: { value }, create: { name, value } });
  await counter('order', orderNo); await counter('inbound', inboundNo); await counter('return', returnNo);

  console.log(`Demo data ready. Orders ${10001}-${orderNo}, ${inboundNo} shipments, ${returnNo - 2000} returns.`);
  console.log(`Logins (password ${DEMO_PASSWORD}): nur@example.com, urban@example.com, kopi@example.com (sellers), sweet@example.com (pending seller), warehouse@example.com and reviewer@example.com (staff).`);
}

main().catch((e) => { console.error(e); process.exitCode = 1; }).finally(() => prisma.$disconnect());
