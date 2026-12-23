'use client';
import { storeApi } from './store';
import { setActing } from './acting';
import { createContext, useContext, useEffect, useState, ReactNode, useCallback } from 'react';
import { api, logout as endSession, mightBeSignedIn, setTokens } from './api';
import { withBase } from './base';

/** The person signing up, collected by the public seller form so they do not type it again later. */
export type SellerContact = { contactFirstName?: string; contactLastName?: string; contactPhone?: string; /** Company, bank, store and e-invoicing details from the longer sign-up form. */ profile?: Record<string, unknown> };

export type User = {
  id: string; role: 'ADMIN' | 'SELLER' | 'WAREHOUSE_STAFF'; sellerId: string | null;
  email?: string; name?: string | null; staffRole?: string | null;
  /** Administrators only. Used to hide screens; the backend enforces the same rules. */
  superAdmin?: boolean; permissions?: string[];
  /** False until the person opens the link emailed to them. */
  emailVerified?: boolean;
  /** True when two-step login is compulsory for this person and not on yet. */
  twoFactorRequired?: boolean;
  /** Seller logins: what the store owner allowed. Missing means no limit is known (older server). */
  sellerPermissions?: string[];
};
type Ctx = {
  user: User | null; loading: boolean;
  /** True when the logged-in administrator may do this (super admins may do everything). */
  can: (permission: string) => boolean;
  /** Throws an ApiError with twoFactorRequired when the account needs a code from an authenticator app. */
  login: (email: string, password: string, code?: string, recoveryCode?: string) => Promise<User>;
  /** A signed-in shopper with a confirmed email applies to sell. The reply is a seller session. */
  becomeSeller: (brandName: string, contact?: SellerContact) => Promise<User>;
  logout: () => void;
  /** Asks the server again who this is, after something about the account changed (for example two-step login was turned on). */
  refresh: () => Promise<User | null>;
};
const AuthCtx = createContext<Ctx>(null as any);
export const useAuth = () => useContext(AuthCtx);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  const loadMe = useCallback(async () => {
    // A reload has no access token in memory, but the sign-in cookie may still be good, so ask.
    if (!mightBeSignedIn()) { setUser(null); return null; }
    try { const me = await api<User>('/api/auth/me'); setUser(me); return me; }
    catch { setUser(null); return null; }
  }, []);

  useEffect(() => { loadMe().finally(() => setLoading(false)); }, [loadMe]);

  const finish = async (tokens: any) => { setTokens(tokens); return (await loadMe())!; };
  const value: Ctx = {
    user, loading, refresh: loadMe,
    can: (permission) => !!user && (user.superAdmin === true || (user.permissions ?? []).includes(permission)),
    login: async (email, password, code, recoveryCode) =>
      finish(await api('/api/auth/login', { body: { email, password, ...(code ? { code } : {}), ...(recoveryCode ? { recoveryCode } : {}) } })),
    becomeSeller: async (brandName, contact) =>
      finish(await storeApi('become-seller', { body: { brandName, ...(contact ?? {}) } })),
    logout: () => {
      // Ends every session of this person on the server, not only this browser.
      setActing(null);
      endSession().finally(() => { setUser(null); window.location.href = withBase('/login'); });
    },
  };
  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}
