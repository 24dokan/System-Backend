'use client';
// Shopper side of the web app. Shoppers have their own login (separate from staff) and their own token store,
// so being logged in to the shop never touches the back office, and the other way round.
import { createContext, ReactNode, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ApiError } from './api';
import { withBase } from './base';

const GUEST_CART = 'dokan_cart';
const REF = 'dokan_ref';
/**
 * Not a token: just a note that this browser may hold a sign-in cookie, so the shop knows whether
 * it is worth asking for a new access token when the page loads.
 */
const SIGNED_IN = 'dokan_signedin';
type Tokens = { accessToken: string; refreshToken?: string };
export type Line = { skuId: string; qty: number };

const read = <T,>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) || 'null') ?? d; } catch { return d; } };
const write = (k: string, v: unknown) => { try { v === null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)); } catch {} };

/**
 * The access token is kept in memory only, and the long-lived sign-in sits in a cookie the page
 * cannot read. So a cross-site scripting bug on the shop cannot walk off with a shopper's login.
 * The cost is that a page reload asks for a fresh access token, which is one quick request.
 */
let accessToken: string | null = null;
const maybeSignedIn = () => { try { return localStorage.getItem(SIGNED_IN) === '1'; } catch { return false; } };
const noteSignedIn = (on: boolean) => { try { on ? localStorage.setItem(SIGNED_IN, '1') : localStorage.removeItem(SIGNED_IN); } catch {} };
export const forgetShopperToken = () => { accessToken = null; noteSignedIn(false); };

let refreshing: Promise<boolean> | null = null;
/** Asks for a new access token. The refresh token travels as the cookie, so nothing is sent in the body. */
async function refresh(): Promise<boolean> {
  refreshing ??= fetch(withBase('/api/store/auth/refresh'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' })
    .then(async (r) => {
      if (!r.ok) { forgetShopperToken(); return false; }
      const t = (await r.json()) as Tokens;
      accessToken = t.accessToken;
      noteSignedIn(true);
      return true;
    })
    .catch(() => false).finally(() => { refreshing = null; });
  return refreshing;
}

async function send(path: string, method: string, body: unknown, token?: string) {
  const headers: Record<string, string> = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  try { return await fetch(withBase(path), { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }); }
  catch { throw new ApiError('Cannot reach the shop right now. Please try again.', 0); }
}

/** Calls the shop API. Sends the shopper token when there is one, and refreshes it once if it has expired. */
export async function storeApi<T = any>(path: string, opts: { method?: string; body?: unknown } = {}): Promise<T> {
  const method = opts.method ?? (opts.body !== undefined ? 'POST' : 'GET');
  // Never retry the sign-in routes: a 401 there is the real answer (wrong email or password).
  const isAuthRoute = path.startsWith('auth/');
  let res = await send(`/api/store/${path}`, method, opts.body, accessToken ?? undefined);
  if (res.status === 401 && !isAuthRoute && (accessToken || maybeSignedIn()) && (await refresh())) res = await send(`/api/store/${path}`, method, opts.body, accessToken ?? undefined);
  if (res.status === 401 && !isAuthRoute) { forgetShopperToken(); window.dispatchEvent(new Event('dokan-logout')); }
  if (!res.ok) {
    let msg = res.status >= 500 ? 'Something went wrong on our side. Please try again in a moment.' : `Request failed (${res.status})`;
    try { const j = await res.json(); msg = Array.isArray(j.message) ? j.message.join('. ') : j.message || msg; } catch {}
    throw new ApiError(msg, res.status);
  }
  const text = await res.text();
  return (text ? JSON.parse(text) : null) as T;
}

// ---------- affiliate links: ?ref=CODE is remembered until checkout ----------
export const captureRef = () => { try { const c = new URLSearchParams(location.search).get('ref'); if (c && /^[A-Za-z0-9]{4,20}$/.test(c)) localStorage.setItem(REF, c.toUpperCase()); } catch {} };
export const savedRef = (): string | undefined => { try { return localStorage.getItem(REF) || undefined; } catch { return undefined; } };
export const clearRef = () => { try { localStorage.removeItem(REF); } catch {} };

// ---------- the logged-in shopper ----------
export type Shopper = { id: string; email: string; name: string; phone: string | null; marketingOptIn: boolean; addresses: any[]; emailVerified?: boolean };
type CustomerCtx = {
  user: Shopper | null; loading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (v: { name: string; email: string; password: string; phone?: string; marketingOptIn?: boolean }) => Promise<void>;
  logout: () => void; reload: () => Promise<void>;
};
const CustomerContext = createContext<CustomerCtx>(null as any);
export const useCustomer = () => useContext(CustomerContext);

// ---------- the basket ----------
export type Quote = { sellers: any[]; itemCount: number; itemsMinor: number; shippingMinor: number; totalMinor: number; hasProblems: boolean; freeShippingFromMinor: number };
const EMPTY: Quote = { sellers: [], itemCount: 0, itemsMinor: 0, shippingMinor: 0, totalMinor: 0, hasProblems: false, freeShippingFromMinor: 8000 };
type CartCtx = { quote: Quote; count: number; loading: boolean; set: (skuId: string, qty: number) => Promise<void>; add: (skuId: string, qty?: number) => Promise<void>; reload: () => Promise<void> };
const CartContext = createContext<CartCtx>(null as any);
export const useCart = () => useContext(CartContext);

export function ShopProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<Shopper | null>(null);
  const [loading, setLoading] = useState(true);
  const [quote, setQuote] = useState<Quote>(EMPTY);
  const [cartLoading, setCartLoading] = useState(true);
  const userRef = useRef<Shopper | null>(null);
  userRef.current = user;

  const loadCart = useCallback(async () => {
    try {
      if (userRef.current) setQuote(await storeApi<Quote>('cart'));
      else {
        const lines = read<Line[]>(GUEST_CART, []);
        setQuote(lines.length ? await storeApi<Quote>('cart/quote', { body: { items: lines } }) : EMPTY);
      }
    } catch { /* keep what is shown */ } finally { setCartLoading(false); }
  }, []);

  const loadMe = useCallback(async () => {
    if (!accessToken && !maybeSignedIn()) { setUser(null); return null; }
    try { const me = await storeApi<Shopper>('me'); setUser(me); return me; } catch { setUser(null); return null; }
  }, []);

  useEffect(() => {
    captureRef();
    loadMe().then(() => setLoading(false));
    const out = () => { setUser(null); };
    window.addEventListener('dokan-logout', out);
    return () => window.removeEventListener('dokan-logout', out);
  }, [loadMe]);
  useEffect(() => { if (!loading) loadCart(); }, [loading, user?.id, loadCart]);

  const afterAuth = async (t: Tokens) => {
    accessToken = t.accessToken;
    noteSignedIn(true);
    userRef.current = { id: 'pending' } as any;
    const guest = read<Line[]>(GUEST_CART, []);
    if (guest.length) { try { await storeApi('cart/merge', { body: { items: guest } }); } catch {} write(GUEST_CART, null); }
    await loadMe();
  };
  const login = async (email: string, password: string) => { await afterAuth(await storeApi<Tokens>('auth/login', { body: { email, password } })); };
  const register = async (v: any) => { await afterAuth(await storeApi<Tokens>('auth/register', { body: v })); };
  /** Tells the server to end every session of this shopper, then clears what this page holds. */
  const logout = () => {
    storeApi('auth/logout', { method: 'POST', body: {} }).catch(() => {});
    forgetShopperToken();
    setUser(null);
    setQuote(EMPTY);
  };

  const set = async (skuId: string, qty: number) => {
    if (userRef.current) { setQuote(await storeApi<Quote>('cart/items', { method: 'PUT', body: { skuId, qty } })); return; }
    const lines = read<Line[]>(GUEST_CART, []).filter((l) => l.skuId !== skuId);
    if (qty > 0) lines.push({ skuId, qty });
    write(GUEST_CART, lines);
    await loadCart();
  };
  const add = async (skuId: string, qty = 1) => {
    const have = quote.sellers.flatMap((s) => s.items).find((i: any) => i.skuId === skuId)?.qty ?? 0;
    await set(skuId, have + qty);
  };

  return (
    <CustomerContext.Provider value={{ user, loading, login, register, logout, reload: async () => { await loadMe(); } }}>
      <CartContext.Provider value={{ quote, count: quote.itemCount, loading: cartLoading, set, add, reload: loadCart }}>{children}</CartContext.Provider>
    </CustomerContext.Provider>
  );
}
