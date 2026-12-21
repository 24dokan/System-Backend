import { buildProducts, makeCategoryResolver, parsePrice, splitImages } from './import.parser';

const cats = [
  { id: 'c1', name: 'Fashion', parentId: null },
  { id: 'c2', name: 'Shoes', parentId: 'c1' },
  { id: 'c3', name: 'Shoes', parentId: 'c9' },
  { id: 'c9', name: 'Kids', parentId: null },
];
const resolve = makeCategoryResolver(cats);
const row = (o: Record<string, string>) => ({ product_key: 'p1', name: 'Sneaker', category: 'Fashion > Shoes', price: '10', ...o });

describe('parsePrice', () => {
  it.each([['59.90', 5990], ['10', 1000], ['0.5', 50], ['1.05', 105]])('%s', (s, n) => expect(parsePrice(s)).toBe(n));
  it.each(['-1', 'abc', '', '1.234', '1,000', '12.345', '1.2.3', '1,2,3.50', '1.299,5,0', '₺29', '29 TL', '1..5', ',', '.5.5'])('rejects %s', (s) => expect(parsePrice(s)).toBeNull());

  describe('as people write it in Turkey', () => {
    it.each([
      ['29,90', 2990], ['349,5', 34950], ['1.299,90', 129990], ['1.299.000,50', 129900050], ['1.299.000', 129900000],
      ['1,299.90', 129990], ['1 299,90', 129990], ['0,99', 99], ['5,', 500],
    ])('%s', (s, n) => expect(parsePrice(s)).toBe(n));
  });
});

describe('splitImages', () => {
  it('splits on the bar, trims, drops folders and repeats', () => {
    expect(splitImages(' Front.jpg | back.JPG |shirts\\Front.JPG| ')).toEqual(['Front.jpg', 'back.JPG']);
  });
  it('is empty for an empty cell', () => expect(splitImages('')).toEqual([]));
});

describe('category resolver', () => {
  it('matches full path', () => expect(resolve('fashion > shoes')).toEqual({ id: 'c2' }));
  it('rejects ambiguous leaf names', () => expect(resolve('Shoes')).toHaveProperty('error'));
  it('unique leaf works', () => expect(resolve('Kids')).toEqual({ id: 'c9' }));
  it('unknown', () => expect(resolve('Nope')).toHaveProperty('error'));
});

describe('buildProducts', () => {
  it('groups rows into one product with options', () => {
    const { valid, rejected } = buildProducts(
      [
        row({ option1_name: 'Size', option1_value: 'S', price: '10' }),
        row({ option1_value: 'M', price: '11.50' }),
      ],
      resolve,
    );
    expect(rejected).toEqual([]);
    expect(valid[0].options).toEqual([{ name: 'Size', values: ['S', 'M'] }]);
    expect(valid[0].skus.map((s) => s.priceMinor)).toEqual([1000, 1150]);
  });
  it('rejects a bad price and keeps other products', () => {
    const { valid, rejected } = buildProducts([row({ price: 'x' }), row({ product_key: 'p2' })], resolve);
    expect(valid.map((p) => p.key)).toEqual(['p2']);
    expect(rejected[0].errors[0]).toMatch(/Row 2: price/);
  });
  it('rejects duplicate variations', () => {
    const { rejected } = buildProducts(
      [row({ option1_name: 'Size', option1_value: 'S' }), row({ option1_value: 's' })],
      resolve,
    );
    expect(rejected[0].errors.join()).toMatch(/duplicate variation/);
  });
  it('rejects a missing option value', () => {
    const { rejected } = buildProducts([row({ option1_name: 'Size', option1_value: 'S' }), row({})], resolve);
    expect(rejected[0].errors.join()).toMatch(/every option needs a value/);
  });
  it('rejects the same sku_code in two products', () => {
    const { valid, rejected } = buildProducts([row({ sku_code: 'ab-1' }), row({ product_key: 'p2', sku_code: 'AB-1' })], resolve);
    expect(valid).toHaveLength(1);
    expect(rejected[0].key).toBe('p2');
  });
  it('rejects an empty product_key', () => {
    expect(buildProducts([row({ product_key: '' })], resolve).rejected[0].key).toBeNull();
  });

  describe('currencies', () => {
    const opts = { defaultCurrency: 'TRY', currencies: new Set(['MYR', 'TRY']) };
    it('uses the default for an empty cell and the cell when there is one', () => {
      const { valid, rejected } = buildProducts(
        [row({ option1_name: 'Size', option1_value: 'S' }), row({ option1_value: 'M', currency: 'myr' })], resolve, opts,
      );
      expect(rejected).toEqual([]);
      expect(valid[0].skus.map((s) => s.currency)).toEqual(['TRY', 'MYR']);
    });
    it('is ringgit when nothing says otherwise', () => {
      expect(buildProducts([row({})], resolve).valid[0].skus[0].currency).toBe('MYR');
    });
    it('rejects a currency that is not switched on, and lists the ones that are', () => {
      const { rejected } = buildProducts([row({ currency: 'USD' })], resolve, opts);
      expect(rejected[0].errors[0]).toMatch(/USD is not switched on.*MYR, TRY/);
    });
    it('rejects something that is not a code', () => {
      expect(buildProducts([row({ currency: 'lira' })], resolve, opts).rejected[0].errors[0]).toMatch(/three-letter/);
    });
    it('reads Turkish prices', () => {
      expect(buildProducts([row({ price: '1.299,90' })], resolve, opts).valid[0].skus[0].priceMinor).toBe(129990);
    });
  });

  describe('stock location', () => {
    it('defaults to the 24Dokan warehouse and reads own and both', () => {
      expect(buildProducts([row({})], resolve).valid[0].stockLocation).toBe('PLATFORM');
      expect(buildProducts([row({ stock_location: 'Own' })], resolve).valid[0].stockLocation).toBe('OWN');
      expect(buildProducts([row({ stock_location: ' BOTH ' })], resolve).valid[0].stockLocation).toBe('BOTH');
    });
    it('rejects a place it does not know', () => {
      expect(buildProducts([row({ stock_location: 'moon' })], resolve).rejected[0].errors[0]).toMatch(/stock_location/);
    });
  });

  describe('pictures', () => {
    it('collects names from every row of a product, once each', () => {
      const { valid } = buildProducts(
        [row({ option1_name: 'Size', option1_value: 'S', images: 'a.jpg|b.png' }), row({ option1_value: 'M', images: 'B.PNG|c.webp' })], resolve,
      );
      expect(valid[0].images).toEqual(['a.jpg', 'b.png', 'c.webp']);
    });
    it('has none when the column is empty or missing', () => expect(buildProducts([row({})], resolve).valid[0].images).toEqual([]));
    it('rejects something that is not a picture', () => {
      expect(buildProducts([row({ images: 'sheet.pdf' })], resolve).rejected[0].errors[0]).toMatch(/not a picture/);
    });
    it('rejects more than ten', () => {
      const many = Array.from({ length: 11 }, (_, i) => `p${i}.jpg`).join('|');
      expect(buildProducts([row({ images: many })], resolve).rejected[0].errors[0]).toMatch(/At most 10/);
    });
  });
});
