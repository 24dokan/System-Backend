import { openToken, sealToken } from './token-crypto';

describe('sealed Shopify tokens', () => {
  it('opens with the same secret and not with another', () => {
    const sealed = sealToken('shpat_abc123', 'secret-one');
    expect(sealed.includes('shpat')).toBe(false);
    expect(openToken(sealed, 'secret-one')).toBe('shpat_abc123');
    expect(() => openToken(sealed, 'secret-two')).toThrow();
  });
  it('seals the same token differently each time', () => {
    expect(sealToken('t', 's')).not.toBe(sealToken('t', 's'));
  });
});
