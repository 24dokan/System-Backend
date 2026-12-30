import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

/**
 * Seals a Shopify access token before it is stored: AES-256-GCM, with a key made from SHOPIFY_TOKEN_SECRET, or from
 * JWT_ACCESS_SECRET when that is not set, so no new setting is needed to start. Format: iv.tag.data in base64.
 */
const key = (secret: string) => createHash('sha256').update(`shopify-token:${secret}`).digest();

export function sealToken(token: string, secret: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key(secret), iv);
  const data = Buffer.concat([c.update(token, 'utf8'), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString('base64')).join('.');
}

export function openToken(sealed: string, secret: string): string {
  const [iv, tag, data] = sealed.split('.').map((x) => Buffer.from(x, 'base64'));
  const d = createDecipheriv('aes-256-gcm', key(secret), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString('utf8');
}
