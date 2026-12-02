'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { ListLayout, PagerBar, PanelField, Table, qs, useDebounced } from '@/components/inventory';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';

export default function Affiliates() {
  const { can } = useAuth();
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const s = useDebounced(search);
  const list = useLoad<any>(() => api(`/api/affiliates${qs({ status, search: s, page, pageSize: 25 })}`), [status, s, page]);
  const d = list.data;
  return (
    <>
      <PageHeader title="Affiliates" subtitle="Partners who send shoppers and earn a share of the orders they bring." actions={can('affiliates.manage') ? <button className="btn-primary" onClick={() => setAdding(true)}>Add affiliate</button> : undefined} />
      <ListLayout onReset={() => { setStatus(''); setSearch(''); setPage(1); }} panel={<>
        <PanelField label="Name, email or code"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Status"><select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option><option value="ACTIVE">Active</option><option value="PENDING">Waiting for approval</option><option value="SUSPENDED">Suspended</option></select></PanelField>
      </>}>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        {d && <PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
        <Table head={['Affiliate', 'Code', 'Rate', 'Orders', 'To approve', 'To pay', 'Paid', 'Status']} empty={d && !d.rows.length ? 'No affiliates.' : undefined}>
          {d?.rows.map((a: any) => (
            <tr key={a.id}>
              <td className="px-4 py-3"><Link className="font-medium text-brand" href={`/admin/affiliates/${a.id}`}>{a.name}</Link><div className="text-xs text-slate-500">{a.email}</div></td>
              <td className="px-4 py-3 font-mono text-xs">{a.code}</td><td className="px-4 py-3">{a.commissionPercent}%</td><td className="px-4 py-3">{a.referralCount}</td>
              <td className="px-4 py-3">{money(a.pendingMinor)}</td><td className="px-4 py-3">{money(a.approvedMinor)}</td><td className="px-4 py-3">{money(a.paidMinor)}</td>
              <td className="px-4 py-3">{a.status === 'ACTIVE' ? <Badge tone="green">Active</Badge> : a.status === 'PENDING' ? <Badge tone="amber">Waiting</Badge> : <Badge tone="red">Suspended</Badge>}</td>
            </tr>
          ))}
        </Table>
      </ListLayout>
      {adding && <AddAffiliate onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} />}
    </>
  );
}

function AddAffiliate({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: '', email: '', percent: '5', payout: '' });
  const pct = Number(f.percent);
  const ok = f.name.trim().length >= 2 && /\S+@\S+\.\S+/.test(f.email) && Number.isFinite(pct) && pct >= 0 && pct <= 50;
  const go = async () => { if (await run(() => api('/api/affiliates', { method: 'POST', body: { name: f.name.trim(), email: f.email.trim(), commissionPercent: pct, ...(f.payout.trim() ? { payoutDetails: f.payout.trim() } : {}) } }), 'Affiliate added')) onDone(); };
  return (
    <Modal title="Add affiliate" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <Field label="Commission (%)" hint="Share of the items value of each order. Up to 50."><input className="input" inputMode="decimal" value={f.percent} onChange={(e) => setF({ ...f, percent: e.target.value })} /></Field>
        <Field label="Where to pay them"><input className="input" value={f.payout} onChange={(e) => setF({ ...f, payout: e.target.value })} /></Field>
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !ok} onClick={go}>Add affiliate</button></div>
    </Modal>
  );
}
