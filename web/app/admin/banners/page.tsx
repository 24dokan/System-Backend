'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { useAuth } from '@/lib/auth';
import { PLACEMENT, dayOf } from '@/components/marketing';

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
            <div className="flex min-h-[96px] flex-col justify-center px-5 py-4 text-white" style={{ background: b.imageUrl ? `linear-gradient(#0006,#0006), url(${b.imageUrl}) center/cover` : b.colour }}>
              <div className="text-lg font-semibold">{b.title}</div>{b.subtitle && <div className="text-sm opacity-90">{b.subtitle}</div>}
            </div>
            <div className="flex flex-wrap items-center gap-2 px-4 py-3 text-sm">
              {b.live ? <Badge tone="green">Showing now</Badge> : b.isActive ? <Badge tone="amber">Scheduled or ended</Badge> : <Badge tone="gray">Off</Badge>}
              <span className="text-slate-600">{PLACEMENT[b.placement]}</span>
              <span className="text-slate-400">{b.startsAt || b.endsAt ? `${day(b.startsAt) || 'any time'} to ${day(b.endsAt) || 'no end'}` : 'No dates'}</span>
              <span className="text-slate-400">{b.clicks} click(s)</span>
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

function BannerForm({ b, onClose, onDone }: { b: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [f, setF] = useState({ title: b.title ?? '', subtitle: b.subtitle ?? '', linkUrl: b.linkUrl ?? '', imageUrl: b.imageUrl ?? '', colour: b.colour ?? '#0f766e', placement: b.placement ?? 'HOME_TOP', position: String(b.position ?? 0), startsAt: day(b.startsAt), endsAt: day(b.endsAt) });
  const bad = f.startsAt && f.endsAt && f.endsAt < f.startsAt;
  const go = async () => {
    const body: any = { title: f.title.trim(), subtitle: f.subtitle.trim() || undefined, linkUrl: f.linkUrl.trim() || undefined, colour: f.colour, placement: f.placement, position: Number(f.position) || 0, startsAt: f.startsAt || null, endsAt: f.endsAt || null };
    if (f.imageUrl.trim()) body.imageUrl = f.imageUrl.trim(); else if (b.id) body.imageUrl = null;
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
        <Field label="Link when clicked" hint="A page on this site such as /shop, or a full https:// address"><input className="input" placeholder="/shop" value={f.linkUrl} onChange={(e) => setF({ ...f, linkUrl: e.target.value })} /></Field>
        <Field label="Picture web address (optional)" hint="Starts with https://. Leave empty to use the colour."><input className="input" value={f.imageUrl} onChange={(e) => setF({ ...f, imageUrl: e.target.value })} /></Field>
        <Field label="Colour"><input type="color" className="h-9 w-20 rounded border border-slate-300" value={f.colour} onChange={(e) => setF({ ...f, colour: e.target.value })} /></Field>
        {bad && <p className="text-sm text-red-600">The end date is before the start date.</p>}
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || f.title.trim().length < 2 || !!bad} onClick={go}>Save banner</button></div>
    </Modal>
  );
}
