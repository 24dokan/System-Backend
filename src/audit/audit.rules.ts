/**
 * What goes into the audit log, and what must never go into it.
 *
 * The log exists so that "who changed this, and when" always has an answer. That is only useful if
 * the log itself is safe to read, so passwords, tokens, bank numbers and codes are taken out first.
 */

/** Field names whose value is replaced with "[removed]", wherever they appear in the body. */
const SECRET_FIELDS = [
  'password', 'currentpassword', 'newpassword', 'passwordhash', 'current',
  'token', 'accesstoken', 'refreshtoken', 'apikey', 'secret', 'twofactorsecret',
  'code', 'recoverycode', 'recoverycodes', 'otp', 'pin', 'cvv', 'cvc',
  'bankaccountnumber', 'idnumber', 'cardnumber',
];

const MAX_STRING = 500;
const MAX_DEPTH = 4;
const MAX_KEYS = 60;

/** Only write-type requests are worth keeping. A GET changes nothing. */
export function shouldAudit(method: string, path: string): boolean {
  if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(method.toUpperCase())) return false;
  // These are either noise or already counted elsewhere, and the first two carry passwords.
  const skip = ['/api/auth/refresh', '/api/store/auth/refresh', '/api/store/cart', '/api/store/banners'];
  return !skip.some((s) => path.startsWith(s));
}

/** Copies the body with secrets removed, strings shortened and nesting cut off. */
export function scrubBody(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === 'string') return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}...` : value;
  if (typeof value === 'number' || typeof value === 'boolean') return value;
  if (depth >= MAX_DEPTH) return '[too deep]';
  if (Array.isArray(value)) return value.slice(0, MAX_KEYS).map((v) => scrubBody(v, depth + 1));
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, v] of Object.entries(value as Record<string, unknown>).slice(0, MAX_KEYS)) {
      out[key] = SECRET_FIELDS.includes(key.toLowerCase()) ? '[removed]' : scrubBody(v, depth + 1);
    }
    return out;
  }
  return undefined;
}

/** Short name for the list screen, e.g. "POST /api/orders". Numbers and ids are left in the path. */
export function actionName(method: string, path: string): string {
  return `${method.toUpperCase()} ${path.split('?')[0]}`.slice(0, 200);
}
