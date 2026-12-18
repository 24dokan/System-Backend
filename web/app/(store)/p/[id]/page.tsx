'use client';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useMemo, useState } from 'react';
import { Spinner, useAction, useLoad } from '@/components/ui';
import { Grid, Pic, Price, ProductCard } from '@/components/store';
import { storeApi, useCart } from '@/lib/store';

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const cart = useCart();
  const { busy, run } = useAction();
  const p = useLoad<any>(() => storeApi(`products/${encodeURIComponent(id)}`), [id]);
  const [pick, setPick] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  const [photo, setPhoto] = useState(0);
  const [added, setAdded] = useState(false);

  const d = p.data;
  useEffect(() => {
    if (!d) return;
    document.title = d.seo?.title || `${d.name} - 24Dokan`;
    const first = d.skus.find((s: any) => s.available > 0) ?? d.skus[0];
    setPick(Object.fromEntries(d.options.map((o: any) => [o.id, o.values.find((v: any) => first.optionValueIds.includes(v.id))?.id ?? ''])));
    setQty(1); setPhoto(0); setAdded(false);
  }, [d?.id]);

  const sku = useMemo(() => {
    if (!d) return null;
    const ids = Object.values(pick).filter(Boolean);
    if (!d.options.length) return d.skus[0];
    return d.skus.find((s: any) => ids.length === d.options.length && ids.every((v) => s.optionValueIds.includes(v))) ?? null;
  }, [d, pick]);

  if (p.loading && !d) return <Spinner />;
  if (!d) return <div className="py-16 text-center text-slate-500"><p>{p.error || 'This product is not available.'}</p><Link href="/shop" className="btn-secondary mt-4">Keep shopping</Link></div>;

  const hasValue = (optionId: string, valueId: string) => d.skus.some((s: any) => s.optionValueIds.includes(valueId) && Object.entries(pick).every(([o, v]) => o === optionId || !v || s.optionValueIds.includes(v)));
  const cheapest = d.skus.reduce((a: any, b: any) => (b.priceMinor < a.priceMinor ? b : a), d.skus[0]);
  const canBuy = !!sku && sku.available > 0;
  const add = async (thenCheckout = false) => {
    if (!sku) return;
    await run(() => cart.add(sku.id, qty));
    setAdded(true);
    if (thenCheckout) router.push('/cart');
  };
  const STOCK_TONE: Record<string, string> = { in: 'text-green-700', low: 'text-amber-700', out: 'text-red-600' };

  return (
    <div>
      <div className="mb-3 text-xs text-slate-500">
        <Link href="/">Home</Link>{d.breadcrumb.map((c: any) => <span key={c.id}> / <Link href={`/shop?categoryId=${c.id}`}>{c.name}</Link></span>)}
      </div>
      <div className="grid gap-8 md:grid-cols-2">
        <div>
          {/* Arrows sit over the picture so a shopper can step through the photos without the thumbnails. */}
          <div className="group relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-white">
            <Pic id={d.media[photo]} alt={d.name} fit className="h-full w-full" />
            {d.media.length > 1 && (
              <>
                <button type="button" onClick={() => setPhoto((photo - 1 + d.media.length) % d.media.length)} aria-label="Previous photo"
                  className="absolute left-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white/90 text-lg text-slate-700 shadow-sm hover:bg-white">‹</button>
                <button type="button" onClick={() => setPhoto((photo + 1) % d.media.length)} aria-label="Next photo"
                  className="absolute right-2 top-1/2 grid h-10 w-10 -translate-y-1/2 place-items-center rounded-full border border-slate-200 bg-white/90 text-lg text-slate-700 shadow-sm hover:bg-white">›</button>
                <div className="absolute bottom-2 left-1/2 -translate-x-1/2 rounded-full bg-black/55 px-2 py-0.5 text-xs text-white">{photo + 1} / {d.media.length}</div>
              </>
            )}
          </div>
          {d.media.length > 1 && (
            <div className="mt-2 flex gap-2 overflow-x-auto">
              {d.media.map((m: string, i: number) => (
                <button key={m} onClick={() => setPhoto(i)} className={`h-16 w-16 shrink-0 overflow-hidden rounded border ${i === photo ? 'border-brand' : 'border-slate-200'}`} aria-label={`Photo ${i + 1}`}><Pic id={m} className="h-full w-full" /></button>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-4">
          <h1 className="text-2xl font-semibold text-slate-900">{d.name}</h1>
          <Link href={`/stores/${d.seller.slug}`} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 hover:border-brand">
            {d.seller.logoMediaId
              ? <Pic id={d.seller.logoMediaId} className="h-10 w-10 shrink-0 rounded-full" />
              : <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{d.seller.name.slice(0, 1).toUpperCase()}</span>}
            <span className="min-w-0 flex-1">
              <span className="block text-xs text-slate-500">Sold by</span>
              <span className="block truncate text-sm font-medium text-slate-900">{d.seller.name}</span>
            </span>
            <span className="shrink-0 text-sm font-medium text-brand">Visit store &rarr;</span>
          </Link>
          {sku ? <Price now={sku.priceMinor} was={sku.compareAtMinor} big /> : <Price now={cheapest.priceMinor} was={cheapest.compareAtMinor} from big />}
          {d.options.map((o: any) => (
            <div key={o.id}>
              <div className="mb-1 text-sm font-medium text-slate-800">{o.name}</div>
              <div className="flex flex-wrap gap-2">
                {o.values.map((v: any) => (
                  <button key={v.id} disabled={!hasValue(o.id, v.id)} onClick={() => { setPick({ ...pick, [o.id]: v.id }); setQty(1); setAdded(false); }}
                    className={`rounded border px-3 py-1.5 text-sm disabled:cursor-not-allowed disabled:opacity-40 ${pick[o.id] === v.id ? 'border-brand bg-brand-soft text-brand' : 'border-slate-300 bg-white text-slate-700 hover:border-brand'}`}>{v.value}</button>
                ))}
              </div>
            </div>
          ))}
          {sku ? <div className={`text-sm ${STOCK_TONE[sku.stock.state] ?? 'text-slate-600'}`}>{sku.stock.text}</div> : <div className="text-sm text-amber-700">That combination is not available. Choose another.</div>}
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center rounded border border-slate-300 bg-white">
              <button className="px-3 py-2" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="Fewer" disabled={qty <= 1}>-</button>
              <span className="w-8 text-center text-sm">{qty}</span>
              <button className="px-3 py-2" onClick={() => setQty(Math.min(sku?.available || 1, qty + 1))} aria-label="More" disabled={!sku || qty >= sku.available}>+</button>
            </div>
            <button className="btn-secondary" disabled={!canBuy || busy} onClick={() => add()}>Add to basket</button>
            <button className="btn-primary" disabled={!canBuy || busy} onClick={() => add(true)}>Buy now</button>
          </div>
          {added && <p className="text-sm text-green-700">Added to your basket. <Link href="/cart">View basket</Link></p>}
          {d.description && <div><h2 className="mb-1 font-semibold text-slate-900">Description</h2><p className="whitespace-pre-line text-sm text-slate-600">{d.description}</p></div>}
          {d.features.length > 0 && (
            <div><h2 className="mb-1 font-semibold text-slate-900">Details</h2>
              <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">{d.features.map((f: any) => <div key={f.name} className="contents"><dt className="text-slate-500">{f.name}</dt><dd>{f.value}</dd></div>)}</dl>
            </div>
          )}
        </div>
      </div>
      {d.related.length > 0 && <section className="mt-10"><h2 className="mb-3 text-lg font-semibold text-slate-900">You may also like</h2><Grid>{d.related.slice(0, 5).map((r: any) => <ProductCard key={r.id} p={r} />)}</Grid></section>}
    </div>
  );
}
