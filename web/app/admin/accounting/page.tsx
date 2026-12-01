'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { Table, useDebounced } from '@/components/inventory';
import { Tile } from '@/components/accounting';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';

const today = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

export default function Balances() {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const s = useDebounced(search);
  const [pay, setPay] = useState<any>(null);
  const list = useLoad<any>(() => api(`/api/accounting/balances${s ? `?search=${encodeURIComponent(s)}` : ''}`), [s]);
  const d = list.data;
  return (
    <>
      <PageHeader title="Seller balances" subtitle="What each seller is owed: shipped orders not yet in a payout, less commission." />
      {d && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Owed, not in a payout" value={money(d.totals.unsettledNetMinor)} /><Tile label="Payouts waiting to be paid" value={money(d.totals.pendingNetMinor)} />
        <Tile label="Paid to sellers" value={money(d.totals.paidNetMinor)} /><Tile label="Commission earned" value={money(d.totals.commissionEarnedMinor)} />
      </div>}
      <Card>
        <input className="input mb-4 max-w-xs" placeholder="Search seller" value={search} onChange={(e) => setSearch(e.target.value)} />
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        <Table head={['Seller', 'Unpaid orders', 'Items', 'Commission', 'Owed', 'In a payout', 'Paid so far', 'Last paid', '']} empty={d && !d.rows.length ? 'No sellers.' : undefined}>
          {d?.rows.map((r: any) => (
            <tr key={r.sellerId}>
              <td className="px-4 py-3 font-medium">{r.seller}{r.sellerStatus === 'SUSPENDED' && <> <Badge tone="red">Suspended</Badge></>}</td>
              <td className="px-4 py-3">{r.unsettledOrders}</td><td className="px-4 py-3">{money(r.unsettledGrossMinor)}</td><td className="px-4 py-3">{money(r.unsettledCommissionMinor)}</td>
              <td className="px-4 py-3 font-semibold">{money(r.unsettledNetMinor)}</td><td className="px-4 py-3">{money(r.pendingNetMinor)}</td><td className="px-4 py-3">{money(r.paidNetMinor)}</td>
              <td className="px-4 py-3">{r.lastPaidAt ? new Date(r.lastPaidAt).toLocaleDateString('en-MY', { dateStyle: 'medium' }) : '-'}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <Link className="btn-secondary btn-sm mr-2" href={`/admin/settlements?sellerId=${r.sellerId}`}>Payouts</Link>
                {can('accounting.manage') && <button className="btn-primary btn-sm" disabled={!r.unsettledOrders} onClick={() => setPay(r)}>Create payout</button>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {pay && <CreatePayout row={pay} onClose={() => setPay(null)} onDone={() => { setPay(null); list.reload(); }} />}
    </>
  );
}

function CreatePayout({ row, onClose, onDone }: { row: any; onClose: () => void; onDone: () => void }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [upTo, setUpTo] = useState(today());
  const [note, setNote] = useState('');
  const pv = useLoad<any>(() => api(`/api/accounting/preview?sellerId=${row.sellerId}&upTo=${upTo}`), [upTo]);
  const go = async () => {
    const r = await run(() => api<any>('/api/settlements', { method: 'POST', body: { sellerId: row.sellerId, upTo, ...(note.trim() ? { note: note.trim() } : {}) } }), 'Payout created');
    if (r?.id) { onDone(); router.push(`/admin/settlements/${r.id}`); }
  };
  const p = pv.data;
  return (
    <Modal title={`Create payout for ${row.seller}`} onClose={onClose}>
      <Field label="Include orders shipped up to and including" hint="Orders already in a payout are never included twice."><input type="date" className="input" value={upTo} max={today()} onChange={(e) => setUpTo(e.target.value)} /></Field>
      <div className="my-4 rounded-md bg-slate-50 p-3 text-sm">
        {!p ? 'Working it out…' : p.orderCount === 0 ? 'No unpaid shipped orders up to that day.' : <>
          <div>{p.orderCount} order(s) · items {money(p.grossMinor)}</div><div>Commission {money(p.commissionMinor)}</div><div className="font-semibold">Seller gets {money(p.netMinor)}</div></>}
      </div>
      <Field label="Note (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !p?.orderCount} onClick={go}>Create payout</button></div>
    </Modal>
  );
}
