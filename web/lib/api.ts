// Thin fetch wrapper: attaches the token, refreshes it once on 401, and turns errors into readable messages.
import { getActing } from './acting';
import { sitePath, withBase } from './base';

/**
 * Not a token: just a note that this browser may hold a sign-in cookie, so the app knows whether
 * it is worth asking for a new access token when the page loads.
 */
const SIGNED_IN = 'sb_signedin';
export type Tokens = { accessToken: string; refreshToken?: string };

/**
 * The access token is kept in memory only, and the long-lived sign-in sits in a cookie the page
 * cannot read (httpOnly). So a cross-site scripting bug in the back office cannot walk off with an
 * administrator's login. The cost is that a page reload asks for a fresh access token, which is one
 * quick request.
 */
let accessToken: string | null = null;

export function signedInBefore(): boolean {
  if (typeof window === 'undefined') return false;
  try { return localStorage.getItem(SIGNED_IN) === '1'; } catch { return false; }
}
function noteSignedIn(on: boolean) {
  try { on ? localStorage.setItem(SIGNED_IN, '1') : localStorage.removeItem(SIGNED_IN); } catch {}
}

/** The token this page is using, or null. There is deliberately no way to read the long-lived one. */
export function getTokens(): Tokens | null {
  return accessToken ? { accessToken } : null;
}

/** Called after signing in, and with null to forget everything this page holds. */
export function setTokens(t: Tokens | null) {
  accessToken = t?.accessToken ?? null;
  noteSignedIn(!!t);
}

/** True when this page could get a token if it asked: either it has one, or a cookie may still be good. */
export function mightBeSignedIn(): boolean {
  return !!accessToken || signedInBefore();
}

export class ApiError extends Error {
  /** True when the password was right but the account also needs a code from an authenticator app. */
  twoFactorRequired: boolean;
  constructor(message: string, public status: number, body?: { twoFactorRequired?: boolean }) {
    super(message);
    this.twoFactorRequired = body?.twoFactorRequired === true;
  }
}

let refreshing: Promise<boolean> | null = null;
/** Asks for a new access token. The refresh token travels as the cookie, so nothing is sent in the body. */
export async function refresh(): Promise<boolean> {
  refreshing ??= fetch(withBase('/api/auth/refresh'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    .then(async (r) => { if (!r.ok) { setTokens(null); return false; } setTokens(await r.json()); return true; })
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

/** Ends every session of this person on the server, then forgets what this page holds. */
export async function logout(): Promise<void> {
  try { await request('/api/auth/logout', { method: 'POST', body: {} }); } catch {}
  setTokens(null);
}

export type ApiOpts = { method?: string; body?: unknown; form?: FormData; /** Do this as the given seller: used by the admin screens that add or edit a seller's products. */ as?: string };

async function send(path: string, opts: ApiOpts, token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  // An administrator can act for a seller: either asked for on this call, or on the seller screens. Sign-in routes never carry it.
  if (typeof window !== 'undefined' && !path.startsWith('/api/auth/')) {
    const acting = opts.as ?? (sitePath(window.location.pathname).startsWith('/seller') ? getActing()?.id : null);
    if (acting) headers['X-Acting-Seller'] = acting;
  }
  let body: BodyInit | undefined;
  if (opts.form) body = opts.form;
  else if (opts.body !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(opts.body); }
  try {
    return await fetch(withBase(path), { method: opts.method ?? (body ? 'POST' : 'GET'), headers, body });
  } catch {
    throw new ApiError('Cannot reach the web server. Is "npm run dev" still running in the web folder?', 0);
  }
}

async function request(path: string, opts: ApiOpts = {}) {
  let res = await send(path, opts, accessToken ?? undefined);
  // Never retry the sign-in routes: a 401 there is the real answer (wrong password, or a code is needed).
  const isAuthRoute = path.startsWith('/api/auth/');
  if (res.status === 401 && !isAuthRoute && mightBeSignedIn() && (await refresh())) res = await send(path, opts, accessToken ?? undefined);
  if (res.status === 401 && !isAuthRoute) {
    setTokens(null);
    if (typeof window !== 'undefined') window.location.href = withBase('/login');
  }
  if (!res.ok) {
    let msg = res.status >= 500
      ? `The backend did not answer (${res.status}). Make sure it is running on port 3000 (npm run start:dev in the main folder).`
      : `Request failed (${res.status})`;
    let body: { twoFactorRequired?: boolean } | undefined;
    try {
      const j = await res.json();
      body = j;
      msg = Array.isArray(j.message) ? j.message.join('. ') : j.message || msg;
    } catch {}
    throw new ApiError(msg, res.status, body);
  }
  return res;
}

/** JSON request. Returns null for empty responses. */
export async function api<T = any>(path: string, opts: ApiOpts = {}): Promise<T> {
  const res = await request(path, opts);
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

/** Downloads a file (CSV) with the login token attached. */
export async function download(path: string, filename: string) {
  const res = await request(path);
  const url = URL.createObjectURL(await res.blob());
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.appendChild(a); a.click(); a.remove();
  URL.revokeObjectURL(url);
}
