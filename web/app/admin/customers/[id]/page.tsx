'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { useAuth } from '@/lib/auth';
import { date, money } from '@/lib/format';

export default function CustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const c = useLoad<any>(() => api(`/api/customers/${id}`), [id]);
  const groups = useLoad<any[]>(() => api('/api/customer-groups'));
  const { busy, run } = useAction();
  const [f, setF] = useState<any>(null);
  useEffect(() => { if (c.data) setF({ name: c.data.name, phone: c.data.phone ?? '', city: c.data.city ?? '', groupId: c.data.groupId ?? '', marketingOptIn: c.data.marketingOptIn, isActive: c.data.isActive, notes: c.data.notes ?? '' }); }, [c.data]);
  if (c.error) return <div className="rounded bg-red-50 p-3 text-sm text-red-700">{c.error}</div>;
  if (!c.data || !f) return <Spinner />;
  const d = c.data;
  const manage = can('customers.manage');
  const save = async () => {
    const body = { name: f.name.trim(), phone: f.phone.trim() || undefined, city: f.city.trim() || undefined, groupId: f.groupId || null, marketingOptIn: f.marketingOptIn, isActive: f.isActive, notes: f.notes.trim() || undefined };
    if (await run(() => api(`/api/customers/${id}`, { method: 'PATCH', body }), 'Saved')) c.reload();
  };
  return (
    <>
      <PageHeader title={d.name} subtitle={d.email} actions={<>{d.isActive ? <Badge tone="green">Active</Badge> : <Badge tone="gray">Switched off</Badge>}{d.newsletter === 'SUBSCRIBED' && <Badge tone="blue">On the newsletter</Badge>}</>} />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Details" className="lg:col-span-1">
          <div className="space-y-3">
            <Field label="Name"><input className="input" disabled={!manage} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
            <Field label="Phone"><input className="input" disabled={!manage} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
            <Field label="City"><input className="input" disabled={!manage} value={f.city} onChange={(e) => setF({ ...f, city: e.target.value })} /></Field>
            <Field label="Group"><select className="input" disabled={!manage} value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })}><option value="">No group</option>{groups.data?.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select></Field>
            <Field label="Notes"><textarea className="input" rows={3} disabled={!manage} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!manage} checked={f.marketingOptIn} onChange={(e) => setF({ ...f, marketingOptIn: e.target.checked })} /> Agreed to marketing emails</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" disabled={!manage} checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> Account is active</label>
            {manage && <button className="btn-primary" disabled={busy || !f.name.trim()} onClick={save}>Save</button>}
            <p className="text-xs text-slate-500">Joined {date(d.createdAt)}{d.lastSeenAt ? ` · last seen ${date(d.lastSeenAt)}` : ''}</p>
          </div>
        </Card>
        <Card title="Baskets" className="lg:col-span-2">
          <Table head={['Last changed', 'Items', 'Value', 'Status', '']} empty={!d.carts.length ? 'No baskets yet.' : undefined}>
            {d.carts.map((k: any) => (
              <tr key={k.id}>
                <td className="px-4 py-3">{date(k.updatedAt)}</td><td className="px-4 py-3">{k.itemCount}</td><td className="px-4 py-3">{money(k.valueMinor)}</td>
                <td className="px-4 py-3">{k.status === 'CONVERTED' ? <Badge tone="green">Bought</Badge> : <Badge tone="amber">Open</Badge>}</td>
                <td className="px-4 py-3 text-right"><Link className="text-brand" href={`/admin/abandoned-carts?cart=${k.id}`}>View</Link></td>
              </tr>
            ))}
          </Table>
        </Card>
      </div>
    </>
  );
}
