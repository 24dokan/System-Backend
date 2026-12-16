/** The browser talks only to this app. /api/* is forwarded to the backend, so no CORS setup is needed. */
const API_URL = process.env.API_URL || 'http://127.0.0.1:3000';
const production = process.env.NODE_ENV === 'production';
/**
 * Set BASE_PATH=/exporters to serve the whole site under https://your-domain/exporters instead of at the root.
 * Next.js fixes it when it builds. Empty (the default) means the site lives at the root of its address.
 */
const BASE_PATH = (process.env.BASE_PATH || '').trim().replace(/^\/+|\/+$/g, '');
const basePath = BASE_PATH ? `/${BASE_PATH}` : '';

/**
 * Response headers for the pages.
 *
 * A note on script-src: there is no strict script policy here, and that is deliberate rather than an
 * oversight. Next.js draws its pages with inline scripts, and the website builder runs each custom
 * widget from an inline script inside a sandboxed frame, so a strict policy would need a nonce
 * threaded through both. Instead the things that actually carry risk are closed off: frames cannot
 * embed these pages, plugins are blocked, forms can only post back to this site, and a <base> tag
 * cannot be used to move every relative link somewhere else.
 *
 * The widget frames stay safe by a different route: they are served with sandbox="allow-scripts"
 * and no allow-same-origin, so widget code runs in its own origin and cannot read this page, its
 * cookies or the shopper's login.
 */
const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=(), usb=()' },
  { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
  {
    key: 'Content-Security-Policy',
    value: [
      "default-src 'self'",
      "img-src 'self' data: blob: https:",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
      "connect-src 'self'",
      // Widgets run in sandboxed frames made by this page, which count as the same origin here.
      "frame-src 'self'",
      "frame-ancestors 'self'",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
    ].join('; '),
  },
  // No includeSubDomains: under a path of a bigger domain it would force HTTPS on every other subdomain too.
  ...(production ? [{ key: 'Strict-Transport-Security', value: 'max-age=63072000' }] : []),
];

export default {
  // Packs the server and only the files it needs into .next/standalone, which is what the image runs.
  output: 'standalone',
  reactStrictMode: true,
  poweredByHeader: false,
  ...(basePath ? { basePath } : {}),
  // Lets the browser code add the base path to the calls Next.js does not prefix by itself (see lib/base.ts).
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
  async headers() {
    return [{ source: '/:path*', headers: securityHeaders }];
  },
  async redirects() {
    // Under a base path the root address has nothing on it, so send visitors to the site.
    return basePath ? [{ source: '/', destination: basePath, basePath: false, permanent: false }] : [];
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: `${API_URL}/api/:path*` }];
  },
};
