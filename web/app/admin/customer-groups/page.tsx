'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, PageHeader, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { useAuth } from '@/lib/auth';

export default function Groups() {
  const { can } = useAuth();
  const manage = can('customers.manage');
  const list = useLoad<any[]>(() => api('/api/customer-groups'));
  const { busy, run } = useAction();
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [edit, setEdit] = useState<Record<string, { name: string; description: string }>>({});
  const add = async () => { if (await run(() => api('/api/customer-groups', { method: 'POST', body: { name: name.trim(), ...(description.trim() ? { description: description.trim() } : {}) } }), 'Group added')) { setName(''); setDescription(''); list.reload(); } };
  const patch = async (id: string, body: any, msg: string) => { if (await run(() => api(`/api/customer-groups/${id}`, { method: 'PATCH', body }), msg)) { setEdit((p) => { const n = { ...p }; delete n[id]; return n; }); list.reload(); } };
  const del = async (g: any) => { if (confirm(`Delete "${g.name}"? Its ${g.customerCount} customer(s) stay, without a group.`) && (await run(() => api(`/api/customer-groups/${g.id}`, { method: 'DELETE' }), 'Group deleted'))) list.reload(); };
  return (
    <>
      <PageHeader title="Customer groups" subtitle="Sets of customers such as VIP or Wholesale. Newsletters can be sent to one group." />
      {manage && <Card title="Add a group">
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className="input max-w-xs" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} />
          <input className="input max-w-md" placeholder="What is it for? (optional)" value={description} onChange={(e) => setDescription(e.target.value)} />
          <button className="btn-primary" disabled={busy || name.trim().length < 2}>Add</button>
        </form>
      </Card>}
      <Card className="mt-4">
        <Table head={['Group', 'Description', 'Customers', 'Status', '']} empty={list.data && !list.data.length ? 'No groups yet.' : undefined}>
          {list.data?.map((g) => {
            const e = edit[g.id];
            return (
              <tr key={g.id}>
                <td className="px-4 py-3"><input className="input max-w-[200px]" disabled={!manage} value={e?.name ?? g.name} onChange={(ev) => setEdit((p) => ({ ...p, [g.id]: { name: ev.target.value, description: p[g.id]?.description ?? g.description ?? '' } }))} /></td>
                <td className="px-4 py-3"><input className="input" disabled={!manage} value={e?.description ?? g.description ?? ''} onChange={(ev) => setEdit((p) => ({ ...p, [g.id]: { name: p[g.id]?.name ?? g.name, description: ev.target.value } }))} /></td>
                <td className="px-4 py-3">{g.customerCount}</td>
                <td className="px-4 py-3">{g.isActive ? <Badge tone="green">On</Badge> : <Badge tone="gray">Off</Badge>}</td>
                <td className="px-4 py-3 text-right whitespace-nowrap">{manage && <>
                  {e && e.name.trim().length >= 2 && <button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={() => patch(g.id, { name: e.name.trim(), description: e.description.trim() }, 'Saved')}>Save</button>}
                  <button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={() => patch(g.id, { isActive: !g.isActive }, g.isActive ? 'Group switched off' : 'Group switched on')}>{g.isActive ? 'Switch off' : 'Switch on'}</button>
                  <button className="btn-secondary btn-sm" disabled={busy} onClick={() => del(g)}>Delete</button></>}</td>
              </tr>
            );
          })}
        </Table>
      </Card>
    </>
  );
}
