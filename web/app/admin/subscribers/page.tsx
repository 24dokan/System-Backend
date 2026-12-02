'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { ListLayout, PagerBar, PanelField, Table, qs, useDebounced } from '@/components/inventory';
import { useAuth } from '@/lib/auth';
import { date } from '@/lib/format';

export default function Subscribers() {
  const { can } = useAuth();
  const manage = can('marketing.manage');
  const [status, setStatus] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  const s = useDebounced(search);
  const list = useLoad<any>(() => api(`/api/subscribers${qs({ status, search: s, page, pageSize: 25 })}`), [status, s, page]);
  const { busy, run } = useAction();
  const d = list.data;
  const sync = async () => { const r = await run(() => api<any>('/api/subscribers/sync-customers', { method: 'POST' })); if (r) { alert(r.added ? `${r.added} customer(s) added to the list.` : 'Everyone who agreed is already on the list.'); list.reload(); } };
  const off = async (x: any) => { if (confirm(`Unsubscribe ${x.email}?`) && (await run(() => api(`/api/subscribers/${x.id}/unsubscribe`, { method: 'POST' }), 'Unsubscribed'))) list.reload(); };
  return (
    <>
      <PageHeader title="Subscribers" subtitle="Everyone on the newsletter list."
        actions={manage ? <><button className="btn-secondary" disabled={busy} onClick={sync}>Add customers who agreed</button><button className="btn-primary" onClick={() => setAdding(true)}>Add subscriber</button></> : undefined} />
      <ListLayout onReset={() => { setStatus(''); setSearch(''); setPage(1); }} panel={<>
        <PanelField label="Email or name"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Status"><select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All{d ? ` (${(d.counts.SUBSCRIBED ?? 0) + (d.counts.UNSUBSCRIBED ?? 0)})` : ''}</option><option value="SUBSCRIBED">Subscribed{d ? ` (${d.counts.SUBSCRIBED ?? 0})` : ''}</option><option value="UNSUBSCRIBED">Unsubscribed{d ? ` (${d.counts.UNSUBSCRIBED ?? 0})` : ''}</option></select></PanelField>
      </>}>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        {d && <PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
        <Table head={['Email', 'Name', 'Source', 'Since', 'Status', '']} empty={d && !d.rows.length ? 'Nobody on the list.' : undefined}>
          {d?.rows.map((x: any) => (
            <tr key={x.id}>
              <td className="px-4 py-3 font-medium">{x.email}</td><td className="px-4 py-3">{x.name ?? '-'}</td><td className="px-4 py-3">{x.source}</td><td className="px-4 py-3">{date(x.createdAt)}</td>
              <td className="px-4 py-3">{x.status === 'SUBSCRIBED' ? <Badge tone="green">Subscribed</Badge> : <Badge tone="gray">Left {x.unsubscribedAt ? date(x.unsubscribedAt) : ''}</Badge>}</td>
              <td className="px-4 py-3 text-right">{manage && x.status === 'SUBSCRIBED' && <button className="btn-secondary btn-sm" disabled={busy} onClick={() => off(x)}>Unsubscribe</button>}</td>
            </tr>
          ))}
        </Table>
      </ListLayout>
      {adding && <AddSub onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} />}
    </>
  );
}

function AddSub({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const go = async () => { if (await run(() => api('/api/subscribers', { method: 'POST', body: { email: email.trim(), ...(name.trim() ? { name: name.trim() } : {}) } }), 'Subscriber added')) onDone(); };
  return (
    <Modal title="Add subscriber" onClose={onClose}>
      <div className="space-y-3"><Field label="Email"><input type="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} /></Field><Field label="Name (optional)"><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></Field></div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !/\S+@\S+\.\S+/.test(email)} onClick={go}>Add</button></div>
    </Modal>
  );
}
