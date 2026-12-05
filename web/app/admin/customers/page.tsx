'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { ListLayout, PagerBar, PanelField, Table, qs, useDebounced, useQuerySearch, useSort } from '@/components/inventory';
import { useAuth } from '@/lib/auth';
import { date } from '@/lib/format';

export default function Customers() {
  const { can } = useAuth();
  const [search, setSearch] = useState('');
  const [groupId, setGroup] = useState('');
  const [optIn, setOptIn] = useState('');
  const [active, setActive] = useState('');
  const [page, setPage] = useState(1);
  const [adding, setAdding] = useState(false);
  useQuerySearch(setSearch);
  const s = useDebounced(search);
  const { sort, toggle } = useSort();
  const groups = useLoad<any[]>(() => api('/api/customer-groups'));
  const list = useLoad<any>(() => api(`/api/customers${qs({ search: s, groupId, optIn, active, sort, page, pageSize: 25 })}`), [s, groupId, optIn, active, page, sort]);
  const d = list.data;
  const reset = () => { setSearch(''); setGroup(''); setOptIn(''); setActive(''); setPage(1); };
  const pick = (set: (v: string) => void) => (e: React.ChangeEvent<HTMLSelectElement>) => { set(e.target.value); setPage(1); };
  return (
    <>
      <PageHeader title="Customers" subtitle="People who shop on 24Dokan. Customers will sign themselves up once the storefront opens; until then you can add them here."
        actions={can('customers.manage') ? <button className="btn-primary" onClick={() => setAdding(true)}>Add customer</button> : undefined} />
      <ListLayout onReset={reset} panel={<>
        <PanelField label="Name, email or phone"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Group"><select className="input" value={groupId} onChange={pick(setGroup)}><option value="">All</option>{groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></PanelField>
        <PanelField label="Marketing emails"><select className="input" value={optIn} onChange={pick(setOptIn)}><option value="">Any</option><option value="yes">Agreed</option><option value="no">Not agreed</option></select></PanelField>
        <PanelField label="Account"><select className="input" value={active} onChange={pick(setActive)}><option value="">Any</option><option value="yes">Active</option><option value="no">Switched off</option></select></PanelField>
      </>}>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        {d && <PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
        <Table sort={sort} onSort={(f) => { toggle(f); setPage(1); }} head={[{ label: 'Customer', sort: 'name' }, { label: 'Group', sort: 'group' }, { label: 'City', sort: 'city' }, 'Marketing', { label: 'Joined', sort: 'joined' }, { label: 'Status', sort: 'status' }]} empty={d && !d.rows.length ? 'No customers match.' : undefined}>
          {d?.rows.map((c: any) => (
            <tr key={c.id}>
              <td className="px-4 py-3"><Link className="font-medium text-brand" href={`/admin/customers/${c.id}`}>{c.name}</Link><div className="text-xs text-slate-500">{c.email}</div></td>
              <td className="px-4 py-3">{c.group?.name ?? <span className="text-slate-400">None</span>}</td>
              <td className="px-4 py-3">{c.city ?? '-'}</td>
              <td className="px-4 py-3">{c.marketingOptIn ? <Badge tone="green">Agreed</Badge> : <Badge tone="gray">No</Badge>}</td>
              <td className="px-4 py-3">{date(c.createdAt)}</td>
              <td className="px-4 py-3">{c.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Switched off</Badge>}</td>
            </tr>
          ))}
        </Table>
      </ListLayout>
      {adding && <AddCustomer groups={groups.data ?? []} onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} />}
    </>
  );
}

function AddCustomer({ groups, onClose, onDone }: { groups: any[]; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [f, setF] = useState({ name: '', email: '', phone: '', city: '', groupId: '', marketingOptIn: false });
  const ok = f.name.trim() && /\S+@\S+\.\S+/.test(f.email);
  const go = async () => {
    const body: any = { name: f.name.trim(), email: f.email.trim(), marketingOptIn: f.marketingOptIn };
    for (const k of ['phone', 'city', 'groupId'] as const) if (f[k].trim()) body[k] = f[k].trim();
    if (await run(() => api('/api/customers', { method: 'POST', body }), 'Customer added')) onDone();
  };
  return (
    <Modal title="Add customer" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Email"><input type="email" className="input" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
          <Field label="City"><input className="input" value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
        </div>
        <Field label="Group"><select className="input" value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })}><option value="">No group</option>{groups.filter((g) => g.isActive).map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.marketingOptIn} onChange={(e) => setF({ ...f, marketingOptIn: e.target.checked })} /> Agreed to receive marketing emails</label>
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !ok} onClick={go}>Add customer</button></div>
    </Modal>
  );
}
