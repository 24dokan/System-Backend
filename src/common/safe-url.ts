/**
 * Checks links that someone typed into the admin screens before the website turns them into
 * something a shopper can click. Only two kinds are allowed:
 *   - a page on this website, written as /shop or /stores/nur-beauty
 *   - a full web address, written as https://example.com/... (or http://)
 *
 * Everything else is refused. The one that matters is "javascript:", because a link like that runs
 * code in the browser of whoever clicks it, which would let a person who can edit banners take over
 * a shopper's or an administrator's session.
 */

/** Schemes that run code or carry their own content. Never allowed in a link. */
const BAD_SCHEMES = ['javascript', 'data', 'vbscript', 'file', 'blob', 'about', 'jar', 'livescript', 'mocha'];

/**
 * Characters a browser quietly skips when it reads a link. They are written as numbers rather than
 * as escapes in a pattern, because some of them end a line and would break the source file.
 * Covers the C0 controls and space, delete, the C1 controls and no-break space, the zero width and
 * direction marks, the line and paragraph separators, the Unicode spaces, and the byte order mark.
 */
function isSkipped(code: number): boolean {
  return (
    code <= 0x20 ||
    code === 0x7f ||
    (code >= 0x80 && code <= 0xa0) ||
    (code >= 0x200b && code <= 0x200f) ||
    (code >= 0x2028 && code <= 0x202f) ||
    (code >= 0x205f && code <= 0x2060) ||
    code === 0x3000 ||
    code === 0xfeff
  );
}

/** A control character inside a link is never meant well. Tab, newline and carriage return included. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code === 0x7f) return true;
  }
  return false;
}

/**
 * The scheme at the front of a link, with the skipped characters taken out, so "java\tscript:",
 * " JAVASCRIPT:" and a zero width space in the middle are all seen for what they are.
 */
function schemeOf(value: string): string | null {
  const colon = value.indexOf(':');
  if (colon < 0) return null;
  let head = '';
  for (let i = 0; i < colon; i++) {
    const code = value.charCodeAt(i);
    if (!isSkipped(code)) head += value[i];
  }
  head = head.toLowerCase();
  return /^[a-z][a-z0-9+.-]*$/.test(head) ? head : null;
}

/**
 * Returns the link, tidied up, or null when it is not allowed.
 * `maxLength` guards the database column.
 */
export function safeLink(value: unknown, maxLength = 300): string | null {
  if (typeof value !== 'string') return null;
  if (hasControlCharacter(value)) return null;
  const link = value.trim();
  if (!link || link.length > maxLength) return null;

  const scheme = schemeOf(link);
  if (scheme) {
    if (BAD_SCHEMES.includes(scheme)) return null;
    if (scheme !== 'http' && scheme !== 'https') return null;
    try {
      const url = new URL(link);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
      if (!url.hostname) return null;
      const out = url.toString();
      return out.length > maxLength ? null : out;
    } catch {
      return null;
    }
  }

  // No scheme, so it has to be a path on this website.
  // "//evil.example" is a link to another site in disguise, and "/\evil" is the same thing in some browsers.
  if (!link.startsWith('/') || link.startsWith('//') || link.startsWith('/\\')) return null;
  // A skipped character anywhere in a path has no honest use either.
  for (let i = 0; i < link.length; i++) if (isSkipped(link.charCodeAt(i)) && link[i] !== ' ') return null;
  return link;
}

/**
 * Like safeLink, but only a page on this website. For links where going off to another site makes
 * no sense, such as the "See all" link on a block of products.
 */
export function safeInternalPath(value: unknown, maxLength = 300): string | null {
  const link = safeLink(value, maxLength);
  return link && link.startsWith('/') ? link : null;
}

/** True when the link is allowed. Used by the validation decorator. An empty value is fine, because the field is optional. */
export const isSafeLink = (value: unknown, maxLength = 300): boolean =>
  value === undefined || value === null || value === '' || safeLink(value, maxLength) !== null;

export const SAFE_LINK_MESSAGE = 'Use a page on this website such as /shop, or a full web address starting with https://';
