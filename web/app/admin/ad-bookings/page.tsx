'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { Tile } from '@/components/accounting';
import { PLACEMENT, dayOf } from '@/components/marketing';
import { useAuth } from '@/lib/auth';
import { money, toMinor } from '@/lib/format';

const STATUS: Record<string, [string, string]> = { BOOKED: ['amber', 'Booked'], LIVE: ['green', 'Live'], DONE: ['blue', 'Done'], CANCELLED: ['gray', 'Cancelled'] };
const NEXT: Record<string, [string, string][]> = { BOOKED: [['LIVE', 'Go live'], ['CANCELLED', 'Cancel']], LIVE: [['DONE', 'Mark done'], ['CANCELLED', 'Cancel']], DONE: [], CANCELLED: [] };

export default function AdBookings() {
  const { can } = useAuth();
  const manage = can('marketing.manage');
  const [status, setStatus] = useState('');
  const [placement, setPlacement] = useState('');
  const list = useLoad<any>(() => api(`/api/ad-bookings${status || placement ? `?${new URLSearchParams({ ...(status ? { status } : {}), ...(placement ? { placement } : {}) })}` : ''}`), [status, placement]);
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const d = list.data;
  const move = async (b: any, to: string) => { if ((to !== 'CANCELLED' || confirm(`Cancel ${b.code}?`)) && (await run(() => api(`/api/ad-bookings/${b.id}/status`, { method: 'POST', body: { status: to } }), 'Updated'))) list.reload(); };
  return (
    <>
      <PageHeader title="Ad bookings" subtitle="Paid advertising slots, for example a seller buying the home page for a week. One advertiser per slot at a time."
        actions={<>
          <select className="input w-auto" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Any status</option>{Object.entries(STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="input w-auto" aria-label="Place" value={placement} onChange={(e) => setPlacement(e.target.value)}><option value="">Any place</option>{Object.entries(PLACEMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {manage && <button className="btn-primary" onClick={() => setAdding(true)}>New booking</button>}</>} />
      {d && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3"><Tile label="Bookings (not cancelled)" value={String(d.totals.count)} /><Tile label="Booked value" value={money(d.totals.bookedMinor)} /></div>}
      <Card>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        <Table head={['Booking', 'Advertiser', 'Place', 'Dates', 'Price', 'Status', '']} empty={d && !d.rows.length ? 'No bookings.' : undefined}>
          {d?.rows.map((b: any) => (
            <tr key={b.id}>
              <td className="px-4 py-3"><div className="font-mono font-medium">{b.code}</div><div className="text-xs text-slate-500">{b.note ?? ''}</div></td>
              <td className="px-4 py-3">{b.seller ?? '24Dokan'}{b.bannerTitle && <div className="text-xs text-slate-500">Banner: {b.bannerTitle}</div>}{b.campaignName && <div className="text-xs text-slate-500">Campaign: {b.campaignName}</div>}</td>
              <td className="px-4 py-3">{PLACEMENT[b.placement]}</td>
              <td className="px-4 py-3">{dayOf(b.startsAt)} to {dayOf(b.endsAt)}</td>
              <td className="px-4 py-3">{money(b.priceMinor)}</td>
              <td className="px-4 py-3"><Badge tone={STATUS[b.status][0]}>{STATUS[b.status][1]}</Badge></td>
              <td className="px-4 py-3 text-right whitespace-nowrap">{manage && NEXT[b.status].map(([to, l]) => <button key={to} className="btn-secondary btn-sm ml-2" disabled={busy} onClick={() => move(b, to)}>{l}</button>)}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {adding && <Book onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} />}
    </>
  );
}

function Book({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const sellers = useLoad<any[]>(() => api('/api/sellers/options'));
  const banners = useLoad<any[]>(() => api('/api/banners'));
  const campaigns = useLoad<any>(() => api('/api/campaigns'));
  const [f, setF] = useState({ placement: 'HOME_TOP', sellerId: '', bannerId: '', campaignId: '', startsAt: '', endsAt: '', price: '', note: '' });
  const price = f.price ? toMinor(f.price) : 0;
  const bad = (f.startsAt && f.endsAt && f.endsAt <= f.startsAt) || price === null;
  const go = async () => {
    const body: any = { placement: f.placement, startsAt: f.startsAt, endsAt: f.endsAt, priceMinor: price };
    for (const k of ['sellerId', 'bannerId', 'campaignId'] as const) if (f[k]) body[k] = f[k];
    if (f.note.trim()) body.note = f.note.trim();
    if (await run(() => api('/api/ad-bookings', { method: 'POST', body }), 'Booking made')) onDone();
  };
  return (
    <Modal title="New ad booking" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Place"><select className="input" value={f.placement} onChange={(e) => setF({ ...f, placement: e.target.value })}>{Object.entries(PLACEMENT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Advertiser"><select className="input" value={f.sellerId} onChange={(e) => setF({ ...f, sellerId: e.target.value })}><option value="">24Dokan (own)</option>{sellers.data?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="From"><input type="date" className="input" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
          <Field label="Until" hint="The slot is free again from this day."><input type="date" className="input" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        </div>
        <Field label="Price (RM)"><input className="input" inputMode="decimal" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} /></Field>
        <Field label="Banner (optional)"><select className="input" value={f.bannerId} onChange={(e) => setF({ ...f, bannerId: e.target.value })}><option value="">None yet</option>{banners.data?.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></Field>
        <Field label="Campaign (optional)"><select className="input" value={f.campaignId} onChange={(e) => setF({ ...f, campaignId: e.target.value })}><option value="">None</option>{campaigns.data?.rows.map((c: any) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field>
        <Field label="Note"><input className="input" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {bad && <p className="text-sm text-red-600">The end must be after the start, and the price must be a number.</p>}
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !f.startsAt || !f.endsAt || !!bad} onClick={go}>Book</button></div>
    </Modal>
  );
}
