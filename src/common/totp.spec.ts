import { base32Decode, base32Encode, hashRecoveryCode, hotp, otpauthUrl, recoveryCodes, randomSecret, sameRecoveryCode, totp, verifyTotp } from './totp';

// The shared secret used by the test vectors in RFC 4226 and RFC 6238.
const RFC_SECRET = Buffer.from('12345678901234567890');
const RFC_SECRET_BASE32 = base32Encode(RFC_SECRET).replace(/=+$/, '');

describe('base32', () => {
  // Test vectors from RFC 4648 section 10.
  it('matches the RFC 4648 examples', () => {
    expect(base32Encode(Buffer.from(''))).toBe('');
    expect(base32Encode(Buffer.from('f'))).toBe('MY======');
    expect(base32Encode(Buffer.from('fo'))).toBe('MZXQ====');
    expect(base32Encode(Buffer.from('foo'))).toBe('MZXW6===');
    expect(base32Encode(Buffer.from('foob'))).toBe('MZXW6YQ=');
    expect(base32Encode(Buffer.from('fooba'))).toBe('MZXW6YTB');
    expect(base32Encode(Buffer.from('foobar'))).toBe('MZXW6YTBOI======');
  });

  it('decodes what it encodes', () => {
    for (const text of ['', 'f', 'fo', 'foo', 'foob', 'fooba', 'foobar', '12345678901234567890']) {
      expect(base32Decode(base32Encode(Buffer.from(text))).toString()).toBe(text);
    }
  });

  it('reads a secret without padding, in lower case, with spaces', () => {
    expect(base32Decode('mzxw 6ytb oi').toString()).toBe('foobar');
  });

  it('refuses characters that are not base32', () => {
    expect(() => base32Decode('MZXW6YTB!!')).toThrow();
  });
});

describe('hotp', () => {
  // Test vectors from RFC 4226 appendix D.
  it('matches the RFC 4226 vectors', () => {
    const want = ['755224', '287082', '359152', '969429', '338314', '254676', '287922', '162583', '399871', '520489'];
    want.forEach((code, counter) => expect(hotp(RFC_SECRET, counter)).toBe(code));
  });
});

describe('totp', () => {
  // Test vectors from RFC 6238 appendix B, the SHA1 rows, shortened to the 6 digits we use.
  it('matches the RFC 6238 vectors', () => {
    const vectors: [seconds: number, eightDigits: string][] = [
      [59, '94287082'],
      [1111111109, '07081804'],
      [1111111111, '14050471'],
      [1234567890, '89005924'],
      [2000000000, '69279037'],
      [20000000000, '65353130'],
    ];
    for (const [seconds, eight] of vectors) {
      expect(totp(RFC_SECRET_BASE32, seconds * 1000)).toBe(eight.slice(-6));
    }
  });

  it('accepts the current code', () => {
    const now = 1700000000000;
    expect(verifyTotp(RFC_SECRET_BASE32, totp(RFC_SECRET_BASE32, now), now)).toBe(true);
  });

  it('accepts a code from one step either side, for a phone clock that is out', () => {
    const now = 1700000000000;
    expect(verifyTotp(RFC_SECRET_BASE32, totp(RFC_SECRET_BASE32, now - 30_000), now)).toBe(true);
    expect(verifyTotp(RFC_SECRET_BASE32, totp(RFC_SECRET_BASE32, now + 30_000), now)).toBe(true);
  });

  it('turns away a code that is too old', () => {
    const now = 1700000000000;
    expect(verifyTotp(RFC_SECRET_BASE32, totp(RFC_SECRET_BASE32, now - 120_000), now)).toBe(false);
  });

  it('turns away anything that is not six digits', () => {
    const now = 1700000000000;
    expect(verifyTotp(RFC_SECRET_BASE32, '', now)).toBe(false);
    expect(verifyTotp(RFC_SECRET_BASE32, '12345', now)).toBe(false);
    expect(verifyTotp(RFC_SECRET_BASE32, 'abcdef', now)).toBe(false);
    expect(verifyTotp(RFC_SECRET_BASE32, '1234567', now)).toBe(false);
  });

  it('makes a secret an authenticator app can read', () => {
    const secret = randomSecret();
    expect(secret).toHaveLength(32);
    expect(otpauthUrl('nurul@example.com', secret)).toContain('otpauth://totp/24Dokan%3Anurul%40example.com?secret=');
  });
});

describe('recovery codes', () => {
  it('makes eight different codes', () => {
    const codes = recoveryCodes();
    expect(codes).toHaveLength(8);
    expect(new Set(codes).size).toBe(8);
    expect(/^[A-Z2-7]{5}-[A-Z2-7]{5}$/.test(codes[0])).toBe(true);
  });

  it('compares a typed code with the stored hash, ignoring case and the dash', () => {
    const stored = hashRecoveryCode('ABCDE-FGHIJ');
    expect(sameRecoveryCode('abcde-fghij', stored)).toBe(true);
    expect(sameRecoveryCode('abcdefghij', stored)).toBe(true);
    expect(sameRecoveryCode('ABCDE-FGHIJ', stored)).toBe(true);
    expect(sameRecoveryCode('abcde-fghik', stored)).toBe(false);
    expect(sameRecoveryCode('', stored)).toBe(false);
  });

  it('stores a hash, not the code itself', () => {
    const stored = hashRecoveryCode('ABCDE-FGHIJ');
    expect(stored).toHaveLength(64);
    expect(stored.includes('ABCDE')).toBe(false);
  });
});
