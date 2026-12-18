'use client';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import Thumb from '@/components/Thumb';
import { qs, useDebounced } from '@/components/inventory';

/**
 * Search box that shows matches as a list right under it (no floating menu, so nothing can hide it).
 * It lists matches as soon as you click in, and shows why when there are none.
 */
function Search<T>({ placeholder, load, render, onPick, deps }: { placeholder: string; load: (q: string) => Promise<T[]>; render: (x: T) => React.ReactNode; onPick: (x: T) => void; deps?: any[] }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const dq = useDebounced(q, 250);
  const [rows, setRows] = useState<T[] | null>(null);
  const [err, setErr] = useState('');
  useEffect(() => {
    if (!open) return;
    let live = true;
    setRows(null); setErr('');
    load(dq).then((r) => live && setRows(r)).catch((e) => live && setErr(e?.message || 'Search failed'));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dq, open, ...(deps ?? [])]);
  return (
    <div>
      <input className="input" placeholder={placeholder} value={q} onFocus={() => setOpen(true)} onChange={(e) => { setQ(e.target.value); setOpen(true); }} />
      {open && (
        <div className="mt-1 max-h-72 overflow-auto rounded-md border border-slate-200 bg-white">
          {err ? <div className="p-3 text-sm text-red-600">Search failed: {err}</div>
            : rows === null ? <div className="p-3 text-sm text-slate-400">Searching…</div>
            : !rows.length ? <div className="p-3 text-sm text-slate-500">Nothing found. Only approved products with active variations can be chosen.</div>
            : rows.map((r, i) => <button key={i} type="button" className="block w-full border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 hover:bg-slate-50" onClick={() => { onPick(r); setOpen(false); setQ(''); }}>{render(r)}</button>)}
        </div>
      )}
    </div>
  );
}

/** Finds a variation by code or product name. Shows the photo, the variation and what is available. */
export function SkuPicker({ sellerId, warehouseId, value, onPick, label }: { sellerId?: string; warehouseId?: string; value: any | null; onPick: (s: any | null) => void; label?: string }) {
  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
        <span className="flex items-center gap-3"><Thumb mediaId={value.coverMediaId} size={36} /><span><span className="font-mono">{value.code}</span> · {value.product}{value.variation ? `, ${value.variation}` : ''}</span></span>
        <button type="button" className="text-brand hover:underline" onClick={() => onPick(null)}>Change</button>
      </div>
    );
  }
  return (
    <Search<any> placeholder={label ?? 'Search by SKU or product name'} deps={[sellerId, warehouseId]} onPick={onPick}
      load={(q) => api(`/api/skus/search${qs({ q, sellerId, warehouseId })}`)}
      render={(s) => (
        <span className="flex items-center gap-3"><Thumb mediaId={s.coverMediaId} size={36} />
          <span className="flex-1"><span className="font-mono">{s.code}</span> · {s.product}{s.variation ? `, ${s.variation}` : ''}</span>
          <span className="text-xs text-slate-400">{s.available} available</span></span>
      )} />
  );
}

/** Finds one of the seller's approved products by name, with its photo. */
export function ProductPicker({ value, onPick }: { value: any | null; onPick: (p: any | null) => void }) {
  if (value) {
    return (
      <div className="flex items-center justify-between gap-3 rounded-md border border-slate-300 bg-slate-50 px-3 py-2 text-sm">
        <span className="flex items-center gap-3"><Thumb mediaId={value.media?.[0]?.mediaId} size={40} /><span>{value.name}</span></span>
        <button type="button" className="text-brand hover:underline" onClick={() => onPick(null)}>Change</button>
      </div>
    );
  }
  return (
    <Search<any> placeholder="Search your approved products" onPick={onPick}
      load={async (q) => (await api(`/api/products${qs({ status: 'APPROVED', search: q, pageSize: 20 })}`)).items}
      render={(p) => <span className="flex items-center gap-3"><Thumb mediaId={p.media?.[0]?.mediaId} size={40} /><span>{p.name}<span className="block text-xs text-slate-400">{p.category?.name}</span></span></span>} />
  );
}

/**
 * Tick many variations at once. Lists the seller's variations (filter by code or name), skips the ones already
 * in the shipment, and hands the ticked ones back together.
 */
export function SkuMultiPicker({ sellerId, taken, onAdd }: { sellerId: string; taken: string[]; onAdd: (skus: any[]) => void }) {
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const [rows, setRows] = useState<any[] | null>(null);
  const [err, setErr] = useState('');
  const [ticked, setTicked] = useState<Record<string, any>>({});
  useEffect(() => {
    let live = true;
    setRows(null); setErr('');
    api(`/api/skus/search${qs({ q: dq, sellerId, limit: 200 })}`).then((r: any[]) => live && setRows(r)).catch((e) => live && setErr(e?.message || 'Search failed'));
    return () => { live = false; };
  }, [dq, sellerId]);
  const shown = (rows ?? []).filter((r) => !taken.includes(r.id));
  const picked = Object.values(ticked);
  const toggle = (r: any) => setTicked((t) => { const n = { ...t }; if (n[r.id]) delete n[r.id]; else n[r.id] = r; return n; });
  const allShown = shown.length > 0 && shown.every((r) => ticked[r.id]);
  const toggleAll = () => setTicked((t) => { const n = { ...t }; shown.forEach((r) => { if (allShown) delete n[r.id]; else n[r.id] = r; }); return n; });
  return (
    <div className="rounded-md border border-slate-200 p-3">
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <input className="input max-w-xs" placeholder="Search by SKU or product name" value={q} onChange={(e) => setQ(e.target.value)} />
        <button type="button" className="btn-secondary btn-sm" disabled={!shown.length} onClick={toggleAll}>{allShown ? 'Untick all shown' : `Tick all shown (${shown.length})`}</button>
        <button type="button" className="btn-primary btn-sm" disabled={!picked.length} onClick={() => { onAdd(picked); setTicked({}); }}>Add {picked.length || ''} selected</button>
      </div>
      <div className="max-h-72 overflow-auto rounded-md border border-slate-100">
        {err ? <div className="p-3 text-sm text-red-600">Search failed: {err}</div>
          : rows === null ? <div className="p-3 text-sm text-slate-400">Loading…</div>
          : !shown.length ? <div className="p-3 text-sm text-slate-500">{rows.length ? 'Everything found is already in this shipment.' : 'Nothing found. Only approved products with active variations can be chosen.'}</div>
          : shown.map((r) => (
            <label key={r.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-2 text-sm last:border-0 hover:bg-slate-50">
              <input type="checkbox" checked={!!ticked[r.id]} onChange={() => toggle(r)} />
              <Thumb mediaId={r.coverMediaId} size={32} />
              <span className="flex-1"><span className="font-mono">{r.code}</span> · {r.product}{r.variation ? `, ${r.variation}` : ''}</span>
              <span className="text-xs text-slate-400">{r.available} available</span>
            </label>
          ))}
      </div>
    </div>
  );
}
