import { addressText, FLAT_SHIPPING_MINOR, mergeLines, pickWarehouse, priceNow, sellable, shippingFor, stockLabel, validPostcode, packageCard } from './storefront.rules';

describe('shipping', () => {
  it('is free from RM80 and a flat fee below', () => {
    expect(shippingFor(7999)).toBe(FLAT_SHIPPING_MINOR);
    expect(shippingFor(8000)).toBe(0);
    expect(shippingFor(0)).toBe(0);
  });
});

describe('price now', () => {
  it('uses the best live promotion that covers the variation', () => {
    expect(priceNow(10000, 's1', [])).toEqual({ priceMinor: 10000, compareAtMinor: null });
    expect(priceNow(10000, 's1', [{ type: 'PERCENT', value: 20, skuId: null }, { type: 'FIXED', value: 500, skuId: 's1' }])).toEqual({ priceMinor: 8000, compareAtMinor: 10000 });
    expect(priceNow(10000, 's1', [{ type: 'PERCENT', value: 50, skuId: 's2' }]).priceMinor).toBe(10000);
  });
});

describe('stock', () => {
  it('sums sellable stock and never goes negative', () => {
    expect(sellable([{ onHand: 10, reserved: 4 }, { onHand: 2, reserved: 5 }])).toBe(6);
  });
  it('labels stock', () => {
    expect(stockLabel(0).state).toBe('out');
    expect(stockLabel(3)).toEqual({ state: 'low', text: 'Only 3 left' });
    expect(stockLabel(40).text).toBe('In stock');
  });
  it('picks the first warehouse that can fill every line', () => {
    const w = [{ id: 'A', stock: { x: 5, y: 0 } }, { id: 'B', stock: { x: 9, y: 4 } }];
    expect(pickWarehouse(w, [{ skuId: 'x', qty: 2 }, { skuId: 'y', qty: 2 }])).toBe('B');
    expect(pickWarehouse(w, [{ skuId: 'x', qty: 2 }])).toBe('A');
    expect(pickWarehouse(w, [{ skuId: 'y', qty: 9 }])).toBe(null);
  });
});

describe('addresses and baskets', () => {
  it('builds address text and checks postcodes', () => {
    expect(addressText({ recipient: 'A', phone: '1', line1: '12 Jalan Bunga', line2: '', city: 'Kuala Lumpur', state: 'WP Kuala Lumpur', postcode: '50000' })).toBe('12 Jalan Bunga\n50000 Kuala Lumpur\nWP Kuala Lumpur');
    expect(validPostcode('50000')).toBe(true);
    expect(validPostcode('5000')).toBe(false);
  });
  it('merges guest lines and caps them', () => {
    expect(mergeLines([{ skuId: 'a', qty: 2 }], [{ skuId: 'a', qty: 3 }, { skuId: 'b', qty: 1 }])).toEqual([{ skuId: 'a', qty: 5 }, { skuId: 'b', qty: 1 }]);
    expect(mergeLines([{ skuId: 'a', qty: 19 }], [{ skuId: 'a', qty: 9 }])).toEqual([{ skuId: 'a', qty: 20 }]);
  });
});

describe('packageCard', () => {
  const base = {
    id: 'p1', name: 'Silver', tagline: 'For a new shop', priceMinor: 29900, currency: 'MYR',
    billingPeriod: 'YEARLY' as const, isContactUs: false, isPopular: false,
    maxProducts: 100, maxSkus: 1000, maxMicroStores: 1,
    transactionFeePercent: '2.50', pickupFeeMinor: 500,
    features: [{ included: true, note: null, feature: { label: 'Own store page', groupName: 'Store' } }],
  };

  it('reads the price and how often it is paid', () => {
    const c = packageCard(base);
    expect(c.priceMinor).toBe(29900);
    expect(c.per).toBe('per year');
    expect(packageCard({ ...base, billingPeriod: 'MONTHLY' }).per).toBe('per month');
  });

  it('turns the caps into sentences a seller can read', () => {
    expect(packageCard(base).limits).toEqual(['100 products', '1,000 variations', '1 micro store']);
  });

  it('says unlimited rather than leaving a gap', () => {
    expect(packageCard({ ...base, maxProducts: null, maxSkus: null }).limits).toEqual([
      'Unlimited products', 'Unlimited variations', '1 micro store',
    ]);
  });

  it('uses the singular for one of something', () => {
    expect(packageCard({ ...base, maxProducts: 1 }).limits[0]).toBe('1 product');
  });

  it('hides the price when it is on request', () => {
    const c = packageCard({ ...base, isContactUs: true, priceMinor: 999900 });
    expect(c.priceMinor).toBeNull();
    expect(c.per).toBeNull();
    expect(c.isContactUs).toBe(true);
  });

  it('turns the fee into a number, because Prisma hands it over as a Decimal', () => {
    expect(packageCard(base).transactionFeePercent).toBe(2.5);
    expect(packageCard({ ...base, transactionFeePercent: null }).transactionFeePercent).toBe(0);
  });

  it('flattens the features for the page', () => {
    expect(packageCard(base).features).toEqual([{ label: 'Own store page', groupName: 'Store', included: true, note: null }]);
  });
});
