import { ALL_SELLER_KEYS, SELLER_PRESETS, cleanSellerPermissions, neededSellerPermission, sellerAllows } from './seller-permissions';

describe('seller team permissions', () => {
  it('maps requests to the area they belong to', () => {
    expect(neededSellerPermission('GET', '/api/products?page=2')).toBe('products.view');
    expect(neededSellerPermission('POST', '/api/products/pictures/assign')).toBe('products.edit');
    expect(neededSellerPermission('PATCH', '/api/orders/abc/status')).toBe('orders.edit');
    expect(neededSellerPermission('GET', '/api/returns')).toBe('orders.view');
    expect(neededSellerPermission('PUT', '/api/stock/x')).toBe('stock.edit');
    expect(neededSellerPermission('GET', '/api/reports/sales')).toBe('reports.view');
    expect(neededSellerPermission('GET', '/api/settlements')).toBe('earnings.view');
    expect(neededSellerPermission('PATCH', '/api/sellers/me')).toBe('profile.edit');
  });
  it('leaves shared routes open and does not match look-alike paths', () => {
    expect(neededSellerPermission('GET', '/api/sellers/me')).toBe(null);
    expect(neededSellerPermission('GET', '/api/notifications')).toBe(null);
    expect(neededSellerPermission('POST', '/api/media/upload-url')).toBe(null);
    expect(neededSellerPermission('GET', '/api/productsx')).toBe(null);
    expect(neededSellerPermission('GET', '/api/team')).toBe(null);
  });
  it('lets edit stand in for view, and nothing else', () => {
    expect(sellerAllows(['orders.edit'], 'orders.view')).toBe(true);
    expect(sellerAllows(['orders.view'], 'orders.edit')).toBe(false);
    expect(sellerAllows([], 'stock.view')).toBe(false);
    expect(sellerAllows([], null)).toBe(true);
  });
  it('cleans what the owner sends', () => {
    expect(cleanSellerPermissions(['orders.edit', 'bogus', 'orders.edit', 5, 'earnings.view'])).toEqual(['orders.view', 'orders.edit', 'earnings.view']);
    expect(cleanSellerPermissions('x')).toEqual([]);
    expect(cleanSellerPermissions(undefined)).toEqual([]);
  });
  it('presets only use real keys and already include view with edit', () => {
    for (const p of SELLER_PRESETS) {
      expect(p.keys.every((k) => ALL_SELLER_KEYS.includes(k))).toBe(true);
      expect(cleanSellerPermissions(p.keys)).toEqual(ALL_SELLER_KEYS.filter((k) => p.keys.includes(k)));
    }
  });
});
