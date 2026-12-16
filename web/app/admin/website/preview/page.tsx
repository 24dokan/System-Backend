'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import CampaignView from '@/components/CampaignView';
import { StoreHeaderCard } from '@/components/StoreCard';
import { Badge, Card, PageHeader, Spinner, useLoad } from '@/components/ui';
import { dayOf } from '@/components/marketing';
import { PLACEMENT } from '@/components/marketing';
import { storeApi } from '@/lib/store';
import { withBase } from '@/lib/base';

type Tab = 'banners' | 'campaigns' | 'stores';

function BannerBox({ b }: { b: any }) {
  return (
    <div className="flex min-h-[7rem] flex-col justify-center rounded-lg px-5 py-4 text-white" style={{ background: b.colour || '#0f766e', backgroundImage: b.imageUrl ? `url(${b.imageUrl})` : undefined, backgroundSize: 'cover' }}>
      <div className="text-lg font-bold">{b.title}</div>{b.subtitle && <div className="text-sm opacity-90">{b.subtitle}</div>}
    </div>
  );
}

function Banners() {
  const list = useLoad<any[]>(() => api('/api/banners'), []);
  if (!list.data) return <Spinner />;
  const groups = Object.entries(PLACEMENT).map(([k, label]) => [label, list.data!.filter((b) => b.placement === k)] as const).filter(([, l]) => l.length);
  return (
    <div className="space-y-6">
      {!groups.length && <p className="text-slate-500">No banners yet. Add some in Marketing &gt; Banners.</p>}
      {groups.map(([label, items]) => (
        <section key={label}><h2 className="mb-2 font-semibold text-slate-900">{label}</h2>
          <div className="grid gap-3 md:grid-cols-2">{items.map((b) => (
            <div key={b.id}><BannerBox b={b} />
              <div className="mt-1 flex flex-wrap items-center gap-2 text-sm">{b.live ? <Badge tone="green">Showing now</Badge> : b.isActive ? <Badge tone="amber">Scheduled or ended</Badge> : <Badge tone="gray">Off</Badge>}<span className="text-slate-400">{b.startsAt || b.endsAt ? `${dayOf(b.startsAt) || 'any time'} to ${dayOf(b.endsAt) || 'no end'}` : 'No dates'}</span><Link href="/admin/banners" className="ml-auto">Edit</Link></div></div>
          ))}</div></section>
      ))}
    </div>
  );
}

function Campaigns() {
  const list = useLoad<any[]>(() => api('/api/website/preview/campaigns'), []);
  const [open, setOpen] = useState<string | null>(null);
  const one = useLoad<any>(() => (open ? api(`/api/website/preview/campaigns/${open}`) : Promise.resolve(null)), [open]);
  if (!list.data) return <Spinner />;
  if (open) return <div><button className="btn-secondary mb-4" onClick={() => setOpen(null)}>Back to all campaigns</button>{one.data ? <CampaignView c={one.data} preview /> : <Spinner />}</div>;
  return (
    <div className="grid gap-4 md:grid-cols-2">
      {!list.data.length && <p className="text-slate-500">No campaigns yet. Add some in Marketing &gt; Campaigns.</p>}
      {list.data.map((c) => (
        <div key={c.id}>
          <button className="block w-full text-left" onClick={() => setOpen(c.id)}><BannerBox b={c.banner ?? { title: c.name, subtitle: c.goal, colour: '#475569' }} /></button>
          <div className="mt-1 flex items-center gap-2 text-sm"><span className="font-medium text-slate-800">{c.name}</span><Badge tone={c.status === 'ACTIVE' ? 'green' : c.status === 'DRAFT' ? 'gray' : 'amber'}>{c.status.toLowerCase()}</Badge>
            {c.status === 'ACTIVE' && <a className="ml-auto" href={withBase(`/campaigns/${c.id}`)} target="_blank" rel="noreferrer">Open on the shop</a>}</div>
        </div>
      ))}
    </div>
  );
}

function Stores() {
  const list = useLoad<any[]>(() => api('/api/sellers?status=APPROVED'), []);
  const [slug, setSlug] = useState('');
  const one = useLoad<any>(() => (slug ? storeApi(`sellers/${slug}`) : Promise.resolve(null)), [slug]);
  const rows: any[] = (list.data as any)?.items ?? (Array.isArray(list.data) ? list.data : []);
  if (!list.data) return <Spinner />;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2"><select className="input w-auto min-w-[16rem]" value={slug} onChange={(e) => setSlug(e.target.value)} aria-label="Store"><option value="">Choose a store…</option>{rows.map((s) => <option key={s.id} value={s.slug}>{s.name}</option>)}</select>
        {slug && <a href={withBase(`/stores/${slug}`)} target="_blank" rel="noreferrer">Open on the shop</a>}</div>
      {slug && (one.data ? <><StoreHeaderCard s={one.data} /><p className="text-sm text-slate-500">Sellers edit the banner picture and about text themselves in Store profile. A store with no live products does not appear on the shop.</p></> : one.error ? <p className="text-amber-700">{one.error}</p> : <Spinner />)}
    </div>
  );
}

export default function Preview() {
  const [tab, setTab] = useState<Tab>('banners');
  return (
    <>
      <PageHeader title="Shop preview" subtitle="See banners, campaigns and store pages the way shoppers see them." />
      <div className="mb-4 flex gap-1 border-b border-slate-200">
        {([['banners', 'Banners'], ['campaigns', 'Campaigns'], ['stores', 'Store pages']] as const).map(([k, l]) => <button key={k} onClick={() => setTab(k)} className={`px-4 py-2 text-sm ${tab === k ? 'border-b-2 border-brand font-semibold text-brand' : 'text-slate-600'}`}>{l}</button>)}
      </div>
      <Card><div className="bg-[#f1f3f5] p-4">{tab === 'banners' ? <Banners /> : tab === 'campaigns' ? <Campaigns /> : <Stores />}</div></Card>
    </>
  );
}
