'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, download } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { ListLayout, PagerBar, PanelField, Table, qs, useDebounced, useSort } from '@/components/inventory';
import { SOURCE_LABEL, orderNo } from '@/components/orders';
import { useAuth } from '@/lib/auth';
import { date, money } from '@/lib/format';

export const PAYOUT_TONE: Record<string, [string, string]> = { PENDING: ['amber', 'To be paid'], PAID: ['green', 'Paid'], CANCELLED: ['gray', 'Cancelled'] };
export const PayoutBadge = ({ status }: { status: string }) => { const [t, l] = PAYOUT_TONE[status] ?? ['gray', status]; return <Badge tone={t}>{l}</Badge>; };
export const Tile = ({ label, value, note }: { label: string; value: string; note?: string }) => (
  <div className="rounded-lg border border-slate-200 bg-white p-4"><div className="text-2xl font-semibold">{value}</div><div className="text-sm text-slate-500">{label}</div>{note && <div className="text-xs text-slate-400">{note}</div>}</div>
);
const day = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-MY', { dateStyle: 'medium' }) : '-');

/** Payouts. `admin` shows all sellers; a seller sees only their own. `fixedStatus` makes it the "Completed payments" screen. */
export function PayoutList({ admin, fixedStatus, title, subtitle }: { admin: boolean; fixedStatus?: string; title: string; subtitle?: string }) {
  const base = admin ? '/admin/settlements' : '/seller/earnings';
  const [status, setStatus] = useState(fixedStatus ?? '');
  const [sellerId, setSeller] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const s = useDebounced(search);
  const { sort, toggle } = useSort();
  useEffect(() => { const v = new URLSearchParams(window.location.search).get('sellerId'); if (v) setSeller(v); }, []);
  const sellers = useLoad<any[]>(() => (admin ? api('/api/sellers/options') : Promise.resolve([])), [admin]);
  const q = { status, sellerId, search: s, from, to };
  const list = useLoad<any>(() => api(`/api/settlements${qs({ ...q, sort, page, pageSize: 25 })}`), [status, sellerId, s, from, to, page, sort]);
  const d = list.data;
  const reset = () => { if (!fixedStatus) setStatus(''); setSeller(''); setSearch(''); setFrom(''); setTo(''); setPage(1); };
  return (
    <>
      <PageHeader title={title} subtitle={subtitle}
        actions={admin ? <button className="btn-secondary" onClick={() => download(`/api/settlements.csv${qs(q)}`, 'payouts.csv')}>Export CSV</button> : undefined} />
      {d && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3">
        <Tile label="Items sold" value={money(d.totals.grossMinor)} /><Tile label="Commission" value={money(d.totals.commissionMinor)} /><Tile label="Paid to seller" value={money(d.totals.netMinor)} />
      </div>}
      <ListLayout onReset={reset} panel={<>
        <PanelField label="Payout number or reference"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        {!fixedStatus && <PanelField label="Status"><select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option>{Object.entries(PAYOUT_TONE).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></PanelField>}
        {admin && <PanelField label="Seller"><select className="input" value={sellerId} onChange={(e) => { setSeller(e.target.value); setPage(1); }}><option value="">All</option>{sellers.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></PanelField>}
        <PanelField label={fixedStatus === 'PAID' ? 'Paid from' : 'Created from'}><input type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="To"><input type="date" className="input" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></PanelField>
      </>}>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        {d && <PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
        <Table sort={sort} onSort={(f) => { toggle(f); setPage(1); }} head={[{ label: 'Payout', sort: 'code' }, ...(admin ? [{ label: 'Seller', sort: 'seller' }] : []), { label: 'Status', sort: 'status' }, { label: 'Orders', sort: 'orders' }, { label: 'Items', sort: 'items' }, { label: 'Commission', sort: 'commission' }, { label: 'Seller gets', sort: 'net' }, { label: 'Created', sort: 'created' }, { label: 'Paid', sort: 'paid' }, 'Bank reference']} empty={d && !d.rows.length ? 'No payouts.' : undefined}>
          {d?.rows.map((r: any) => (
            <tr key={r.id}>
              <td className="px-4 py-3"><Link className="font-medium text-brand" href={`${base}/${r.id}`}>{r.code}</Link></td>
              {admin && <td className="px-4 py-3">{r.seller}</td>}
              <td className="px-4 py-3"><PayoutBadge status={r.status} /></td>
              <td className="px-4 py-3">{r.orderCount}</td><td className="px-4 py-3">{money(r.grossMinor, r.currency)}</td><td className="px-4 py-3">{money(r.commissionMinor, r.currency)}</td>
              <td className="px-4 py-3 font-semibold">{money(r.netMinor, r.currency)}</td><td className="px-4 py-3">{day(r.createdAt)}</td><td className="px-4 py-3">{day(r.paidAt)}</td>
              <td className="px-4 py-3 font-mono text-xs">{r.paymentRef ?? '-'}</td>
            </tr>
          ))}
        </Table>
      </ListLayout>
    </>
  );
}

/** One payout with its orders. Admin can mark it paid or cancel it. */
export function PayoutDetail({ id, admin }: { id: string; admin: boolean }) {
  const { can } = useAuth();
  const p = useLoad<any>(() => api(`/api/settlements/${id}`), [id]);
  const [modal, setModal] = useState<'pay' | 'cancel' | null>(null);
  if (p.error) return <div className="rounded bg-red-50 p-3 text-sm text-red-700">{p.error}</div>;
  if (!p.data) return <Spinner />;
  const d = p.data;
  const manage = admin && can('accounting.manage') && d.status === 'PENDING';
  return (
    <>
      <PageHeader title={`Payout ${d.code}`} subtitle={`${d.seller.name} · up to orders shipped on ${day(d.upTo)}`}
        actions={<><PayoutBadge status={d.status} />{manage && <><button className="btn-secondary" onClick={() => setModal('cancel')}>Cancel payout</button><button className="btn-primary" onClick={() => setModal('pay')}>Mark as paid</button></>}</>} />
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Orders" value={String(d.orderCount)} /><Tile label="Items sold" value={money(d.grossMinor, d.currency)} /><Tile label="Commission" value={money(d.commissionMinor, d.currency)} /><Tile label="Seller gets" value={money(d.netMinor, d.currency)} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Details" className="lg:col-span-1">
          <dl className="space-y-2 text-sm">
            <div><dt className="text-slate-500">Created</dt><dd>{date(d.createdAt)}{d.createdBy ? ` by ${d.createdBy}` : ''}</dd></div>
            {d.note && <div><dt className="text-slate-500">Note</dt><dd>{d.note}</dd></div>}
            {d.status === 'PAID' && <><div><dt className="text-slate-500">Paid</dt><dd>{date(d.paidAt)}{d.paidBy ? ` by ${d.paidBy}` : ''}</dd></div><div><dt className="text-slate-500">Bank reference</dt><dd className="font-mono">{d.paymentRef}</dd></div></>}
            {d.status === 'CANCELLED' && <><div><dt className="text-slate-500">Cancelled</dt><dd>{date(d.cancelledAt)}</dd></div><div><dt className="text-slate-500">Reason</dt><dd>{d.cancelReason}</dd></div></>}
          </dl>
        </Card>
        <Card title="Orders in this payout" className="lg:col-span-2">
          <Table head={['Order', 'Source', 'Shipped', 'Items', 'Commission', 'Seller gets']} empty={!d.orders.length ? 'No orders are attached (cancelled payouts release their orders).' : undefined}>
            {d.orders.map((o: any) => (
              <tr key={o.id}>
                <td className="px-4 py-3"><Link className="font-medium text-brand" href={`${admin ? '/admin' : '/seller'}/orders/${o.id}`}>{orderNo(o.number)}</Link>{o.externalRef && <div className="text-xs text-slate-500">{o.externalRef}</div>}</td>
                <td className="px-4 py-3">{SOURCE_LABEL[o.source]}</td><td className="px-4 py-3">{day(o.shippedAt)}</td>
                <td className="px-4 py-3">{money(o.itemsMinor, d.currency)}</td><td className="px-4 py-3">{money(o.commissionMinor, d.currency)}</td><td className="px-4 py-3">{money(o.itemsMinor - o.commissionMinor, d.currency)}</td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
      {modal === 'pay' && <PayModal d={d} onClose={() => setModal(null)} onDone={() => { setModal(null); p.reload(); }} />}
      {modal === 'cancel' && <CancelModal d={d} onClose={() => setModal(null)} onDone={() => { setModal(null); p.reload(); }} />}
    </>
  );
}

function PayModal({ d, onClose, onDone }: { d: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [reference, setRef] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const go = async () => { if (await run(() => api(`/api/settlements/${d.id}/pay`, { method: 'POST', body: { reference: reference.trim(), ...(paidOn ? { paidOn } : {}) } }), 'Marked as paid')) onDone(); };
  return (
    <Modal title={`Mark ${d.code} as paid`} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">Record the bank transfer of <b>{money(d.netMinor, d.currency)}</b> to {d.seller.name}. This cannot be undone.</p>
      <div className="space-y-3">
        <Field label="Bank transfer reference"><input className="input" value={reference} onChange={(e) => setRef(e.target.value)} /></Field>
        <Field label="Date paid" hint="Leave empty for today."><input type="date" className="input" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field>
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Back</button><button className="btn-primary" disabled={busy || reference.trim().length < 3} onClick={go}>Mark as paid</button></div>
    </Modal>
  );
}
function CancelModal({ d, onClose, onDone }: { d: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [reason, setReason] = useState('');
  const go = async () => { if (await run(() => api(`/api/settlements/${d.id}/cancel`, { method: 'POST', body: { reason: reason.trim() } }), 'Payout cancelled')) onDone(); };
  return (
    <Modal title={`Cancel ${d.code}`} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">The {d.orderCount} order(s) go back to the seller&apos;s unpaid balance.</p>
      <Field label="Reason"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Back</button><button className="btn-primary" disabled={busy || reason.trim().length < 3} onClick={go}>Cancel payout</button></div>
    </Modal>
  );
}

/** Commission on each shipped order. */
export function CommissionList({ admin }: { admin: boolean }) {
  const [payout, setPayout] = useState('');
  const [sellerId, setSeller] = useState('');
  const [search, setSearch] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const s = useDebounced(search);
  const sellers = useLoad<any[]>(() => (admin ? api('/api/sellers/options') : Promise.resolve([])), [admin]);
  const { sort, toggle } = useSort();
  const list = useLoad<any>(() => api(`/api/commission/orders${qs({ payout, sellerId, search: s, from, to, sort, page, pageSize: 25 })}`), [payout, sellerId, s, from, to, page, sort]);
  const d = list.data;
  const reset = () => { setPayout(''); setSeller(''); setSearch(''); setFrom(''); setTo(''); setPage(1); };
  return (
    <>
      <PageHeader title="Commission per order" subtitle="For each shipped order: the items sold, the commission kept by 24Dokan (fixed when the order was made) and what the seller gets." />
      {d && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3"><Tile label="Items sold" value={money(d.totals.grossMinor)} /><Tile label="Commission" value={money(d.totals.commissionMinor)} /><Tile label="Seller gets" value={money(d.totals.netMinor)} /></div>}
      <ListLayout onReset={reset} panel={<>
        <PanelField label="Order number or reference"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Payout"><select className="input" value={payout} onChange={(e) => { setPayout(e.target.value); setPage(1); }}><option value="">Any</option><option value="unsettled">Not in a payout yet</option><option value="pending">In a payout to be paid</option><option value="paid">Paid</option></select></PanelField>
        {admin && <PanelField label="Seller"><select className="input" value={sellerId} onChange={(e) => { setSeller(e.target.value); setPage(1); }}><option value="">All</option>{sellers.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></PanelField>}
        <PanelField label="Shipped from"><input type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="To"><input type="date" className="input" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></PanelField>
      </>}>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        {d && <PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
        <Table sort={sort} onSort={(f) => { toggle(f); setPage(1); }} head={[{ label: 'Order', sort: 'number' }, ...(admin ? [{ label: 'Seller', sort: 'seller' }] : []), { label: 'Shipped', sort: 'shipped' }, { label: 'Items', sort: 'items' }, 'Rate', { label: 'Commission', sort: 'commission' }, 'Seller gets', 'Payout']} empty={d && !d.rows.length ? 'No shipped orders match.' : undefined}>
          {d?.rows.map((o: any) => (
            <tr key={o.id}>
              <td className="px-4 py-3"><Link className="font-medium text-brand" href={`${admin ? '/admin' : '/seller'}/orders/${o.id}`}>{orderNo(o.number)}</Link><div className="text-xs text-slate-500">{SOURCE_LABEL[o.source]}{o.externalRef ? ` · ${o.externalRef}` : ''}</div></td>
              {admin && <td className="px-4 py-3">{o.seller}</td>}
              <td className="px-4 py-3">{day(o.shippedAt)}</td><td className="px-4 py-3">{money(o.itemsMinor, o.currency)}</td>
              <td className="px-4 py-3">{o.ratePercent === null ? 'Mixed' : `${o.ratePercent}%`}</td>
              <td className="px-4 py-3">{money(o.commissionMinor, o.currency)}</td><td className="px-4 py-3 font-semibold">{money(o.netMinor, o.currency)}</td>
              <td className="px-4 py-3">{o.settlement ? <Link className="text-brand" href={`${admin ? '/admin/settlements' : '/seller/earnings'}/${o.settlement.id}`}>{o.settlement.code}</Link> : <span className="text-slate-400">Not yet</span>}</td>
            </tr>
          ))}
        </Table>
      </ListLayout>
    </>
  );
}
