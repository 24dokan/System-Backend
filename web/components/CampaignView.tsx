'use client';
import Link from 'next/link';
import { Grid, ProductCard } from '@/components/store';
import { date } from '@/lib/format';

/** One campaign as the shop shows it: its banner, dates and the products on sale. Also used by the admin preview. */
export default function CampaignView({ c, preview }: { c: any; preview?: boolean }) {
  return (
    <div>
      {preview && !c.running && <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">Shoppers cannot see this campaign right now ({c.status === 'ACTIVE' ? 'outside its dates' : c.status.toLowerCase()}). Set it to Active, with today inside its dates, to publish it.</div>}
      <div className="flex min-h-[10rem] flex-col justify-center rounded-lg px-6 py-8 text-white" style={{ background: c.banner?.colour || '#0f766e', backgroundImage: c.banner?.imageUrl ? `url(${c.banner.imageUrl})` : undefined, backgroundSize: 'cover' }}>
        <h1 className="text-2xl font-bold">{c.banner?.title || c.name}</h1>
        {(c.banner?.subtitle || c.goal) && <p className="mt-1 opacity-90">{c.banner?.subtitle || c.goal}</p>}
        {(c.startsAt || c.endsAt) && <p className="mt-2 text-sm opacity-80">{c.startsAt ? `From ${date(c.startsAt)}` : ''}{c.endsAt ? ` until ${date(c.endsAt)}` : ''}</p>}
      </div>
      <div className="mt-6">
        <h2 className="mb-3 text-lg font-semibold text-slate-900">On sale</h2>
        {c.products.length ? <Grid>{c.products.map((p: any) => <ProductCard key={p.id} p={p} />)}</Grid> : <p className="text-slate-500">No products are on sale at the moment.</p>}
        <div className="mt-4"><Link href="/campaigns">All campaigns</Link></div>
      </div>
    </div>
  );
}
