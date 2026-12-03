/**
 * The refresh token lives in a cookie the browser will not let JavaScript read (httpOnly).
 * That way a cross-site scripting bug in the admin screens cannot walk off with a seven day login.
 * Written by hand so the app needs no cookie package.
 */
import type { Request, Response } from 'express';

/** Staff, sellers and warehouse people. */
export const STAFF_REFRESH_COOKIE = 'sb_refresh';
/** Shoppers on the storefront. */
export const SHOP_REFRESH_COOKIE = 'dokan_refresh';

/** Reads one cookie from the request. Returns undefined when it is not there. */
export function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers?.cookie;
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(eq + 1).trim());
    } catch {
      return part.slice(eq + 1).trim();
    }
  }
  return undefined;
}

export interface CookieOptions {
  /** Adds Secure, so the cookie only travels over HTTPS. On in production. */
  secure?: boolean;
  /** How long the browser keeps it, in seconds. Match JWT_REFRESH_TTL. */
  maxAgeSeconds?: number;
}

/**
 * Builds the Set-Cookie line.
 * Path is /api, so the cookie is only sent to this API and not to every page of the website.
 * SameSite=Strict means another site cannot make the browser send it, which is what stops cross-site request forgery here.
 */
export function refreshCookie(name: string, value: string, options: CookieOptions = {}): string {
  const bits = [
    `${name}=${encodeURIComponent(value)}`,
    'Path=/api',
    'HttpOnly',
    'SameSite=Strict',
    `Max-Age=${Math.max(0, Math.floor(options.maxAgeSeconds ?? 7 * 24 * 60 * 60))}`,
  ];
  if (options.secure) bits.push('Secure');
  return bits.join('; ');
}

/** Builds the Set-Cookie line that removes the cookie. */
export function clearRefreshCookie(name: string, options: CookieOptions = {}): string {
  const bits = [`${name}=`, 'Path=/api', 'HttpOnly', 'SameSite=Strict', 'Max-Age=0'];
  if (options.secure) bits.push('Secure');
  return bits.join('; ');
}

/** Adds a Set-Cookie line without losing any already on the response. */
export function appendCookie(res: Response, line: string) {
  const existing = res.getHeader('Set-Cookie');
  const all = existing === undefined ? [] : Array.isArray(existing) ? existing.map(String) : [String(existing)];
  res.setHeader('Set-Cookie', [...all, line]);
}

/** Turns "15m", "7d", "3600" into seconds. Used to keep the cookie and the token expiring together. */
export function ttlSeconds(ttl: string | undefined, fallback: number): number {
  if (!ttl) return fallback;
  const m = /^(\d+)\s*([smhd])?$/.exec(ttl.trim());
  if (!m) return fallback;
  const n = Number(m[1]);
  const unit = m[2] ?? 's';
  return n * ({ s: 1, m: 60, h: 3600, d: 86400 } as const)[unit as 's' | 'm' | 'h' | 'd'];
}
