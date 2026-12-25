'use client';
import { MainPage } from '@/components/MainPage';
import Link from 'next/link';
import { Spinner, useLoad } from '@/components/ui';
import { date } from '@/lib/format';
import { storeApi } from '@/lib/store';

function CampaignsContent() {
  const c = useLoad<any[]>(() => storeApi('campaigns'), []);
  if (!c.data) return c.error ? <p className="text-red-600">{c.error}</p> : <Spinner />;
  return (
    <div>
      <h1 className="mb-4 text-xl font-semibold text-slate-900">Campaigns</h1>
      {!c.data.length ? <p className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">No campaigns are running right now.</p> : (
        <div className="grid gap-4 md:grid-cols-2">
          {c.data.map((x) => (
            <Link key={x.id} href={`/campaigns/${x.id}`} className="block overflow-hidden rounded-lg text-white">
              <div className="flex min-h-[9rem] flex-col justify-center px-6 py-5" style={{ background: x.banner?.colour || '#0f766e', backgroundImage: x.banner?.imageUrl ? `url(${x.banner.imageUrl})` : undefined, backgroundSize: 'cover' }}>
                <div className="text-xl font-bold">{x.banner?.title || x.name}</div>
                <div className="mt-1 text-sm opacity-90">{x.banner?.subtitle || x.goal}</div>
                {x.endsAt && <div className="mt-2 text-xs opacity-80">Until {date(x.endsAt)}</div>}
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** The built-in content is one movable part; the admin can add text, banners or products around it under Website > Pages. */
export default function Campaigns() {
  return <MainPage slug="campaigns" parts={{ 'campaigns-list': <CampaignsContent /> }} />;
}
