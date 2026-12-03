import { isSafeLink, safeInternalPath, safeLink } from './safe-url';

describe('safeLink', () => {
  it('allows a page on this website', () => {
    expect(safeLink('/shop')).toBe('/shop');
    expect(safeLink('/stores/nur-beauty')).toBe('/stores/nur-beauty');
    expect(safeLink('/shop?categoryId=abc&page=2')).toBe('/shop?categoryId=abc&page=2');
    expect(safeLink('  /shop  ')).toBe('/shop');
  });

  it('allows a full web address', () => {
    expect(safeLink('https://example.com')).toBe('https://example.com/');
    expect(safeLink('https://example.com/a/b?c=d')).toBe('https://example.com/a/b?c=d');
    expect(safeLink('http://example.com/x')).toBe('http://example.com/x');
    expect(safeLink('HTTPS://EXAMPLE.COM/X')).toBe('https://example.com/X');
  });

  it('refuses javascript links, however they are written', () => {
    expect(safeLink('javascript:alert(1)')).toBeNull();
    expect(safeLink('JavaScript:alert(1)')).toBeNull();
    expect(safeLink('JAVASCRIPT:alert(document.cookie)')).toBeNull();
    expect(safeLink('  javascript:alert(1)')).toBeNull();
    expect(safeLink(`java${String.fromCharCode(9)}script:alert(1)`)).toBeNull();
    expect(safeLink(`java${String.fromCharCode(10)}script:alert(1)`)).toBeNull();
    expect(safeLink('java\u0000script:alert(1)')).toBeNull();
    expect(safeLink('\u0001javascript:alert(1)')).toBeNull();
    expect(safeLink(`java${String.fromCharCode(0x200b)}script:alert(1)`)).toBeNull();
  });

  it('refuses other schemes that carry their own content', () => {
    expect(safeLink('data:text/html,<script>alert(1)</script>')).toBeNull();
    expect(safeLink('vbscript:msgbox(1)')).toBeNull();
    expect(safeLink('file:///etc/passwd')).toBeNull();
    expect(safeLink('blob:https://example.com/x')).toBeNull();
    expect(safeLink('about:blank')).toBeNull();
    expect(safeLink('ftp://example.com/x')).toBeNull();
    expect(safeLink('mailto:someone@example.com')).toBeNull();
  });

  it('refuses a link to another site dressed up as a path', () => {
    expect(safeLink('//evil.example/steal')).toBeNull();
    expect(safeLink('/\\evil.example')).toBeNull();
  });

  it('refuses anything that is not a path or an address', () => {
    expect(safeLink('shop')).toBeNull();
    expect(safeLink('')).toBeNull();
    expect(safeLink('   ')).toBeNull();
    expect(safeLink(undefined)).toBeNull();
    expect(safeLink(null)).toBeNull();
    expect(safeLink(42)).toBeNull();
    expect(safeLink({ toString: () => '/shop' })).toBeNull();
  });

  it('refuses a link that is too long for the column', () => {
    expect(safeLink(`/shop?q=${'a'.repeat(400)}`)).toBeNull();
    expect(safeLink('/shop', 4)).toBeNull();
  });
});

describe('isSafeLink', () => {
  it('treats an empty value as fine, because the field is optional', () => {
    expect(isSafeLink(undefined)).toBe(true);
    expect(isSafeLink(null)).toBe(true);
    expect(isSafeLink('')).toBe(true);
  });

  it('follows safeLink for everything else', () => {
    expect(isSafeLink('/shop')).toBe(true);
    expect(isSafeLink('https://example.com')).toBe(true);
    expect(isSafeLink('javascript:alert(1)')).toBe(false);
  });
});

describe('safeInternalPath', () => {
  it('allows a page on this website', () => {
    expect(safeInternalPath('/shop')).toBe('/shop');
    expect(safeInternalPath('/shop?categoryId=abc')).toBe('/shop?categoryId=abc');
  });

  it('refuses another site, even a proper https one', () => {
    expect(safeInternalPath('https://example.com')).toBeNull();
    expect(safeInternalPath('//evil.example')).toBeNull();
    expect(safeInternalPath('javascript:alert(1)')).toBeNull();
  });
});
