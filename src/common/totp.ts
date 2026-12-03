/**
 * Two-step login codes (TOTP), the kind Google Authenticator, Microsoft Authenticator and Authy show.
 * Written here with Node's own crypto so the app needs no extra package.
 * Follows RFC 4226 (HOTP) and RFC 6238 (TOTP): HMAC-SHA1, 30 second steps, 6 digits.
 */
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; // RFC 4648 base32
export const STEP_SECONDS = 30;
export const DIGITS = 6;

export function base32Encode(buf: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  while (out.length % 8 !== 0) out += '=';
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/=+$/, '').replace(/\s/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const ch of clean) {
    const i = ALPHABET.indexOf(ch);
    if (i < 0) throw new Error('That is not a valid base32 secret');
    value = (value << 5) | i;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A fresh secret to show as a QR code. 20 random bytes, which is what RFC 4226 recommends. */
export function randomSecret(): string {
  return base32Encode(randomBytes(20)).replace(/=+$/, '');
}

/** One code for one counter value (RFC 4226). */
export function hotp(secret: Buffer, counter: number, digits = DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac('sha1', secret).update(message).digest();
  const offset = mac[mac.length - 1] & 0x0f;
  const binary = ((mac[offset] & 0x7f) << 24) | (mac[offset + 1] << 16) | (mac[offset + 2] << 8) | mac[offset + 3];
  return String(binary % 10 ** digits).padStart(digits, '0');
}

/** The code for a moment in time. `atMs` is milliseconds, as Date.now() gives. */
export function totp(secretBase32: string, atMs = Date.now(), step = STEP_SECONDS, digits = DIGITS): string {
  return hotp(base32Decode(secretBase32), Math.floor(atMs / 1000 / step), digits);
}

/**
 * Checks a code the person typed. `window` is how many 30 second steps either side are still accepted,
 * which covers a phone clock that is slightly out and the few seconds spent typing.
 */
export function verifyTotp(secretBase32: string, code: string, atMs = Date.now(), window = 1): boolean {
  const typed = (code ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(typed)) return false;
  const secret = base32Decode(secretBase32);
  const now = Math.floor(atMs / 1000 / STEP_SECONDS);
  const want = Buffer.from(typed);
  for (let i = -window; i <= window; i++) {
    const candidate = Buffer.from(hotp(secret, now + i));
    if (candidate.length === want.length && timingSafeEqual(candidate, want)) return true;
  }
  return false;
}

/** The link behind the QR code. Authenticator apps read this. */
export function otpauthUrl(accountLabel: string, secretBase32: string, issuer = '24Dokan'): string {
  const label = encodeURIComponent(`${issuer}:${accountLabel}`);
  const q = new URLSearchParams({ secret: secretBase32, issuer, algorithm: 'SHA1', digits: String(DIGITS), period: String(STEP_SECONDS) });
  return `otpauth://totp/${label}?${q}`;
}

/** Codes to print and keep, for a lost or wiped phone. Shown once; only their hashes are stored. */
export function recoveryCodes(count = 8): string[] {
  const out: string[] = [];
  while (out.length < count) {
    const raw = base32Encode(randomBytes(10)).replace(/=+$/, '').slice(0, 10);
    out.push(`${raw.slice(0, 5)}-${raw.slice(5)}`);
  }
  return out;
}

const tidyCode = (s: string) => (s ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');

/**
 * What gets stored for a recovery code. A plain SHA-256 is right here, unlike for a password:
 * the code is 50 random bits chosen by the server, so there is nothing to guess from the hash.
 */
export function hashRecoveryCode(code: string): string {
  return createHash('sha256').update(tidyCode(code)).digest('hex');
}

/** Compares a typed recovery code with a stored hash, ignoring case and the dash. */
export function sameRecoveryCode(typed: string, storedHash: string): boolean {
  if (!typed || !storedHash) return false;
  const a = Buffer.from(hashRecoveryCode(typed));
  const b = Buffer.from(storedHash);
  return a.length === b.length && timingSafeEqual(a, b);
}
