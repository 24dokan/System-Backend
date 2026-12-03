/**
 * Mirror of the backend's link check (src/common/safe-url.ts), used when the page draws a link that
 * someone typed into the admin screens. The backend refuses a bad link on the way in; this is the
 * second lock, so an old row saved before that check, or a link from anywhere else, still cannot run
 * code in a shopper's browser.
 */
const BAD_SCHEMES = ['javascript', 'data', 'vbscript', 'file', 'blob', 'about', 'jar', 'livescript', 'mocha'];

function isSkipped(code: number): boolean {
  return (
    code <= 0x20 || code === 0x7f || (code >= 0x80 && code <= 0xa0) ||
    (code >= 0x200b && code <= 0x200f) || (code >= 0x2028 && code <= 0x202f) ||
    (code >= 0x205f && code <= 0x2060) || code === 0x3000 || code === 0xfeff
  );
}

function schemeOf(value: string): string | null {
  const colon = value.indexOf(':');
  if (colon < 0) return null;
  let head = '';
  for (let i = 0; i < colon; i++) if (!isSkipped(value.charCodeAt(i))) head += value[i];
  head = head.toLowerCase();
  return /^[a-z][a-z0-9+.-]*$/.test(head) ? head : null;
}

/** Returns the link when it is safe to put in an href, otherwise null. */
export function safeHref(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return null;
  }
  const link = value.trim();
  if (!link || link.length > 2000) return null;
  const scheme = schemeOf(link);
  if (scheme) {
    if (BAD_SCHEMES.includes(scheme) || (scheme !== 'http' && scheme !== 'https')) return null;
    try {
      const url = new URL(link);
      return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null;
    } catch {
      return null;
    }
  }
  if (!link.startsWith('/') || link.startsWith('//') || link.startsWith('/\\')) return null;
  return link;
}

/** True when the link points off this site, so it needs a plain anchor rather than a Next link. */
export const isExternal = (href: string) => /^https?:/i.test(href);
