/**
 * Response headers that tell the browser what this API is allowed to do.
 * Written by hand rather than with a package, so the app needs no extra dependency.
 *
 * The API only ever answers with JSON, so the policy is "nothing is allowed" and then
 * widened for the two routes that are not JSON: the Swagger page and local file downloads.
 */
import type { NextFunction, Request, Response } from 'express';

const API_CSP = "default-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'; sandbox";
/** The Swagger page loads its own scripts, styles and fonts from this server, and draws inline. */
const DOCS_CSP = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'";
/** A picture or video is meant to be shown inside a page, so it cannot be sandboxed, but it must never run scripts. */
const FILE_CSP = "default-src 'none'; img-src 'self'; media-src 'self'; style-src 'none'; script-src 'none'; frame-ancestors 'none'; base-uri 'none'";

export interface HeaderOptions {
  /** True in production: adds Strict-Transport-Security, which tells browsers to use HTTPS only. */
  production?: boolean;
  /** How long browsers should remember the HTTPS rule. Two years is the usual value. */
  hstsSeconds?: number;
}

export function securityHeaders(options: HeaderOptions = {}) {
  // No includeSubDomains: when the site is served under a path of a bigger domain (24dokan.com/exporters),
  // this header would otherwise make browsers force HTTPS on every other subdomain of that domain too.
  const hsts = `max-age=${options.hstsSeconds ?? 63072000}`;
  return (req: Request, res: Response, next: NextFunction) => {
    const path = req.path || req.url || '';
    const isDocs = path === '/docs' || path.startsWith('/docs/') || path.startsWith('/docs-json');
    const isFile = path.startsWith('/api/media/local/file');

    res.setHeader('Content-Security-Policy', isDocs ? DOCS_CSP : isFile ? FILE_CSP : API_CSP);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // A picture may be loaded by the shop pages; everything else should not be read from another site at all.
    res.setHeader('Cross-Origin-Resource-Policy', isFile ? 'cross-origin' : 'same-origin');
    res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
    res.removeHeader('X-Powered-By');

    // Only promise HTTPS when the connection really is HTTPS, otherwise a local http install locks itself out.
    if (options.production && (req.secure || req.headers['x-forwarded-proto'] === 'https')) {
      res.setHeader('Strict-Transport-Security', hsts);
    }

    // Answers about one person must never be kept in a shared cache.
    if (path.startsWith('/api/') && !isFile) res.setHeader('Cache-Control', 'no-store');
    next();
  };
}
