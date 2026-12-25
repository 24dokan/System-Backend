'use client';
import { MainPage } from '@/components/MainPage';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Spinner } from '@/components/ui';
import { Grid, Pager, ProductCard } from '@/components/store';
import { money, toMinor } from '@/lib/format';
import { storeApi } from '@/lib/store';

const SORTS: [string, string][] = [['newest', 'Newest'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low'], ['name', 'Name A-Z']];
const SIZES = [24, 48, 96];
/** The page size a shopper chose last time, kept in this browser. */
function remembered() { try { const n = Number(localStorage.getItem('shopPageSize')); return SIZES.includes(n) ? n : 48; } catch { return 48; } }
type Chosen = { kind: 'FEATURE' | 'OPTION'; featureId?: string; name?: string; value: string };

function Shop() {
  const router = useRouter();
  const sp = useSearchParams();
  const get = (k: string) => sp.get(k) ?? '';
  const chosen: Chosen[] = (() => { try { return JSON.parse(get('filters') || '[]'); } catch { return []; } })();
  const [res, setRes] = useState<any>(null);
  const [error, setError] = useState('');
  const [filters, setFilters] = useState<any[]>([]);
  const [tree, setTree] = useState<any[]>([]);
  const [min, setMin] = useState(get('min'));
  const [max, setMax] = useState(get('max'));
  useEffect(() => { storeApi<any[]>('categories').then(setTree).catch(() => {}); }, []);
  useEffect(() => { storeApi<any[]>(`filters${get('categoryId') ? `?categoryId=${get('categoryId')}` : ''}`).then(setFilters).catch(() => setFilters([])); }, [sp.get('categoryId')]);
  useEffect(() => { setMin(get('min')); setMax(get('max')); }, [sp.get('min'), sp.get('max')]);

  const size = SIZES.includes(Number(get('size'))) ? Number(get('size')) : remembered();
  const query = sp.toString() + `|${size}`;
  useEffect(() => {
    const q = new URLSearchParams();
    for (const k of ['search', 'categoryId', 'sellerSlug', 'sort', 'filters', 'page']) if (get(k)) q.set(k, get(k));
    if (get('onSale')) q.set('onSale', '1');
    if (get('inStock')) q.set('inStock', '1');
    const lo = toMinor(get('min')), hi = toMinor(get('max'));
    if (lo !== null) q.set('minPriceMinor', String(lo));
    if (hi !== null) q.set('maxPriceMinor', String(hi));
    q.set('pageSize', String(size));
    setRes(null); setError('');
    storeApi(`products?${q}`).then(setRes).catch((e) => setError(e.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const go = (patch: Record<string, string | null>) => {
    const q = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) v ? q.set(k, v) : q.delete(k);
    if (!('page' in patch)) q.delete('page');
    router.push(`/shop${q.toString() ? `?${q}` : ''}`);
  };
  const same = (a: Chosen, b: Chosen) => a.kind === b.kind && a.featureId === b.featureId && a.name === b.name;
  const pick = (c: Chosen) => {
    const has = chosen.some((x) => same(x, c) && x.value === c.value);
    const rest = chosen.filter((x) => !same(x, c));
    const next = has ? rest : [...rest, c]; // one choice per filter
    go({ filters: next.length ? JSON.stringify(next) : null });
  };

  const crumbs: any[] = res?.category ?? [];
  const title = get('search') ? `Results for "${get('search')}"` : crumbs.length ? crumbs[crumbs.length - 1].name : get('onSale') ? 'On sale now' : get('sellerSlug') ? 'Store products' : 'All products';
  const anyActive = !!(get('search') || get('categoryId') || get('min') || get('max') || get('inStock') || get('onSale') || chosen.length);

  return (
    <div className="grid gap-6 lg:grid-cols-[16rem_1fr]">
      <aside className="space-y-5 text-sm">
        <div>
          <div className="mb-2 font-semibold text-slate-900">Categories</div>
          <ul className="space-y-1">
            <li><button className={!get('categoryId') ? 'font-semibold text-brand' : 'text-slate-600 hover:text-brand'} onClick={() => go({ categoryId: null })}>All</button></li>
            {tree.map((c) => (
              <li key={c.id}>
                <button className={get('categoryId') === c.id ? 'font-semibold text-brand' : 'text-slate-600 hover:text-brand'} onClick={() => go({ categoryId: c.id })}>{c.name} <span className="text-slate-400">({c.productCount})</span></button>
                {(get('categoryId') === c.id || crumbs.some((x) => x.id === c.id)) && c.children.length > 0 && (
                  <ul className="ml-3 mt-1 space-y-1 border-l border-slate-200 pl-3">
                    {c.children.map((k: any) => <li key={k.id}><button className={get('categoryId') === k.id ? 'font-semibold text-brand' : 'text-slate-600 hover:text-brand'} onClick={() => go({ categoryId: k.id })}>{k.name} <span className="text-slate-400">({k.productCount})</span></button></li>)}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </div>
        <div>
          <div className="mb-2 font-semibold text-slate-900">Price (RM)</div>
          <form className="flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); go({ min: min || null, max: max || null }); }}>
            <input className="input" inputMode="decimal" placeholder="Min" value={min} onChange={(e) => setMin(e.target.value)} aria-label="Lowest price" />
            <span>-</span>
            <input className="input" inputMode="decimal" placeholder="Max" value={max} onChange={(e) => setMax(e.target.value)} aria-label="Highest price" />
            <button className="btn-secondary btn-sm" type="submit">Go</button>
          </form>
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!get('inStock')} onChange={(e) => go({ inStock: e.target.checked ? '1' : null })} /> In stock only</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={!!get('onSale')} onChange={(e) => go({ onSale: e.target.checked ? '1' : null })} /> On sale</label>
        {filters.map((f) => {
          if (f.kind === 'STOCK') return null; // covered by the checkbox above
          if (f.kind === 'PRICE') return (
            <div key={f.id}>
              <div className="mb-2 font-semibold text-slate-900">{f.name}</div>
              <ul className="space-y-1">{f.bands.map((b: any) => (
                <li key={b.fromMinor}><button className="text-slate-600 hover:text-brand" onClick={() => go({ min: String(b.fromMinor / 100), max: String((b.toMinor - 1) / 100) })}>{money(b.fromMinor)} - {money(b.toMinor)} <span className="text-slate-400">({b.products})</span></button></li>
              ))}</ul>
            </div>
          );
          return (
            <div key={f.id}>
              <div className="mb-2 font-semibold text-slate-900">{f.name}</div>
              <ul className="space-y-1">{f.choices.filter((c: any) => c.products > 0).map((c: any) => {
                const item: Chosen = f.kind === 'FEATURE' ? { kind: 'FEATURE', featureId: f.featureId, value: c.value } : { kind: 'OPTION', name: f.optionName, value: c.value };
                return <li key={c.value}><label className="flex items-center gap-2"><input type="checkbox" checked={chosen.some((x) => same(x, item) && x.value === c.value)} onChange={() => pick(item)} /> {c.value} <span className="text-slate-400">({c.products})</span></label></li>;
              })}</ul>
            </div>
          );
        })}
        {anyActive && <button className="btn-secondary btn-sm" onClick={() => router.push('/shop')}>Clear everything</button>}
      </aside>

      <section>
        <div className="mb-1 text-xs text-slate-500">
          <Link href="/">Home</Link>{crumbs.map((c) => <span key={c.id}> / <Link href={`/shop?categoryId=${c.id}`}>{c.name}</Link></span>)}
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-xl font-semibold text-slate-900">{title}{res && <span className="ml-2 text-sm font-normal text-slate-500">{res.total} item{res.total === 1 ? '' : 's'}</span>}</h1>
          <div className="flex items-center gap-2">
          <select className="input w-auto" value={size} onChange={(e) => { try { localStorage.setItem('shopPageSize', e.target.value); } catch { /* private mode */ } go({ size: e.target.value === '48' ? null : e.target.value }); }} aria-label="Products per page">
            {SIZES.map((n) => <option key={n} value={n}>{n} per page</option>)}
          </select>
          <select className="input w-auto" value={get('sort') || 'newest'} onChange={(e) => go({ sort: e.target.value === 'newest' ? null : e.target.value })} aria-label="Sort by">
            {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select>
          </div>
        </div>
        {error ? <p className="text-red-600">{error}</p> : !res ? <Spinner /> : res.rows.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">Nothing matches. {anyActive && <button className="underline" onClick={() => router.push('/shop')}>Clear the filters</button>}</div>
        ) : (
          <>
            <Grid>{res.rows.map((p: any) => <ProductCard key={p.id} p={p} />)}</Grid>
            <Pager page={res.page} pageSize={res.pageSize} total={res.total} onPage={(n) => go({ page: String(n) })} />
          </>
        )}
      </section>
    </div>
  );
}

function ShopPageContent() {
  return <Suspense fallback={<Spinner />}><Shop /></Suspense>;
}

/** The built-in content is one movable part; the admin can add text, banners or products around it under Website > Pages. */
export default function ShopPage() {
  return <MainPage slug="shop" parts={{ 'shop-main': <ShopPageContent /> }} />;
}
