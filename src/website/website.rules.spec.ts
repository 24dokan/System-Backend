import { checkOrder, cleanConfig, cleanSlug, cleanWidgetCode, DEFAULT_HOME, mainPage, MAIN_PAGES, moveItem, requiredParts, RESERVED_SLUGS, cleanBuiltinContent } from './website.rules';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';

describe('cleanConfig', () => {
  it('keeps a placement banner block and drops unknown keys', () => {
    expect(cleanConfig('BANNERS', { mode: 'PLACEMENT', placement: 'HOME_MIDDLE', layout: 'SLIDER', evil: 1 })).toEqual({ mode: 'PLACEMENT', layout: 'SLIDER', placement: 'HOME_MIDDLE' });
  });
  it('needs at least one banner when picking', () => {
    expect(() => cleanConfig('BANNERS', { mode: 'PICK', bannerIds: [] })).toThrow();
    expect(cleanConfig('BANNERS', { mode: 'PICK', bannerIds: [A, A, B] }).bannerIds).toEqual([A, B]);
  });
  it('limits product lists to 1-60 and needs the right target', () => {
    expect(cleanConfig('PRODUCTS', { source: 'NEW', limit: 500 }).limit).toBe(60);
    expect(cleanConfig('PRODUCTS', { source: 'NEW', limit: 0 }).limit).toBe(12);
    expect(() => cleanConfig('PRODUCTS', { source: 'CATEGORY' })).toThrow();
    expect(() => cleanConfig('PRODUCTS', { source: 'SELLER', sellerId: 'nope' })).toThrow();
    expect(() => cleanConfig('PRODUCTS', { source: 'HAND', productIds: [] })).toThrow();
    expect(cleanConfig('PRODUCTS', { source: 'HAND', productIds: [A, B] }).productIds).toEqual([A, B]);
  });
  it('only allows see-all links inside the shop', () => {
    expect(cleanConfig('PRODUCTS', { source: 'NEW', seeAllUrl: 'https://evil.example' }).seeAllUrl).toBe(undefined);
    expect(cleanConfig('PRODUCTS', { source: 'NEW', seeAllUrl: '//evil.example' }).seeAllUrl).toBe(undefined);
    expect(cleanConfig('PRODUCTS', { source: 'NEW', seeAllUrl: '/shop?onSale=1' }).seeAllUrl).toBe('/shop?onSale=1');
  });
  it('rejects bad ids in lists', () => {
    expect(() => cleanConfig('CATEGORIES', { ids: ['x'] })).toThrow();
    expect(cleanConfig('CATEGORIES', {}).ids).toEqual([]);
    expect(() => cleanConfig('STORES', { sellerIds: [] })).toThrow();
  });
  it('needs text and a widget', () => {
    expect(() => cleanConfig('TEXT', { heading: ' ', body: '' })).toThrow();
    expect(cleanConfig('TEXT', { heading: ' Hi ' }).heading).toBe('Hi');
    expect(() => cleanConfig('WIDGET', {})).toThrow();
    expect(cleanConfig('WIDGET', { widgetId: A })).toEqual({ widgetId: A });
  });
});

describe('cleanSlug', () => {
  it('makes a tidy address', () => { expect(cleanSlug(' Eid Sale 2026! ')).toBe('eid-sale-2026'); });
  it('refuses empty and shop addresses', () => {
    expect(() => cleanSlug('!!!')).toThrow();
    expect(() => cleanSlug('Shop')).toThrow();
    expect(() => cleanSlug('admin')).toThrow();
  });
});

describe('ordering', () => {
  it('accepts a permutation only', () => {
    expect(checkOrder(['a', 'b'], ['b', 'a'])).toEqual(['b', 'a']);
    expect(() => checkOrder(['a', 'b'], ['a'])).toThrow();
    expect(() => checkOrder(['a', 'b'], ['a', 'a'])).toThrow();
    expect(() => checkOrder(['a', 'b'], ['a', 'c'])).toThrow();
  });
  it('moves an item and stops at the ends', () => {
    expect(moveItem([1, 2, 3], 1, -1)).toEqual([2, 1, 3]);
    expect(moveItem([1, 2, 3], 0, -1)).toEqual([1, 2, 3]);
    expect(moveItem([1, 2, 3], 2, 1)).toEqual([1, 2, 3]);
  });
});

describe('widget code', () => {
  it('caps the size', () => {
    expect(() => cleanWidgetCode({ html: 'x'.repeat(60_001) })).toThrow();
    expect(cleanWidgetCode({ css: 'a{}' })).toEqual({ html: '', css: 'a{}', js: '' });
  });
});

describe('default home page', () => {
  it('only holds blocks that pass the same checks as edited ones', () => {
    const norm = (o: object) => JSON.stringify(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : 1)));
    for (const b of DEFAULT_HOME) expect(norm(cleanConfig(b.type, b.config))).toBe(norm(b.config));
  });
});

describe('main pages', () => {
  it('knows the pages of the shop and the parts each must keep', () => {
    expect(mainPage('become-a-seller')?.url).toBe('/become-a-seller');
    expect(requiredParts('become-a-seller')).toContain('packages');
    expect(requiredParts('stores')).toEqual(['stores-list']);
    expect(requiredParts('some-custom-page')).toEqual([]);
  });
  it('keeps every main page address away from custom pages', () => {
    for (const m of MAIN_PAGES) expect(m.slug === 'home' || RESERVED_SLUGS.includes(m.slug)).toBe(true);
  });
  it('checks the name of a built-in part', () => {
    expect(cleanConfig('BUILTIN', { part: 'packages' })).toEqual({ part: 'packages' });
    expect(() => cleanConfig('BUILTIN', { part: '<script>' })).toThrow();
  });
});

describe('cleanBuiltinContent', () => {
  it('keeps marketplaces tidy and checks the logo id', () => {
    const logo = '123e4567-e89b-42d3-a456-426614174000';
    const out: any = cleanBuiltinContent('marketplaces', { title: ' Hi ', text: 'x', items: [{ name: ' Shopee ', live: true, logoMediaId: logo }, { name: 'Zalora', live: false }] });
    expect(out.title).toBe('Hi');
    expect(out.items[0]).toEqual({ name: 'Shopee', live: true, logoMediaId: logo });
    expect(out.items[1]).toEqual({ name: 'Zalora', live: false });
    expect(() => cleanBuiltinContent('marketplaces', { title: '', text: '', items: [{ name: 'A', logoMediaId: 'nope' }] })).toThrow();
    expect(() => cleanBuiltinContent('marketplaces', { title: '', text: '', items: [{ name: '' }] })).toThrow();
  });
  it('cleans packages and pads compare rows to the columns', () => {
    const pk: any = cleanBuiltinContent('packages', { title: 'T', subtitle: 'S', cards: [{ name: 'Silver', priceMyr: '1290', features: ['a', ' ', 'b'], popular: true }] });
    expect(pk.cards[0].priceMyr).toBe(1290);
    expect(pk.cards[0].features).toEqual(['a', 'b']);
    expect(pk.cards[0].cta).toBe('Pick Silver');
    const cp: any = cleanBuiltinContent('compare', { title: 'C', cols: ['A', 'B', 'C'], groups: [{ group: 'G', rows: [{ label: 'L', v: ['✓'] }] }] });
    expect(cp.groups[0].rows[0].v).toEqual(['✓', '', '']);
  });
  it('refuses parts with nothing to edit', () => { expect(() => cleanBuiltinContent('seller-login', {})).toThrow(); });
});
