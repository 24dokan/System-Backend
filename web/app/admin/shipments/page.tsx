'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { ListLayout, PagerBar, PanelField, Table, qs, useDebounced, useQuerySearch } from '@/components/inventory';
import { OrderBadge, STATUS_LABEL, orderNo } from '@/components/orders';
import { useAuth } from '@/lib/auth';
import { date } from '@/lib/format';
import { withBase } from '@/lib/base';

const STAGES = ['PACKED', 'WAITING_PICKUP', 'SHIPPED'];
const COURIERS = ['J&T Express', 'Pos Laju', 'Ninja Van', 'Flash Express', 'DHL eCommerce', 'City-Link'];

export default function Shipments() {
  const { can } = useAuth();
  const [stage, setStage] = useState('');
  const [search, setSearch] = useState('');
  const [sellerId, setSeller] = useState('');
  const [courier, setCourier] = useState('');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<string[]>([]);
  const [ship, setShip] = useState(false);
  const [track, setTrack] = useState<any>(null);
  useQuerySearch(setSearch);
  const s = useDebounced(search);
  const sellers = useLoad<any[]>(() => api('/api/sellers/options'));
  const list = useLoad<any>(() => api(`/api/shipments${qs({ stage, search: s, sellerId, courier, page, pageSize: 25 })}`), [stage, s, sellerId, courier, page]);
  const d = list.data;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const canShip = can('orders.manage');
  const readyIds = picked.filter((id) => d?.rows.find((r: any) => r.id === id && r.status !== 'SHIPPED'));
  const reset = () => { setStage(''); setSearch(''); setSeller(''); setCourier(''); setPage(1); };
  return (
    <>
      <PageHeader title="Shipments" subtitle="Parcels that are packed, waiting for the courier, or on their way."
        actions={<>
          <button className="btn-secondary" disabled={!picked.length} onClick={() => window.open(withBase(`/admin/shipments/print?ids=${picked.join(',')}`), '_blank')}>Print packing slips ({picked.length})</button>
          {canShip && <button className="btn-primary" disabled={!readyIds.length} onClick={() => setShip(true)}>Hand to courier ({readyIds.length})</button>}
        </>} />
      <div className="mb-3 flex flex-wrap gap-2">
        {[['', 'All'], ...STAGES.map((x) => [x, STATUS_LABEL[x]])].map(([k, l]) => (
          <button key={k} onClick={() => { setStage(k); setPage(1); setPicked([]); }} className={`rounded-full border px-4 py-1.5 text-sm ${stage === k ? 'border-brand bg-brand text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
            {l}{d && k ? ` (${d.counts[k] ?? 0})` : ''}
          </button>
        ))}
      </div>
      <ListLayout onReset={reset} panel={<>
        <PanelField label="Order, customer, tracking no. or seller"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Seller"><select className="input" value={sellerId} onChange={(e) => { setSeller(e.target.value); setPage(1); }}><option value="">All</option>{sellers.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></PanelField>
        <PanelField label="Courier"><select className="input" value={courier} onChange={(e) => { setCourier(e.target.value); setPage(1); }}><option value="">All</option>{d?.couriers.map((c: string) => <option key={c} value={c}>{c}</option>)}</select></PanelField>
      </>}>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        {d && <PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
        <Table head={[<input key="all" type="checkbox" aria-label="Select all" checked={!!d?.rows.length && d.rows.every((r: any) => picked.includes(r.id))} onChange={(e) => setPicked(e.target.checked ? d.rows.map((r: any) => r.id) : [])} />, 'Order', 'Customer', 'Seller / warehouse', 'Status', 'Courier & tracking', '']}
          empty={d && !d.rows.length ? 'No parcels in this view.' : undefined}>
          {d?.rows.map((r: any) => (
            <tr key={r.id}>
              <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${orderNo(r.number)}`} checked={picked.includes(r.id)} onChange={() => toggle(r.id)} /></td>
              <td className="px-4 py-3"><Link className="font-medium text-brand" href={`/admin/orders/${r.id}`}>{orderNo(r.number)}</Link><div className="text-xs text-slate-500">{r.items.reduce((n: number, i: any) => n + i.qty, 0)} item(s)</div></td>
              <td className="px-4 py-3">{r.customerName}<div className="text-xs text-slate-500">{r.address.split('\n')[0].slice(0, 40)}</div></td>
              <td className="px-4 py-3">{r.seller}<div className="text-xs text-slate-500">{r.warehouse}</div></td>
              <td className="px-4 py-3"><OrderBadge status={r.status} />{r.shippedAt && <div className="text-xs text-slate-500">{date(r.shippedAt)}</div>}</td>
              <td className="px-4 py-3">{r.courier || r.trackingNo ? <>{r.courier}<div className="font-mono text-xs text-slate-500">{r.trackingNo}</div></> : <span className="text-slate-400">Not set</span>}</td>
              <td className="px-4 py-3 text-right">{canShip && <button className="btn-secondary btn-sm" onClick={() => setTrack(r)}>Tracking</button>}</td>
            </tr>
          ))}
        </Table>
      </ListLayout>
      {ship && <ShipModal ids={readyIds} onClose={() => setShip(false)} onDone={() => { setShip(false); setPicked([]); list.reload(); }} />}
      {track && <TrackModal order={track} onClose={() => setTrack(null)} onDone={() => { setTrack(null); list.reload(); }} />}
    </>
  );
}

function ShipModal({ ids, onClose, onDone }: { ids: string[]; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [courier, setCourier] = useState(COURIERS[0]);
  const [other, setOther] = useState('');
  const name = courier === '__other' ? other.trim() : courier;
  const go = async () => { if (await run(() => api('/api/orders/ship', { method: 'POST', body: { ids, courier: name || undefined } }), `${ids.length} parcel(s) marked as shipped`)) onDone(); };
  return (
    <Modal title="Hand to courier" onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">{ids.length} parcel(s) will be marked as shipped. Their reserved stock leaves the shelf.</p>
      <Field label="Courier"><select className="input" value={courier} onChange={(e) => setCourier(e.target.value)}>{COURIERS.map((c) => <option key={c}>{c}</option>)}<option value="__other">Other…</option></select></Field>
      {courier === '__other' && <div className="mt-3"><Field label="Courier name"><input className="input" value={other} onChange={(e) => setOther(e.target.value)} /></Field></div>}
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !name} onClick={go}>Mark as shipped</button></div>
    </Modal>
  );
}

function TrackModal({ order, onClose, onDone }: { order: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [courier, setCourier] = useState(order.courier ?? '');
  const [trackingNo, setTracking] = useState(order.trackingNo ?? '');
  const go = async () => { if (await run(() => api(`/api/orders/${order.id}/tracking`, { method: 'PATCH', body: { courier, trackingNo } }), 'Saved')) onDone(); };
  return (
    <Modal title={`Tracking for ${orderNo(order.number)}`} onClose={onClose}>
      <div className="space-y-3">
        <Field label="Courier"><input className="input" list="couriers" value={courier} onChange={(e) => setCourier(e.target.value)} /><datalist id="couriers">{COURIERS.map((c) => <option key={c} value={c} />)}</datalist></Field>
        <Field label="Tracking number"><input className="input font-mono" value={trackingNo} onChange={(e) => setTracking(e.target.value)} /></Field>
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy} onClick={go}>Save</button></div>
    </Modal>
  );
}
