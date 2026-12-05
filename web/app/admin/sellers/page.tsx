'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { Badge, Empty, Field, Modal, PageHeader, Spinner, StatusBadge, useAction, useLoad } from '@/components/ui';
import { ListLayout, PanelField, Table, useSort } from '@/components/inventory';
import { startWorkingAs } from '@/components/WorkAs';
import { useAuth } from '@/lib/auth';
import { useRouter } from 'next/navigation';

export default function Sellers() {
  const router = useRouter();
  const { can } = useAuth();
  const { sort, toggle } = useSort();
  const [status, setStatus] = useState('');
  const { data, loading, reload } = useLoad(() => api(`/api/sellers${status ? `?status=${status}` : ''}`), [status]);
  const { busy, run } = useAction();
  const [search, setSearch] = useState('');
  const [declining, setDeclining] = useState<any | null>(null);
  const approve = async (id: string) => { if (await run(() => api(`/api/sellers/${id}/approve`, { method: 'POST' }), 'Seller approved')) reload(); };
  const [field, dir] = sort.split(':');
  const key = (s: any) => (field === 'name' ? s.name.toLowerCase() : field === 'status' ? s.status : field === 'profile' ? (s.profile?.completedAt ? 1 : 0) : s.createdAt);
  const shown = (data ?? []).filter((s: any) => !search.trim() || `${s.name} ${s.slug}`.toLowerCase().includes(search.trim().toLowerCase()))
    .sort((a: any, b: any) => (field ? (key(a) < key(b) ? -1 : key(a) > key(b) ? 1 : 0) * (dir === 'asc' ? 1 : -1) : 0));
  return (
    <>
      <PageHeader title="Sellers" subtitle="A brand and a seller are the same thing" />
      <ListLayout onReset={() => { setSearch(''); setStatus(''); }} panel={<>
        <PanelField label="Seller name"><input className="input" value={search} onChange={(e) => setSearch(e.target.value)} /></PanelField>
        <PanelField label="Status"><select className="input" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All</option><option value="PENDING">Pending</option><option value="APPROVED">Approved</option><option value="SUSPENDED">Suspended</option></select></PanelField>
      </>}>
        <div className="-mx-5 -mb-5">
        {loading || !data ? <Spinner /> : !shown.length ? <Empty>No sellers.</Empty> : (
          <Table sort={sort} onSort={toggle} head={[{ label: 'Brand', sort: 'name' }, { label: 'Status', sort: 'status' }, { label: 'Profile', sort: 'profile' }, { label: 'Registered', sort: 'created' }, '']}>
              {shown.map((s: any) => (
                <tr key={s.id}>
                  <td className="px-4 py-3"><div className="font-medium">{s.name}</div><div className="text-xs text-slate-400">{s.slug}</div></td>
                  <td className="px-4 py-3"><StatusBadge status={s.status} /></td>
                  <td className="px-4 py-3">{s.profile?.completedAt ? <Badge tone="green">Complete</Badge> : <Badge>{s.status === 'APPROVED' ? 'Incomplete' : 'Not started'}</Badge>}</td>
                  <td className="px-4 py-3 text-slate-500">{date(s.createdAt)}</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    <Link className="btn-secondary btn-sm mr-2" href={`/admin/sellers/${s.id}`}>Profile</Link>
                    {s.status === 'APPROVED' && can('sellers.act_as') && <button className="btn-secondary btn-sm mr-2" title="Open their seller portal and work as them" onClick={() => startWorkingAs(router, s)}>Work as seller</button>}
                    {s.status !== 'APPROVED' && <button className="btn-primary btn-sm mr-2" disabled={busy} onClick={() => approve(s.id)}>Approve</button>}
                    {s.status !== 'SUSPENDED' && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => setDeclining(s)}>{s.status === 'PENDING' ? 'Decline' : 'Suspend'}</button>}
                  </td>
                </tr>
              ))}
          </Table>
        )}
      </div>
      </ListLayout>
      {declining && <Decline seller={declining} onClose={() => setDeclining(null)} onDone={() => { setDeclining(null); reload(); }} />}
    </>
  );
}

function Decline({ seller, onClose, onDone }: { seller: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [reason, setReason] = useState('');
  const word = seller.status === 'PENDING' ? 'Decline' : 'Suspend';
  return (
    <Modal title={`${word} ${seller.name}`} onClose={onClose}>
      <div className="space-y-4">
        <Field label="Reason (shown to the seller)" hint="Say what they need to change so they can fix it."><textarea className="input min-h-[90px]" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
        <div className="flex gap-2"><button className="btn-danger" disabled={busy || reason.trim().length < 3} onClick={async () => { if (await run(() => api(`/api/sellers/${seller.id}/suspend`, { method: 'POST', body: { reason } }), `${word === 'Decline' ? 'Declined' : 'Suspended'}`)) onDone(); }}>{word}</button><button className="btn-secondary" onClick={onClose}>Cancel</button></div>
      </div>
    </Modal>
  );
}
