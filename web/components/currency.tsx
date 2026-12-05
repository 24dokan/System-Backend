'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Card, Field, useAction } from '@/components/ui';

export type CurrencyOption = { code: string; name: string; symbol: string; decimals: number; isBase: boolean };

/** The currencies the admin has switched on. */
export function useActiveCurrencies() {
  const [list, setList] = useState<CurrencyOption[]>([]);
  useEffect(() => { api<CurrencyOption[]>('/api/currencies/active').then(setList).catch(() => {}); }, []);
  return list;
}

/** Each person picks the currency their new orders start in. A seller's choice covers their whole store. */
export function DefaultCurrencyCard({ who }: { who: 'seller' | 'admin' }) {
  const options = useActiveCurrencies();
  const [value, setValue] = useState('');
  const [saved, setSaved] = useState('');
  const { busy, run } = useAction();
  useEffect(() => { api<{ currency: string }>('/api/currencies/me/default').then((r) => { setValue(r.currency); setSaved(r.currency); }).catch(() => {}); }, []);
  const save = async () => { const r = await run(() => api<{ currency: string }>('/api/currencies/me/default', { method: 'PUT', body: { currency: value } }), 'Default currency saved'); if (r) setSaved(r.currency); };
  return (
    <Card title="Default currency">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-64"><Field label={who === 'seller' ? 'New orders for your store start in' : 'New orders you create start in'}>
          <select className="input" value={value} onChange={(e) => setValue(e.target.value)}>
            {options.map((c) => <option key={c.code} value={c.code}>{c.code} · {c.name}</option>)}
          </select></Field></div>
        <button className="btn-primary" disabled={busy || !value || value === saved} onClick={save}>Save</button>
      </div>
      <p className="mt-2 text-xs text-slate-500">You can still pick another currency on a single order. The list of currencies is managed by an administrator.</p>
    </Card>
  );
}
