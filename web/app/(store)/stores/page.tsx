'use client';
import { MainPage } from '@/components/MainPage';
import Link from 'next/link';
import { Pic } from '@/components/store';
import { Spinner, useLoad } from '@/components/ui';
import { storeApi } from '@/lib/store';

function StoresContent() {
  const s = useLoad<any[]>(() => storeApi('sellers'), []);
  if (!s.data) return s.error ? <p className="text-red-600">{s.error}</p> : <Spinner />;
  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold text-slate-900">Stores</h1>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {s.data.map((x) => (
          <Link key={x.id} href={`/stores/${x.slug}`} className="overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-700 hover:shadow-md">
            <div className="h-24 bg-brand-soft"><Pic id={x.bannerMediaId} className="h-full w-full" /></div>
            <div className="-mt-7 flex items-end gap-3 px-4 pb-4"><Pic id={x.logoMediaId} className="h-14 w-14 shrink-0 rounded-full border-2 border-white" />
              <div className="min-w-0 pt-7"><div className="truncate font-semibold text-slate-900">{x.name}</div><div className="text-xs text-slate-500">{x.productCount} products</div></div></div>
            {x.about && <p className="line-clamp-2 px-4 pb-4 text-sm text-slate-600">{x.about}</p>}
          </Link>
        ))}
      </div>
    </div>
  );
}

/** The built-in content is one movable part; the admin can add text, banners or products around it under Website > Pages. */
export default function Stores() {
  return <MainPage slug="stores" parts={{ 'stores-list': <StoresContent /> }} />;
}
