'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { useAuth } from '@/lib/auth';
import { flattenCategories, money } from '@/lib/format';

const KIND: Record<string, string> = { FEATURE: 'Product feature', OPTION: 'Option (Size, Colour…)', PRICE: 'Price range', STOCK: 'In stock' };

export default function Filters() {
  const { can } = useAuth();
  const manage = can('marketing.manage');
  const list = useLoad<any[]>(() => api('/api/filters'));
  const { busy, run } = useAction();
  const [adding, setAdding] = useState(false);
  const [preview, setPreview] = useState<any>(null);
  const patch = async (id: string, body: any, msg: string) => { if (await run(() => api(`/api/filters/${id}`, { method: 'PATCH', body }), msg)) list.reload(); };
  const del = async (f: any) => { if (confirm(`Delete the "${f.name}" filter?`) && (await run(() => api(`/api/filters/${f.id}`, { method: 'DELETE' }), 'Filter deleted'))) list.reload(); };
  return (
    <>
      <PageHeader title="Filters" subtitle="How shoppers narrow a category on the storefront. Choices come from the approved products." actions={manage ? <button className="btn-primary" onClick={() => setAdding(true)}>Add filter</button> : undefined} />
      <Card>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        <Table head={['Order', 'Filter', 'Based on', 'Where', 'Status', '']} empty={list.data && !list.data.length ? 'No filters yet.' : undefined}>
          {list.data?.map((f) => (
            <tr key={f.id}>
              <td className="px-4 py-3">{manage ? <input className="input w-16" type="number" min={0} defaultValue={f.position} onBlur={(e) => Number(e.target.value) !== f.position && patch(f.id, { position: Number(e.target.value) }, 'Order saved')} /> : f.position}</td>
              <td className="px-4 py-3 font-medium">{f.name}</td>
              <td className="px-4 py-3">{KIND[f.kind]}{f.featureName ? `: ${f.featureName}` : ''}{f.optionName ? `: ${f.optionName}` : ''}</td>
              <td className="px-4 py-3">{f.categoryName ?? 'Every category'}</td>
              <td className="px-4 py-3">{f.isActive ? <Badge tone="green">On</Badge> : <Badge tone="gray">Off</Badge>}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap">
                <button className="btn-secondary btn-sm mr-2" onClick={() => setPreview(f)}>Preview</button>
                {manage && <><button className="btn-secondary btn-sm mr-2" disabled={busy} onClick={() => patch(f.id, { isActive: !f.isActive }, f.isActive ? 'Filter switched off' : 'Filter switched on')}>{f.isActive ? 'Switch off' : 'Switch on'}</button>
                <button className="btn-secondary btn-sm" disabled={busy} onClick={() => del(f)}>Delete</button></>}
              </td>
            </tr>
          ))}
        </Table>
      </Card>
      {adding && <AddFilter onClose={() => setAdding(false)} onDone={() => { setAdding(false); list.reload(); }} />}
      {preview && <Preview f={preview} onClose={() => setPreview(null)} />}
    </>
  );
}

function Preview({ f, onClose }: { f: any; onClose: () => void }) {
  const v = useLoad<any>(() => api(`/api/filters/${f.id}/values`), [f.id]);
  return (
    <Modal title={`What shoppers see: ${f.name}`} onClose={onClose}>
      {v.error && <div className="rounded bg-red-50 p-3 text-sm text-red-700">{v.error}</div>}
      {!v.data ? !v.error && <Spinner /> : v.data.bands ? (
        v.data.bands.length ? <ul className="space-y-1 text-sm">{v.data.bands.map((b: any) => <li key={b.fromMinor} className="flex justify-between"><span>{money(b.fromMinor)} to {money(b.toMinor)}</span><span className="text-slate-500">{b.products} product(s)</span></li>)}</ul> : <p className="text-sm text-slate-500">No approved products yet.</p>
      ) : v.data.choices.length ? <ul className="space-y-1 text-sm">{v.data.choices.map((c: any) => <li key={c.value} className="flex justify-between"><span>{c.value}</span><span className="text-slate-500">{c.products} product(s)</span></li>)}</ul> : <p className="text-sm text-slate-500">No approved products have a value for this yet.</p>}
    </Modal>
  );
}

function AddFilter({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const features = useLoad<any[]>(() => api('/api/features'));
  const cats = useLoad<any[]>(() => api('/api/categories'));
  const [f, setF] = useState({ name: '', kind: 'FEATURE', featureId: '', optionName: '', categoryId: '' });
  const ok = f.name.trim().length >= 2 && (f.kind !== 'FEATURE' || f.featureId) && (f.kind !== 'OPTION' || f.optionName.trim());
  const go = async () => {
    const body: any = { name: f.name.trim(), kind: f.kind };
    if (f.kind === 'FEATURE') body.featureId = f.featureId;
    if (f.kind === 'OPTION') body.optionName = f.optionName.trim();
    if (f.categoryId) body.categoryId = f.categoryId;
    if (await run(() => api('/api/filters', { method: 'POST', body }), 'Filter added')) onDone();
  };
  return (
    <Modal title="Add filter" onClose={onClose}>
      <div className="space-y-3">
        <Field label="Name shoppers see"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Based on"><select className="input" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {f.kind === 'FEATURE' && <Field label="Feature"><select className="input" value={f.featureId} onChange={(e) => setF({ ...f, featureId: e.target.value })}><option value="">Choose…</option>{features.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
        {f.kind === 'OPTION' && <Field label="Option name" hint="For example Colour or Size."><input className="input" value={f.optionName} onChange={(e) => setF({ ...f, optionName: e.target.value })} /></Field>}
        <Field label="Show in"><select className="input" value={f.categoryId} onChange={(e) => setF({ ...f, categoryId: e.target.value })}><option value="">Every category</option>{flattenCategories(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{'— '.repeat(c.depth)}{c.label}</option>)}</select></Field>
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || !ok} onClick={go}>Add filter</button></div>
    </Modal>
  );
}
