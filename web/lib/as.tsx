'use client';
/**
 * "Do this as that seller." An administrator editing a seller's product sends every request for that
 * seller, so the same screens serve both sides. Components call `useApi()` instead of `api` and get a
 * caller that adds the seller when there is one, and behaves exactly like `api` when there is not.
 */
import { ReactNode, createContext, useContext, useMemo } from 'react';
import { ApiOpts, api } from './api';

const AsSeller = createContext<string | undefined>(undefined);

export function AsSellerProvider({ sellerId, children }: { sellerId?: string; children: ReactNode }) {
  return <AsSeller.Provider value={sellerId}>{children}</AsSeller.Provider>;
}

export type Caller = <T = any>(path: string, opts?: ApiOpts) => Promise<T>;

export function useApi(): Caller {
  const as = useContext(AsSeller);
  return useMemo<Caller>(() => (path, opts = {}) => api(path, as ? { ...opts, as } : opts), [as]);
}

/** The seller the screen is acting for, if any. */
export function useAsSeller() {
  return useContext(AsSeller);
}
