'use client';
import Link from 'next/link';
import { useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { currentCurrency, flattenCategories } from '@/lib/format';
import { useActiveCurrencies } from '@/components/currency';
import { Card, Field, PageHeader, useAction, useLoad } from '@/components/ui';
import { ShopifyStockCard } from '@/components/ShopifyStockCard';

type Item = { handle: string; title: string; productType: string; variants: number; pictures: number; from: number | null; to: number | null; alreadyHere: boolean; picture: string | null };
type Preview = { count: number; limit: number; types: string[]; products: Item[] };

export default function ShopifyImport() {
  const { busy, run } = useAction();
  const fileInput = useRef<HTMLInputElement>(null);
  const currencies = useActiveCurrencies();
  const { data: tree } = useLoad(() => api('/api/categories'));
  const cats = useMemo(() => flattenCategories(tree ?? []), [tree]);
  const [url, setUrl] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [categoryId, setCategoryId] = useState('');
  const [picked, setPicked] = useState<string | null>(null);
  const [report, setReport] = useState<any>(null);

  const wanted = picked ?? currentCurrency();
  const currency = currencies.some((c) => c.code === wanted) ? wanted : 'MYR';
  const options: { code: string; name?: string }[] = currencies.length ? currencies : [{ code: 'MYR', name: 'Malaysian ringgit' }];

  const form = (extra: Record<string, string> = {}) => {
    const f = new FormData();
    if (file) f.append('file', file); else f.append('url', url.trim());
    for (const [k, v] of Object.entries(extra)) f.append(k, v);
    return f;
  };

  const look = async () => {
    setReport(null); setPreview(null);
    const r = await run(() => api<Preview>('/api/shopify/preview', { form: form() }));
    if (r) { setPreview(r); setChosen(new Set(r.products.slice(0, r.limit).map((p) => p.handle))); }
  };
  const start = async () => {
    if (!preview || !categoryId || !chosen.size) return;
    const r = await run(() => api<any>('/api/shopify/import', { form: form({ categoryId, currency, handles: JSON.stringify([...chosen]) }) }));
    if (r) { setReport(r); setPreview(null); }
  };
  const toggle = (h: string) => setChosen((s) => { const n = new Set(s); if (n.has(h)) n.delete(h); else n.add(h); return n; });
  const money = (n: number | null) => (n === null ? '' : n.toLocaleString('en-US', { maximumFractionDigits: 2 }));

  return (
    <div>
      <PageHeader title="Shopify" subtitle="Bring the products of your Shopify store into 24Dokan, and keep your own stock in step with it." />
      <ShopifyStockCard />
      <Card title="Import products: 1. Your Shopify store">
        <div className="space-y-4 p-4">
          <Field label="Address of your shop" hint="For example my-shop.myshopify.com or www.my-shop.com. This works for shops that are open to the public.">
            <input className="input" placeholder="my-shop.myshopify.com" value={url} disabled={!!file} onChange={(e) => setUrl(e.target.value)} />
          </Field>
          <div className="text-sm text-slate-600">
            Shop has a password, or the address does not work? In Shopify admin go to <b>Products</b>, then <b>Export</b>, choose <b>All products</b> and <b>CSV for Excel, Numbers, or other spreadsheet programs</b>, and attach that file here:
            <div className="mt-2 flex items-center gap-2">
              <input ref={fileInput} type="file" accept=".csv,text/csv" className="hidden" onChange={(e) => { setFile(e.target.files?.[0] ?? null); setPreview(null); }} />
              <button className="btn-secondary btn-sm" onClick={() => fileInput.current?.click()}>{file ? 'Choose another file' : 'Attach the CSV from Shopify'}</button>
              {file && <><span className="text-slate-800">{file.name}</span><button className="px-1 text-red-600" aria-label="Remove file" onClick={() => { setFile(null); if (fileInput.current) fileInput.current.value = ''; }}>✕</button></>}
            </div>
          </div>
          <button className="btn-primary" disabled={busy || (!file && !url.trim())} onClick={look}>{busy && !preview ? 'Looking…' : 'Look at the products'}</button>
        </div>
      </Card>

      {preview && (
        <Card title={`Import products: 2. Choose what to bring in (${preview.count} found)`}>
          <div className="space-y-4 p-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Put them in this category" hint="Products go in one category. Change a product's category later from My products.">
                <select className="input" value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
                  <option value="">Choose a category…</option>
                  {cats.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                </select>
              </Field>
              <Field label="The prices in your shop are in" hint="Shopify does not tell us which currency the prices are in.">
                <select className="input" value={currency} onChange={(e) => setPicked(e.target.value)}>
                  {options.map((c) => <option key={c.code} value={c.code}>{c.code}{c.name ? ` · ${c.name}` : ''}</option>)}
                </select>
              </Field>
            </div>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <button className="btn-secondary btn-sm" onClick={() => setChosen(new Set(preview.products.slice(0, preview.limit).map((p) => p.handle)))}>Select all</button>
              <button className="btn-secondary btn-sm" onClick={() => setChosen(new Set())}>Select none</button>
              <span className="text-slate-600">{chosen.size} selected{preview.count > preview.limit && ` · at most ${preview.limit} per import, run it again for the rest`}</span>
            </div>
            <ul className="max-h-[28rem] divide-y divide-slate-100 overflow-auto rounded border border-slate-200">
              {preview.products.map((p) => (
                <li key={p.handle} className="flex items-center gap-3 p-2 text-sm">
                  <input type="checkbox" checked={chosen.has(p.handle)} disabled={!chosen.has(p.handle) && chosen.size >= preview.limit} onChange={() => toggle(p.handle)} />
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {p.picture ? <img src={p.picture} alt="" className="h-10 w-10 rounded object-cover" loading="lazy" /> : <div className="h-10 w-10 rounded bg-slate-100" />}
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium text-slate-900">{p.title}</div>
                    <div className="text-xs text-slate-500">{p.variants} variation{p.variants === 1 ? '' : 's'} · {p.pictures} picture{p.pictures === 1 ? '' : 's'}{p.productType && ` · ${p.productType}`}</div>
                  </div>
                  <div className="text-right text-slate-700">{p.from !== null && (p.from === p.to ? money(p.from) : `${money(p.from)} to ${money(p.to)}`)}</div>
                  {p.alreadyHere && <span className="rounded bg-sky-50 px-2 py-0.5 text-xs text-sky-800">already here, will update</span>}
                </li>
              ))}
            </ul>
            <p className="text-xs text-slate-500">New products are sent for review like any import. Products that are already here (same shop handle) are updated in text and price, and their pictures stay as they are. Shopify does not share stock numbers, so set your stock after the import.</p>
            <button className="btn-primary" disabled={busy || !categoryId || !chosen.size} onClick={start}>{busy ? 'Importing, this can take a few minutes…' : `Import ${chosen.size} product${chosen.size === 1 ? '' : 's'}`}</button>
          </div>
        </Card>
      )}

      {report && (
        <Card title="Result">
          <div className="space-y-3 p-4 text-sm">
            <p className="font-medium text-slate-900">{report.createdCount} created, {report.updatedCount ?? 0} updated, {report.unchangedCount ?? 0} already up to date, {report.rejectedCount} rejected. {report.picturesFetched} pictures brought over.</p>
            {report.pictureNotes?.length > 0 && <p className="rounded bg-amber-50 p-3 text-amber-900">Some pictures could not be fetched for: {report.pictureNotes.map((n: any) => n.handle).join(', ')}. Add them from My products.</p>}
            {report.rejected?.map((r: any, i: number) => (
              <div key={i} className="rounded-md bg-red-50 p-3"><b>{r.key}</b><ul className="mt-1 list-disc pl-5 text-red-900">{r.errors.map((e: string, j: number) => <li key={j}>{e}</li>)}</ul></div>
            ))}
            <Link href="/seller/products" className="btn-secondary inline-block">Go to My products</Link>
          </div>
        </Card>
      )}
    </div>
  );
}
