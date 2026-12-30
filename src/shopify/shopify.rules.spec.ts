import { OurSku, normalizeShopDomain, planStockUpdates, skuCodeFrom, codeFromHandle, isPrivateAddress, isShopifyPictureHost, normalizeStoreUrl, plainText, productsFromShopifyCsv, productsFromShopifyJson, toImportRows } from './shopify.rules';

describe('store addresses', () => {
  it('accepts shop addresses written in different ways', () => {
    expect(normalizeStoreUrl('my-shop.myshopify.com')).toBe('https://my-shop.myshopify.com');
    expect(normalizeStoreUrl('https://www.Example.com/collections/all?x=1')).toBe('https://www.example.com');
  });
  it('refuses addresses that point inside our own network', () => {
    for (const bad of ['http://localhost', '127.0.0.1', 'https://10.0.0.5', 'https://shop.local', 'https://user:pw@shop.com', 'https://shop.com:8080', 'ftp://shop.com', '']) {
      expect(normalizeStoreUrl(bad)).toBe(null);
    }
  });
  it('knows private network addresses', () => {
    for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.1.1', '172.16.0.1', '169.254.169.254', '::1', 'fd00::1', '::ffff:10.0.0.1']) expect(isPrivateAddress(ip)).toBe(true);
    for (const ip of ['8.8.8.8', '23.227.38.65', '2606:4700::1']) expect(isPrivateAddress(ip)).toBe(false);
  });
  it('fetches pictures only from Shopify', () => {
    expect(isShopifyPictureHost('https://cdn.shopify.com/s/files/1/a.jpg')).toBe(true);
    expect(isShopifyPictureHost('http://cdn.shopify.com/a.jpg')).toBe(false);
    expect(isShopifyPictureHost('https://evil.example.com/a.jpg')).toBe(false);
    expect(isShopifyPictureHost('https://shopify.com.evil.com/a.jpg')).toBe(false);
  });
});

describe('text and codes', () => {
  it('turns HTML into plain text', () => {
    expect(plainText('<p>Soft &amp; warm</p><ul><li>One</li><li>Two</li></ul>')).toBe('Soft & warm\n• One\n• Two');
  });
  it('makes a stable product code from a handle', () => {
    expect(codeFromHandle('red-t-shirt')).toBe('RED-T-SHIRT');
    expect(codeFromHandle('a'.repeat(50)).length).toBeLessThanOrEqual(30);
    const taken = new Set<string>();
    expect(codeFromHandle('shirt', taken)).toBe('SHIRT');
    expect(codeFromHandle('shirt', taken)).toBe('SHIRT-2');
  });
});

const json = {
  products: [
    { handle: 'tee', title: 'Tee', body_html: '<p>Nice</p>', product_type: 'Shirts', options: [{ name: 'Size' }], images: [{ src: 'https://cdn.shopify.com/b.jpg', position: 2 }, { src: 'https://cdn.shopify.com/a.jpg', position: 1 }],
      variants: [{ sku: 'tee-s', price: '19.90', option1: 'S' }, { sku: 'tee-s', price: '21.00', option1: 'M' }] },
    { handle: 'mug', title: 'Mug', body_html: '', options: [{ name: 'Title' }], variants: [{ sku: '', price: '8.00', option1: 'Default Title' }], images: [] },
  ],
};

describe('Shopify products to import rows', () => {
  const products = productsFromShopifyJson(json);
  const ctx = { categoryId: 'cat-1', codes: new Map([['tee', 'TEE'], ['mug', 'MUG']]), pictureNames: new Map([['tee', ['shopify-tee-1.jpg', 'shopify-tee-2.jpg']]]) };
  const rows = toImportRows(products, ctx);
  it('reads products, in picture order', () => {
    expect(products.length).toBe(2);
    expect(products[0].images[0].endsWith('a.jpg')).toBe(true);
    expect(products[0].description).toBe('Nice');
  });
  it('makes one row per variant and puts the pictures on the first', () => {
    expect(rows.length).toBe(3);
    expect(rows[0].images).toBe('shopify-tee-1.jpg | shopify-tee-2.jpg');
    expect(rows[1].images).toBe('');
    expect(rows[0].option1_name).toBe('Size');
    expect(rows[1].option1_value).toBe('M');
    expect(rows[0].category).toBe('cat-1');
  });
  it('does not repeat a variant code and drops the single default option', () => {
    expect(rows[0].sku_code).toBe('TEE-S');
    expect(rows[1].sku_code).toBe('');
    expect(rows[2].option1_name).toBeUndefined();
    expect(rows[2].price).toBe('8.00');
  });
});

describe('Shopify CSV export', () => {
  it('groups rows by handle and collects extra pictures', () => {
    const rows: Record<string, string>[] = [
      { handle: 'tee', title: 'Tee', 'body (html)': '<p>Hi</p>', type: 'Shirts', 'option1 name': 'Size', 'option1 value': 'S', 'variant sku': 'T-S', 'variant price': '10', 'image src': 'https://cdn.shopify.com/1.jpg' },
      { handle: 'tee', title: '', 'option1 value': 'M', 'variant sku': 'T-M', 'variant price': '12', 'image src': '' },
      { handle: 'tee', title: '', 'option1 value': '', 'variant price': '', 'image src': 'https://cdn.shopify.com/2.jpg' },
    ];
    const [p] = productsFromShopifyCsv(rows);
    expect(p.variants.length).toBe(2);
    expect(p.images.length).toBe(2);
    expect(p.variants[1].values).toEqual(['M']);
  });
});

describe('shop addresses for the stock link', () => {
  it('accepts only permanent Shopify addresses', () => {
    expect(normalizeShopDomain(' https://My-Shop.myshopify.com/admin ')).toBe('my-shop.myshopify.com');
    for (const bad of ['www.my-shop.com', 'evil.com/x.myshopify.com', 'my-shop.myshopify.com.evil.com', '10.0.0.1', '']) expect(normalizeShopDomain(bad)).toBe(null);
  });
  it('writes a variant code the way the importer does', () => { expect(skuCodeFrom('tee s/1')).toBe('TEE-S-1'); });
});

describe('planStockUpdates', () => {
  const sku = (o: Partial<OurSku> & { id: string; code: string }): OurSku => ({ productId: 'p1', productCode: 'TEE', values: [], ownStock: 0, stockLocation: 'OWN', ...o });
  const ours = [sku({ id: 'a', code: 'TEE-S', values: ['S'], ownStock: 5 }), sku({ id: 'b', code: 'X-2', values: ['M'], ownStock: 3 }), sku({ id: 'c', code: 'MUG', productId: 'p2', productCode: 'MUG', ownStock: 0, stockLocation: 'PLATFORM' })];
  it('matches by code, then by product and option values, and skips what is the same', () => {
    const live = [
      { handle: 'tee', sku: 'tee-s', values: ['S'], qty: 5, title: 'Tee' },
      { handle: 'tee', sku: '', values: ['M'], qty: 9, title: 'Tee' },
      { handle: 'gone', sku: 'NOPE', values: [], qty: 1, title: 'Gone' },
    ];
    const plan = planStockUpdates(live, ours, { buffer: 0, takeOver: true });
    expect(plan.unchanged).toBe(1);
    expect(plan.updates).toEqual([{ skuId: 'b', productId: 'p1', qty: 9, was: 3 }]);
    expect(plan.unmatched.map((u) => u.handle)).toEqual(['gone']);
  });
  it('holds back the buffer, never goes below zero, and leaves untracked variants alone', () => {
    const live = [{ handle: 'tee', sku: 'TEE-S', values: ['S'], qty: 3, title: 'Tee' }, { handle: 'tee', sku: 'X-2', values: ['M'], qty: null, title: 'Tee' }];
    const plan = planStockUpdates(live, ours, { buffer: 5, takeOver: true });
    expect(plan.updates).toEqual([{ skuId: 'a', productId: 'p1', qty: 0, was: 5 }]);
    expect(plan.untracked).toBe(1);
  });
  it('switches products kept in the 24Dokan warehouse to the seller only when asked', () => {
    const live = [{ handle: 'mug', sku: '', values: [], qty: 7, title: 'Mug' }];
    expect(planStockUpdates(live, ours, { buffer: 0, takeOver: true }).switchProducts).toEqual(['p2']);
    expect(planStockUpdates(live, ours, { buffer: 0, takeOver: false }).switchProducts).toEqual([]);
  });
});
