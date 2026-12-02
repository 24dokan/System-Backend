'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { PagerBar, Table, qs } from '@/components/inventory';
import { Tile } from '@/components/accounting';
import { useAuth } from '@/lib/auth';
import { date, money } from '@/lib/format';

const REF: Record<string, [string, string]> = { PENDING: ['amber', 'To approve'], APPROVED: ['blue', 'To pay'], PAID: ['green', 'Paid'], REJECTED: ['gray', 'Rejected'] };

export default function AffiliatePage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const manage = can('affiliates.manage');
  const a = useLoad<any>(() => api(`/api/affiliates/${id}`), [id]);
  const [page, setPage] = useState(1);
  const refs = useLoad<any>(() => api(`/api/affiliate-referrals${qs({ affiliateId: id, page, pageSize: 25 })}`), [id, page]);
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [paying, setPaying] = useState<any>(null);
  if (a.error) return <div className="rounded bg-red-50 p-3 text-sm text-red-700">{a.error}</div>;
  if (!a.data) return <Spinner />;
  const d = a.data, r = refs.data;
  const act = async (x: any, what: 'approve' | 'reject') => { if (await run(() => api(`/api/affiliate-referrals/${x.id}/${what}`, { method: 'POST' }), what === 'approve' ? 'Approved' : 'Rejected')) refs.reload(); };
  const setStatus = async (status: string) => { if (await run(() => api(`/api/affiliates/${id}`, { method: 'PATCH', body: { status } }), 'Updated')) a.reload(); };
  return (
    <>
      <PageHeader title={d.name} subtitle={`${d.email} · code ${d.code} · ${d.commissionPercent}% of items value`}
        actions={<>{d.status === 'ACTIVE' ? <Badge tone="green">Active</Badge> : d.status === 'PENDING' ? <Badge tone="amber">Waiting for approval</Badge> : <Badge tone="red">Suspended</Badge>}
          {manage && d.status !== 'ACTIVE' && <button className="btn-secondary" disabled={busy} onClick={() => setStatus('ACTIVE')}>Make active</button>}
          {manage && d.status === 'ACTIVE' && <button className="btn-secondary" disabled={busy} onClick={() => confirm('Suspend this affiliate? They stop earning on new referrals.') && setStatus('SUSPENDED')}>Suspend</button>}
          {manage && d.status === 'ACTIVE' && <button className="btn-primary" onClick={() => setAdding(true)}>Record an order</button>}</>} />
      {r && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3"><Tile label="To approve" value={money(r.totals.pendingMinor)} /><Tile label="Approved, to pay" value={money(r.totals.approvedMinor)} /><Tile label="Paid" value={money(r.totals.paidMinor)} /></div>}
      <Card title="Orders they brought">
        {d.payoutDetails && <p className="mb-3 text-sm text-slate-600">Pay to: {d.payoutDetails}</p>}
        {refs.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{refs.error}</div>}
        {r && <PagerBar page={r.page} pageSize={r.pageSize} total={r.total} onPage={setPage} />}
        <Table head={['Order', 'Items value', 'Rate', 'Commission', 'Status', 'Date', '']} empty={r && !r.rows.length ? 'No orders recorded yet.' : undefined}>
          {r?.rows.map((x: any) => (
            <tr key={x.id}>
              <td className="px-4 py-3"><Link className="font-medium text-brand" href={`/admin/orders?search=${x.orderNumber}`}>#{x.orderNumber}</Link></td>
              <td className="px-4 py-3">{money(x.orderMinor)}</td><td className="px-4 py-3">{x.percent}%</td><td className="px-4 py-3 font-semibold">{money(x.amountMinor)}</td>
              <td className="px-4 py-3"><Badge tone={REF[x.status][0]}>{REF[x.status][1]}</Badge>{x.paymentRef && <div className="font-mono text-xs text-slate-500">{x.paymentRef}</div>}</td>
              <td className="px-4 py-3">{date(x.paidAt ?? x.createdAt)}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">{manage && <>
                {x.status === 'PENDING' && <button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={() => act(x, 'approve')}>Approve</button>}
                {x.status === 'APPROVED' && <button className="btn-primary btn-sm mr-2" disabled={busy} onClick={() => setPaying(x)}>Mark paid</button>}
                {(x.status === 'PENDING' || x.status === 'APPROVED') && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => confirm(`Reject the commission on order #${x.orderNumber}?`) && act(x, 'reject')}>Reject</button>}</>}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {adding && <AddReferral id={id} onClose={() => setAdding(false)} onDone={() => { setAdding(false); refs.reload(); }} />}
      {paying && <PayModal x={paying} onClose={() => setPaying(null)} onDone={() => { setPaying(null); refs.reload(); }} />}
    </>
  );
}

function AddReferral({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [n, setN] = useState('');
  const num = Number(n.replace('#', ''));
  const go = async () => { if (await run(() => api(`/api/affiliates/${id}/referrals`, { method: 'POST', body: { orderNumber: num } }), 'Order recorded')) onDone(); };
  return (
    <Modal title="Record an order" onClose={onClose}>
      <Field label="Order number" hint="An order can earn affiliate commission only once. Cancelled orders cannot."><input className="input" placeholder="#10482" value={n} onChange={(e) => setN(e.target.value)} /></Field>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !Number.isInteger(num) || num < 1} onClick={go}>Record</button></div>
    </Modal>
  );
}
function PayModal({ x, onClose, onDone }: { x: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [reference, setRef] = useState('');
  const go = async () => { if (await run(() => api(`/api/affiliate-referrals/${x.id}/pay`, { method: 'POST', body: { reference: reference.trim() } }), 'Marked as paid')) onDone(); };
  return (
    <Modal title={`Pay ${money(x.amountMinor)}`} onClose={onClose}>
      <Field label="Bank transfer reference"><input className="input" value={reference} onChange={(e) => setRef(e.target.value)} /></Field>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || reference.trim().length < 3} onClick={go}>Mark as paid</button></div>
    </Modal>
  );
}
