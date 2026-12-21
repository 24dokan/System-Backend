'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, Problems, useAction, useLoad } from '@/components/ui';
import { useAuth } from '@/lib/auth';
import { BANNER_SIZES, PLACEMENT, dayOf } from '@/components/marketing';
import { BannerPicture, useBannerPicture } from '@/components/BannerPicture';

const day = dayOf;

export default function Banners() {
  const { can } = useAuth();
  const manage = can('marketing.manage');
  const [placement, setPlacement] = useState('');
  const list = useLoad<any[]>(() => api(`/api/banners${placement ? `?placement=${placement}` : ''}`), [placement]);
  const { busy, run } = useAction();
  const [edit, setEdit] = useState<any>(null);
  const toggle = async (b: any) => { if (await run(() => api(`/api/banners/${b.id}`, { method: 'PATCH', body: { isActive: !b.isActive } }), b.isActive ? 'Banner switched off' : 'Banner switched on')) list.reload(); };
  const del = async (b: any) => { if (confirm(`Delete "${b.title}"?`) && (await run(() => api(`/api/banners/${b.id}`, { method: 'DELETE' }), 'Banner deleted'))) list.reload(); };
  return (
    <>
      <PageHeader title="Banners" subtitle="Promotional strips for the storefront. Set the dates and they switch on and off by themselves."
        actions={<>
          <select className="input w-auto" aria-label="Placement" value={placement} onChange={(e) => setPlacement(e.target.value)}><option value="">All places</option>{Object.entries(PLACEMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {manage && <button className="btn-primary" onClick={() => setEdit({})}>Add banner</button>}</>} />
      {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
      <div className="mb-4 grid gap-3 md:grid-cols-2">
        {list.data?.map((b) => (
          <div key={b.id} className="overflow-hidden rounded border border-slate-200 bg-white shadow-sm">
            <BannerCardTop b={b} />
            <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
              {b.live ? <Badge tone="green">Showing now</Badge> : b.isActive ? <Badge tone="amber">Scheduled or ended</Badge> : <Badge tone="gray">Off</Badge>}
              <span className="text-slate-600">{PLACEMENT[b.placement]}</span>
              <span className="text-slate-400">{b.startsAt || b.endsAt ? `${day(b.startsAt) || 'any time'} to ${day(b.endsAt) || 'no end'}` : 'No dates'}</span>
              <span className="text-slate-400">{b.clicks} click(s)</span>
              <span className="text-slate-500">{b.linkSeller ? `→ ${b.linkSeller.name}` : b.linkCampaign ? `→ ${b.linkCampaign.name}` : b.linkUrl ? `→ ${b.linkUrl}` : 'Not clickable'}</span>
              {manage && <span className="ml-auto flex gap-2"><button className="btn-secondary btn-sm" onClick={() => setEdit(b)}>Edit</button><button className="btn-secondary btn-sm" disabled={busy} onClick={() => toggle(b)}>{b.isActive ? 'Switch off' : 'Switch on'}</button><button className="btn-secondary btn-sm" disabled={busy} onClick={() => del(b)}>Delete</button></span>}
            </div>
          </div>
        ))}
      </div>
      {list.data && !list.data.length && <Card><p className="text-sm text-slate-500">No banners yet.</p></Card>}
      {edit && <BannerForm b={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

function BannerCardTop({ b }: { b: any }) {
  const picture = useBannerPicture(b.mediaId) || b.imageUrl || null;
  return (
    <div className="flex min-h-[96px] flex-col justify-center px-5 py-4 text-white"
      style={{ background: picture ? `linear-gradient(#0006,#0006), url(${picture}) center/cover` : b.colour }}>
      <div className="text-lg font-semibold">{b.title}</div>
      {b.subtitle && <div className="text-sm opacity-90">{b.subtitle}</div>}
    </div>
  );
}

function BannerForm({ b, onClose, onDone }: { b: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const sellers = useLoad<any[]>(() => api('/api/sellers/options'));
  const campaigns = useLoad<any>(() => api('/api/campaigns?pageSize=100'));
  const [f, setF] = useState({
    title: b.title ?? '', subtitle: b.subtitle ?? '', colour: b.colour ?? '#0f766e',
    placement: b.placement ?? 'HOME_TOP', position: String(b.position ?? 0),
    startsAt: day(b.startsAt), endsAt: day(b.endsAt),
    mediaId: b.mediaId ?? '',
    // What the click does: nothing, a store, or a campaign.
    linkKind: b.linkSellerId ? 'STORE' : b.linkCampaignId ? 'CAMPAIGN' : 'NONE',
    linkSellerId: b.linkSellerId ?? '', linkCampaignId: b.linkCampaignId ?? '',
  });
  const [problems, setProblems] = useState<string[]>([]);
  const campaignRows: any[] = campaigns.data?.rows ?? campaigns.data ?? [];

  const go = async () => {
    const found: string[] = [];
    if (f.title.trim().length < 2) found.push('The headline needs at least 2 characters.');
    if (f.startsAt && f.endsAt && f.endsAt < f.startsAt) found.push('The end date is before the start date.');
    if (f.linkKind === 'STORE' && !f.linkSellerId) found.push('Choose which store the banner opens.');
    if (f.linkKind === 'CAMPAIGN' && !f.linkCampaignId) found.push('Choose which campaign the banner opens.');
    setProblems(found);
    if (found.length) return;
    const body: any = {
      title: f.title.trim(), subtitle: f.subtitle.trim() || undefined, colour: f.colour,
      placement: f.placement, position: Number(f.position) || 0,
      startsAt: f.startsAt || null, endsAt: f.endsAt || null,
      mediaId: f.mediaId || null,
      linkSellerId: f.linkKind === 'STORE' ? f.linkSellerId : null,
      linkCampaignId: f.linkKind === 'CAMPAIGN' ? f.linkCampaignId : null,
    };
    // A banner made before the picker existed keeps its typed address only until a target is chosen.
    if (f.linkKind !== 'NONE' || b.linkUrl) body.linkUrl = null;
    const r = b.id ? api(`/api/banners/${b.id}`, { method: 'PATCH', body }) : api('/api/banners', { method: 'POST', body });
    if (await run(() => r, 'Banner saved')) onDone();
  };

  return (
    <Modal title={b.id ? 'Edit banner' : 'Add banner'} onClose={onClose}>
      <div className="space-y-3">
        <Field label="Headline"><input className="input" value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></Field>
        <Field label="Second line"><input className="input" value={f.subtitle} onChange={(e) => setF({ ...f, subtitle: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Where"><select className="input" value={f.placement} onChange={(e) => setF({ ...f, placement: e.target.value })}>{Object.entries(PLACEMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field label="Order" hint="Smaller shows first."><input type="number" min={0} className="input" value={f.position} onChange={(e) => setF({ ...f, position: e.target.value })} /></Field>
          <Field label="Starts"><input type="date" className="input" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
          <Field label="Ends"><input type="date" className="input" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        </div>

        <Field label="Picture" hint="JPEG, PNG or WebP. Wide pictures look best. Leave it out to use the colour instead.">
          <BannerPicture mediaId={f.mediaId} placement={f.placement} onChange={(id) => setF({ ...f, mediaId: id })} />
        </Field>

        <Preview f={f} />

        <Field label="Link when clicked">
          <select className="input" value={f.linkKind} onChange={(e) => setF({ ...f, linkKind: e.target.value, linkSellerId: '', linkCampaignId: '' })}>
            <option value="NONE">Nothing — the banner is not clickable</option>
            <option value="STORE">A store</option>
            <option value="CAMPAIGN">A campaign</option>
          </select>
        </Field>
        {f.linkKind === 'STORE' && (
          <Field label="Which store" hint="Only approved stores can be linked to.">
            <select className="input" value={f.linkSellerId} onChange={(e) => setF({ ...f, linkSellerId: e.target.value })}>
              <option value="">Choose a store…</option>
              {sellers.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </Field>
        )}
        {f.linkKind === 'CAMPAIGN' && (
          <Field label="Which campaign">
            <select className="input" value={f.linkCampaignId} onChange={(e) => setF({ ...f, linkCampaignId: e.target.value })}>
              <option value="">Choose a campaign…</option>
              {campaignRows.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {!campaignRows.length && <span className="mt-1 block text-xs text-amber-700">No campaigns yet. Make one in Marketing &gt; Campaigns.</span>}
          </Field>
        )}
        {f.linkKind === 'NONE' && b.linkUrl && (
          <p className="text-xs text-slate-500">This banner used to open <b>{b.linkUrl}</b>. Saving now makes it not clickable.</p>
        )}

        <Field label="Colour" hint="Used when there is no picture, and behind one while it loads.">
          <input type="color" className="h-9 w-20 rounded border border-slate-300" value={f.colour} onChange={(e) => setF({ ...f, colour: e.target.value })} />
        </Field>
        <Problems list={problems} />
      </div>
      <div className="mt-5 flex justify-end gap-2">
        <button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy} onClick={go}>Save banner</button>
      </div>
    </Modal>
  );
}

/** The banner as shoppers will see it: same shape as its spot, with the headline over the picture. */
function Preview({ f }: { f: { title: string; subtitle: string; colour: string; placement: string; mediaId: string } }) {
  const picture = useBannerPicture(f.mediaId || null);
  const size = BANNER_SIZES[f.placement] ?? BANNER_SIZES.HOME_TOP;
  const tall = size.h > size.w;
  return (
    <div>
      <div className="mb-1 text-sm font-medium text-slate-700">Preview <span className="font-normal text-slate-400">({PLACEMENT[f.placement]}, {size.w} x {size.h} px)</span></div>
      <div className={`relative flex flex-col justify-center overflow-hidden rounded-lg px-5 py-4 text-white ${tall ? 'mx-auto w-48' : 'w-full'}`}
        style={{ aspectRatio: `${size.w} / ${size.h}`, background: f.colour || '#0f766e', backgroundImage: picture ? `url(${picture})` : undefined, backgroundSize: 'cover', backgroundPosition: 'center' }}>
        {picture && <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/25 to-transparent" />}
        <div className="relative text-lg font-bold drop-shadow">{f.title || 'Your headline'}</div>
        {f.subtitle && <div className="relative mt-1 text-xs opacity-95 drop-shadow">{f.subtitle}</div>}
      </div>
    </div>
  );
}
