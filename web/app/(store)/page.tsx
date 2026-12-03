'use client';
import Link from 'next/link';
import { Spinner, useLoad } from '@/components/ui';
import { Grid, ProductCard } from '@/components/store';
import { storeApi } from '@/lib/store';

function Banner({ b }: { b: any }) {
  const body = (
    <div className="flex h-full min-h-[8rem] flex-col justify-center rounded-lg px-6 py-5 text-white" style={{ background: b.colour || '#0f766e', backgroundImage: b.imageUrl ? `url(${b.imageUrl})` : undefined, backgroundSize: 'cover' }}>
      <div className="text-xl font-bold">{b.title}</div>
      {b.subtitle && <div className="mt-1 text-sm opacity-90">{b.subtitle}</div>}
    </div>
  );
  if (!b.linkUrl) return body;
  const click = () => { storeApi(`banners/${b.id}/click`, { method: 'POST', body: {} }).catch(() => {}); };
  return /^https?:/.test(b.linkUrl) ? <a href={b.linkUrl} onClick={click} className="block text-white">{body}</a> : <Link href={b.linkUrl} onClick={click} className="block text-white">{body}</Link>;
}

function Row({ title, href, items }: { title: string; href?: string; items: any[] }) {
  if (!items.length) return null;
  return (
    <section className="mt-8">
      <div className="mb-3 flex items-baseline justify-between"><h2 className="text-lg font-semibold text-slate-900">{title}</h2>{href && <Link href={href} className="text-sm">See all</Link>}</div>
      <Grid>{items.slice(0, 10).map((p) => <ProductCard key={p.id} p={p} />)}</Grid>
    </section>
  );
}

export default function Home() {
  const h = useLoad<any>(() => storeApi('home'), []);
  if (h.loading && !h.data) return <Spinner />;
  if (!h.data) return <p className="text-slate-500">{h.error || 'The shop could not be loaded.'}</p>;
  const top = h.data.banners.filter((b: any) => b.placement === 'HOME_TOP');
  const mid = h.data.banners.filter((b: any) => b.placement === 'HOME_MIDDLE');
  return (
    <>
      {top.length > 0 && <div className="grid gap-3 md:grid-cols-2">{top.map((b: any) => <Banner key={b.id} b={b} />)}</div>}
      {h.data.categories.length > 0 && (
        <section className="mt-6">
          <h2 className="mb-3 text-lg font-semibold text-slate-900">Shop by category</h2>
          <div className="flex flex-wrap gap-2">
            {h.data.categories.map((c: any) => <Link key={c.id} href={`/shop?categoryId=${c.id}`} className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-sm text-slate-700 hover:border-brand hover:text-brand">{c.name} <span className="text-slate-400">{c.productCount}</span></Link>)}
          </div>
        </section>
      )}
      <Row title="On sale now" href="/shop?onSale=1" items={h.data.onSale} />
      {mid.length > 0 && <div className="mt-8 grid gap-3 md:grid-cols-2">{mid.map((b: any) => <Banner key={b.id} b={b} />)}</div>}
      <Row title="New arrivals" href="/shop?sort=newest" items={h.data.newArrivals} />
      {!h.data.newArrivals.length && !h.data.onSale.length && <p className="mt-10 text-center text-slate-500">No products are for sale yet. Please check back soon.</p>}
    </>
  );
}
