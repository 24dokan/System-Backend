'use client';
import { ReactNode, useState } from 'react';
import { api } from '@/lib/api';
import { date, money } from '@/lib/format';
import { Card, Empty, Field, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import Thumb from '@/components/Thumb';

type Target = { kind: 'product' | 'revision'; id: string; name: string };

const variationOf = (s: any) => [...(s.values ?? [])].sort((x: any, y: any) => x.optionValue.option.position - y.optionValue.option.position).map((v: any) => v.optionValue.value).join(' / ');

/** Everything the reviewer should check: photos, description, options, every variation and price, features. */
function ProductDetail({ p }: { p: any }) {
  return (
    <div className="mt-3 space-y-4 border-t border-slate-100 pt-3 text-sm">
      {p.media?.length > 0 ? <div className="flex flex-wrap gap-2">{p.media.map((m: any) => m.media?.kind === 'IMAGE' ? <Thumb key={m.mediaId} mediaId={m.mediaId} size={72} /> : <span key={m.mediaId} className="grid h-[72px] w-[72px] place-items-center rounded-md bg-slate-100 text-xs text-slate-500">{m.media?.kind}</span>)}</div>
        : <div className="rounded-md bg-amber-50 p-2 text-amber-800">No photos uploaded.</div>}
      <div><div className="text-xs font-semibold uppercase text-slate-500">Category</div>{p.category?.name}</div>
      <div><div className="text-xs font-semibold uppercase text-slate-500">Description</div>{p.description ? <p className="whitespace-pre-line text-slate-700">{p.description}</p> : <span className="text-amber-700">No description.</span>}</div>
      {p.options?.length > 0 && <div><div className="text-xs font-semibold uppercase text-slate-500">Options</div>
        {p.options.map((o: any) => <div key={o.id}><b>{o.name}:</b> {o.values.map((v: any) => v.value).join(', ')}</div>)}</div>}
      {p.features?.length > 0 && <div><div className="text-xs font-semibold uppercase text-slate-500">Features</div>
        {p.features.map((f: any) => <div key={f.featureId}>{f.feature?.label ?? f.featureId}{f.value ? `: ${f.value}` : ''}</div>)}</div>}
      <div><div className="text-xs font-semibold uppercase text-slate-500">Variations ({p.skus.length})</div>
        <table className="tbl mt-1"><thead><tr><th>SKU</th><th>Variation</th><th>Price</th><th>Active</th></tr></thead>
          <tbody>{p.skus.map((s: any) => <tr key={s.id}><td className="font-mono text-xs">{s.code}</td><td>{variationOf(s) || '-'}</td><td>{money(s.priceMinor)}</td><td>{s.isActive ? 'Yes' : 'No'}</td></tr>)}</tbody></table></div>
    </div>
  );
}

function BySeller<T>({ items, sellerOf, render }: { items: T[]; sellerOf: (x: T) => { id: string; name: string }; render: (x: T) => ReactNode }) {
  const groups = new Map<string, { name: string; items: T[] }>();
  for (const it of items) { const s = sellerOf(it); groups.set(s.id, { name: s.name, items: [...(groups.get(s.id)?.items ?? []), it] }); }
  return <>{[...groups.entries()].map(([id, g]) => (
    <div key={id} className="mb-6"><div className="mb-2 flex items-center gap-2"><span className="font-semibold text-slate-800">{g.name}</span><span className="rounded-full bg-slate-200 px-2 text-xs text-slate-600">{g.items.length}</span></div>{g.items.map(render)}</div>
  ))}</>;
}

export default function Queue() {
  const { data, loading, reload } = useLoad(() => api('/api/approval/queue?pageSize=100'));
  const { busy, run } = useAction();
  const [rejecting, setRejecting] = useState<Target | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [seller, setSeller] = useState('');

  const approve = async (t: Target) => {
    const url = t.kind === 'product' ? `/api/approval/products/${t.id}/approve` : `/api/approval/revisions/${t.id}/approve`;
    if (await run(() => api(url, { method: 'POST' }), 'Approved')) reload();
  };
  if (loading || !data) return <Spinner />;
  const sellers = new Map<string, string>();
  data.products.forEach((p: any) => sellers.set(p.seller.id, p.seller.name));
  data.revisions.forEach((r: any) => sellers.set(r.product.seller.id, r.product.seller.name));
  const products = data.products.filter((p: any) => !seller || p.seller.id === seller);
  const revisions = data.revisions.filter((r: any) => !seller || r.product.seller.id === seller);

  return (
    <>
      <PageHeader title="Review queue" subtitle="Grouped by store, oldest first. Open a product to check everything before you decide. Rejecting needs a reason the seller can read." />
      <select className="input mb-4 max-w-xs" value={seller} onChange={(e) => setSeller(e.target.value)}>
        <option value="">All stores</option>{[...sellers.entries()].map(([id, n]) => <option key={id} value={id}>{n}</option>)}
      </select>
      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">New products ({products.length})</h2>
      {!products.length ? <Card className="mb-8"><Empty>No new products waiting.</Empty></Card> : (
        <BySeller items={products} sellerOf={(p: any) => p.seller} render={(p: any) => (
          <Card key={p.id} className="mb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3"><Thumb mediaId={p.media?.[0]?.mediaId} size={56} />
                <div><div className="text-lg font-semibold">{p.name}</div><div className="text-sm text-slate-500">{p.category.name} · {p.skus.length} variation(s) · submitted {date(p.updatedAt)}</div>
                  <button className="mt-1 text-sm text-brand hover:underline" onClick={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))}>{open[p.id] ? 'Hide details' : 'Check all details'}</button></div></div>
              <div className="flex gap-2">
                <button className="btn-secondary" onClick={() => setRejecting({ kind: 'product', id: p.id, name: p.name })}>Reject</button>
                <button className="btn-primary" disabled={busy} onClick={() => approve({ kind: 'product', id: p.id, name: p.name })}>Approve</button>
              </div>
            </div>
            {open[p.id] && <ProductDetail p={p} />}
          </Card>
        )} />
      )}

      <h2 className="mb-2 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">Changes to approved products ({revisions.length})</h2>
      {!revisions.length ? <Card><Empty>No changes waiting.</Empty></Card> : (
        <BySeller items={revisions} sellerOf={(r: any) => r.product.seller} render={(r: any) => {
          const c = r.changes;
          const code = (id: string) => r.product.skus.find((s: any) => s.id === id)?.code ?? id;
          return (
            <Card key={r.id} className="mb-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="flex items-start gap-3"><Thumb mediaId={r.product.media?.[0]?.mediaId} size={56} />
                  <div><div className="text-lg font-semibold">{r.product.name}</div><div className="text-sm text-slate-500">proposed {date(r.createdAt)}</div>
                    <button className="mt-1 text-sm text-brand hover:underline" onClick={() => setOpen((o) => ({ ...o, [r.id]: !o[r.id] }))}>{open[r.id] ? 'Hide current product' : 'See the current product'}</button></div></div>
                <div className="flex gap-2">
                  <button className="btn-secondary" onClick={() => setRejecting({ kind: 'revision', id: r.id, name: r.product.name })}>Reject</button>
                  <button className="btn-primary" disabled={busy} onClick={() => approve({ kind: 'revision', id: r.id, name: r.product.name })}>Approve</button>
                </div>
              </div>
              <ul className="mt-3 space-y-1 text-sm">
                {c.name && <li>Name: <s className="text-slate-400">{r.product.name}</s> → <b>{c.name}</b></li>}
                {c.description !== undefined && <li>Description changed to: <span className="whitespace-pre-line text-slate-700">{c.description || '(empty)'}</span></li>}
                {c.categoryId && <li>Category changed</li>}
                {c.skus?.map((s: any) => {
                  const old = r.product.skus.find((x: any) => x.id === s.skuId);
                  return <li key={s.skuId}><span className="font-mono text-xs">{code(s.skuId)}</span>: {s.priceMinor !== undefined && <>price <s className="text-slate-400">{money(old?.priceMinor)}</s> → <b>{money(s.priceMinor)}</b></>}{s.isActive !== undefined && ` active: ${s.isActive}`}</li>;
                })}
              </ul>
              {open[r.id] && <ProductDetail p={r.product} />}
            </Card>
          );
        }} />
      )}
      {rejecting && <Reject target={rejecting} onClose={() => setRejecting(null)} onDone={() => { setRejecting(null); reload(); }} />}
    </>
  );
}

function Reject({ target, onClose, onDone }: { target: Target; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const [reason, setReason] = useState('');
  const send = async () => {
    const url = target.kind === 'product' ? `/api/approval/products/${target.id}/reject` : `/api/approval/revisions/${target.id}/reject`;
    if (await run(() => api(url, { body: { reason } }), 'Rejected')) onDone();
  };
  return (
    <Modal title={`Reject: ${target.name}`} onClose={onClose}>
      <Field label="Reason (shown to the seller)"><textarea className="input min-h-28" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
      <div className="mt-4 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-danger" disabled={busy || reason.trim().length < 3} onClick={send}>Reject</button></div>
    </Modal>
  );
}
