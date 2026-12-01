'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Card, PageHeader, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';

export default function Features() {
  const list = useLoad<any[]>(() => api('/api/features'));
  const { busy, run } = useAction();
  const [name, setName] = useState('');
  const [edit, setEdit] = useState<Record<string, string>>({});
  const add = async () => { if (name.trim() && (await run(() => api('/api/features', { method: 'POST', body: { name: name.trim() } }), 'Feature added'))) { setName(''); list.reload(); } };
  const save = async (id: string) => { if (await run(() => api(`/api/features/${id}`, { method: 'PATCH', body: { name: edit[id].trim() } }), 'Renamed')) { setEdit((p) => { const n = { ...p }; delete n[id]; return n; }); list.reload(); } };
  const del = async (f: any) => { if (confirm(`Delete "${f.name}"?`) && (await run(() => api(`/api/features/${f.id}`, { method: 'DELETE' }), 'Deleted'))) list.reload(); };
  return (
    <>
      <PageHeader title="Features" subtitle="Product facts such as Material or Brand. Sellers fill these in on each product." />
      <Card title="Add a feature">
        <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input className="input max-w-sm" placeholder="e.g. Material" value={name} onChange={(e) => setName(e.target.value)} />
          <button className="btn-primary" disabled={busy || !name.trim()}>Add</button>
        </form>
      </Card>
      <Card className="mt-4">
        <Table head={['Feature', 'Products using it', '']} empty={list.data && !list.data.length ? 'No features yet.' : undefined}>
          {list.data?.map((f) => (
            <tr key={f.id}>
              <td className="px-4 py-3"><input className="input max-w-xs" value={edit[f.id] ?? f.name} onChange={(e) => setEdit((p) => ({ ...p, [f.id]: e.target.value }))} /></td>
              <td className="px-4 py-3">{f._count?.products ?? 0}</td>
              <td className="px-4 py-3 text-right">
                {edit[f.id] !== undefined && edit[f.id].trim() && edit[f.id] !== f.name && <button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={() => save(f.id)}>Save</button>}
                <button className="btn-secondary btn-sm" disabled={busy || (f._count?.products ?? 0) > 0} title={(f._count?.products ?? 0) > 0 ? 'In use' : ''} onClick={() => del(f)}>Delete</button>
              </td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
