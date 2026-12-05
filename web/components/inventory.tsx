'use client';
import { ReactNode, useEffect, useState } from 'react';
import { api } from '@/lib/api';

export type Paged<T> = { rows: T[]; total: number; page: number; pageSize: number };

export const qs = (o: Record<string, unknown>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '' && v !== false) p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : '';
};

/** Debounced value, so typing in a search box does not send a request per key. */
export function useDebounced<T>(v: T, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex items-center justify-between border-t border-slate-200 px-4 py-3 text-sm text-slate-500">
      <span>Showing {from} to {to} of {total.toLocaleString()}</span>
      <div className="flex gap-2">
        <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button className="btn-secondary btn-sm" disabled={to >= total} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </div>
  );
}

/** A column header that can be clicked to sort. `sort` is the field name the server understands. */
export type SortHead = { label: ReactNode; sort: string; align?: 'right' };

/** The sort a list is showing, as "field:asc" or "field:desc". Empty means the list's normal order. */
export function useSort(initial = '') {
  const [sort, setSort] = useState(initial);
  /** Each click on the same column goes from high-to-low, to low-to-high, and back to normal. */
  const toggle = (field: string) => setSort((cur) => (cur === `${field}:desc` ? `${field}:asc` : cur === `${field}:asc` ? '' : `${field}:desc`));
  return { sort, toggle, setSort };
}

/**
 * Plain headings are just text. A heading made with { label, sort } can be clicked to sort that column:
 * first highest to lowest, then lowest to highest, then back to the normal order.
 */
export function Table({ head, children, empty, sort, onSort }: { head: (ReactNode | SortHead)[]; children: ReactNode; empty?: string; sort?: string; onSort?: (field: string) => void }) {
  const isSortable = (h: unknown): h is SortHead => typeof h === 'object' && h !== null && 'sort' in (h as object) && 'label' in (h as object);
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-slate-200 bg-white text-slate-900">
          <tr>{head.map((h, i) => {
            if (!isSortable(h) || !onSort) return <th key={i} className="px-4 py-3 text-sm font-semibold">{isSortable(h) ? h.label : h}</th>;
            const dir = sort === `${h.sort}:desc` ? 'desc' : sort === `${h.sort}:asc` ? 'asc' : null;
            return (
              <th key={i} className="px-4 py-3 text-sm font-semibold" aria-sort={dir === 'desc' ? 'descending' : dir === 'asc' ? 'ascending' : 'none'}>
                <button type="button" onClick={() => onSort(h.sort)} title="Click to sort: highest to lowest, lowest to highest, then normal"
                  className={`inline-flex items-center gap-1 font-semibold hover:text-brand ${dir ? 'text-brand' : ''}`}>
                  {h.label}<span aria-hidden className={`text-[10px] ${dir ? '' : 'text-slate-300'}`}>{dir === 'desc' ? '▼' : dir === 'asc' ? '▲' : '↕'}</span>
                </button>
              </th>
            );
          })}</tr>
        </thead>
        <tbody className="divide-y divide-slate-200">{children}</tbody>
      </table>
      {empty && <div className="px-4 py-10 text-center text-sm text-slate-400">{empty}</div>}
    </div>
  );
}

export const stockTone = (available: number, level: number) => (available <= Math.floor(level / 2) ? 'red' : available <= level ? 'amber' : 'green');
export const stockLabel = (available: number, level: number) => (available <= Math.floor(level / 2) ? 'Very low' : available <= level ? 'Low' : 'OK');

/** « ‹ 1-25 of 120 › » bar that sits above a list. */
export function PagerBar({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(total / pageSize));
  const from = total ? (page - 1) * pageSize + 1 : 0;
  const to = Math.min(total, page * pageSize);
  const b = 'border border-slate-300 bg-white px-3 py-1.5 text-sm text-brand hover:bg-slate-50 disabled:cursor-not-allowed disabled:text-slate-300 disabled:hover:bg-white';
  return (
    <div className="mb-3 inline-flex">
      <button className={`${b} rounded-l`} disabled={page <= 1} onClick={() => onPage(1)} aria-label="First page">«</button>
      <button className={`${b} -ml-px`} disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label="Previous page">‹</button>
      <span className="-ml-px border border-slate-300 bg-white px-4 py-1.5 text-sm text-slate-700">{from}–{to} of {total.toLocaleString()}</span>
      <button className={`${b} -ml-px`} disabled={page >= last} onClick={() => onPage(page + 1)} aria-label="Next page">›</button>
      <button className={`${b} -ml-px rounded-r`} disabled={page >= last} onClick={() => onPage(last)} aria-label="Last page">»</button>
    </div>
  );
}

/** A list with the Search panel on the right, like the old back office. */
export function ListLayout({ panel, onReset, children }: { panel: ReactNode; onReset?: () => void; children: ReactNode }) {
  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_280px]">
      <div className="min-w-0 rounded border border-slate-200 bg-white p-5 shadow-sm">{children}</div>
      <aside className="self-start rounded border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-28">
        <h2 className="mb-4 text-lg font-semibold text-slate-900">Search</h2>
        <div className="space-y-4">{panel}</div>
        {onReset && <button className="btn-secondary mt-5" onClick={onReset}>Reset</button>}
      </aside>
    </div>
  );
}

export function PanelField({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm text-slate-600">{label}</span>{children}</label>;
}

/** Fills a search box from ?search= in the address (used by the quick search in the top bar). */
export function useQuerySearch(set: (v: string) => void) {
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get('search');
    if (v) set(v);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
