'use client';
/**
 * Picking a currency only changes what prices are shown in. Nothing is stored in another currency:
 * every amount in the system stays in ringgit, and the rate is applied as the page is drawn.
 */
import { useEffect, useState } from 'react';
import { Rate, baseMoney, chooseCurrency, convert, currentCurrency, inCurrency, saveRates } from '@/lib/format';

/** The currencies that are switched on and have a rate. Also refreshes the rates this browser keeps. */
export function useActiveCurrencies() {
  const [list, setList] = useState<Rate[]>([]);
  useEffect(() => {
    fetch('/api/currencies/active')
      .then((r) => (r.ok ? r.json() : []))
      .then((rows: Rate[]) => { if (Array.isArray(rows) && rows.length) { saveRates(rows); setList(rows); } })
      .catch(() => {});
  }, []);
  return list;
}

/** The button in the top bar. One currency is always the base, so there is always something to go back to. */
export function CurrencySwitch({ dark }: { dark?: boolean }) {
  const list = useActiveCurrencies();
  const [code, setCode] = useState('MYR');
  useEffect(() => setCode(currentCurrency()), []);
  if (list.length < 2) return null;
  return (
    <label className="flex items-center gap-1" title="Show every price in this currency">
      <span className="sr-only">Currency</span>
      <select
        value={code}
        onChange={(e) => chooseCurrency(e.target.value)}
        className={`rounded border px-2 py-1 text-sm ${dark ? 'border-white/60 bg-transparent text-white [&>option]:text-slate-900' : 'border-slate-300 bg-white text-slate-700'}`}
      >
        {list.map((c) => <option key={c.code} value={c.code}>{c.symbol ? `${c.symbol} ` : ''}{c.code}</option>)}
      </select>
    </label>
  );
}

/**
 * What a typed amount comes to in ringgit. Prices are typed in whatever currency suits the vendor and
 * saved in ringgit, so this shows exactly what will be stored before anything is submitted.
 */
export function InBase({ minor, from }: { minor: number | null; from: string }) {
  if (minor === null || from === 'MYR') return null;
  const base = convert(minor, from, 'MYR');
  if (base === null) return <span className="mt-1 block text-xs text-amber-700">No rate for {from} yet.</span>;
  return <span className="mt-1 block text-xs text-slate-500">{inCurrency(minor, from)} ≈ {baseMoney(base)}, which is what is saved.</span>;
}

/** At the till the amount charged is the ringgit one, whatever the shopper is browsing in. */
export function PayInRinggit({ minor }: { minor: number }) {
  const [code, setCode] = useState('MYR');
  useEffect(() => setCode(currentCurrency()), []);
  if (code === 'MYR') return null;
  return (
    <p className="rounded border border-slate-200 bg-slate-50 p-2 text-xs text-slate-600">
      Prices are shown in {code} as a guide. You will be charged {baseMoney(minor)}.
    </p>
  );
}
