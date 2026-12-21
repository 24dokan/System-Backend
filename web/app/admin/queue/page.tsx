'use client';
/**
 * The review queue. It opens on the list of vendors waiting, with how many products and changes each has.
 * Clicking a vendor shows only their items, each of which can be opened in full before approving or rejecting.
 */
import { useState } from 'react';
import { api } from '@/lib/api';
import { date, money } from '@/lib/format';
import { Badge, Card, Empty, Field, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import Thumb from '@/components/Thumb';
import { ProductDetail } from '@/components/ProductDetail';

type Target = { kind: 'product' | 'revision'; id: string; name: string };

export default function Queue() {
  const { data, loading, reload } = useLoad<any>(() => api('/api/approval/queue?pageSize=100'));
  const { busy, run } = useAction();
  const [rejecting, setRejecting] = useState<Target | null>(null);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [seller, setSeller] = useState('');
  // What is ticked: "p:<id>" for a new product, "r:<id>" for a change to an approved one.
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [confirming, setConfirming] = useState<{ products: string[]; revisions: string[]; label: string } | null>(null);
  const [outcome, setOutcome] = useState<any>(null);
  const [bulkRejecting, setBulkRejecting] = useState<{ products: string[]; revisions: string[]; label: string } | null>(null);
  const toggle = (key: string) => setPicked((s) => { const n = new Set(s); n.has(key) ? n.delete(key) : n.add(key); return n; });
  const bulkApprove = async (products: string[], revisions: string[]) => {
    const r = await run(() => api<any>('/api/approval/bulk-approve', { body: { productIds: products, revisionIds: revisions } }));
    setConfirming(null);
    if (r) { setOutcome({ ...r, verb: 'approved' }); setPicked(new Set()); reload(); }
  };
  const bulkReject = async (products: string[], revisions: string[], reason: string) => {
    const r = await run(() => api<any>('/api/approval/bulk-reject', { body: { productIds: products, revisionIds: revisions, reason } }));
    setBulkRejecting(null);
    if (r) { setOutcome({ approved: r.rejected, failed: r.failed, verb: 'rejected' }); setPicked(new Set()); reload(); }
  };

  const approve = async (t: Target) => {
    const url = t.kind === 'product' ? `/api/approval/products/${t.id}/approve` : `/api/approval/revisions/${t.id}/approve`;
    if (await run(() => api(url, { method: 'POST' }), 'Approved')) reload();
  };
  if (loading || !data) return <Spinner />;

  // One row per vendor: new products and proposed changes, oldest first so nobody is left waiting.
  const vendors = new Map<string, { id: string; name: string; products: any[]; revisions: any[]; oldest: string }>();
  const touch = (s: { id: string; name: string }) => {
    if (!vendors.has(s.id)) vendors.set(s.id, { id: s.id, name: s.name, products: [], revisions: [], oldest: '' });
    return vendors.get(s.id)!;
  };
  for (const p of data.products) { const v = touch(p.seller); v.products.push(p); if (!v.oldest || p.updatedAt < v.oldest) v.oldest = p.updatedAt; }
  for (const r of data.revisions) { const v = touch(r.product.seller); v.revisions.push(r); if (!v.oldest || r.createdAt < v.oldest) v.oldest = r.createdAt; }
  const list = [...vendors.values()].sort((a, b) => a.oldest.localeCompare(b.oldest));
  const chosen = seller ? vendors.get(seller) : null;

  if (!chosen) {
    return (
      <>
        <PageHeader title="Review queue" subtitle="Vendors with something waiting. Open a vendor to see which of their products need a decision."
          actions={list.length > 0 && <button className="btn-primary" disabled={busy} onClick={() => setConfirming({
            products: data.products.map((p: any) => p.id), revisions: data.revisions.map((r: any) => r.id),
            label: `everything waiting from all ${list.length} vendor${list.length === 1 ? '' : 's'}` })}>Approve everything ({data.products.length + data.revisions.length})</button>} />
        <Outcome outcome={outcome} onClose={() => setOutcome(null)} />
        {!list.length ? <Card><Empty>Nothing is waiting for review.</Empty></Card> : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((v) => (
              <button key={v.id} type="button" onClick={() => setSeller(v.id)}
                className="card flex items-start justify-between gap-3 p-4 text-left transition hover:border-brand hover:shadow-sm">
                <div>
                  <div className="font-semibold text-slate-900">{v.name}</div>
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {v.products.length > 0 && <Badge tone="amber">{v.products.length} new product{v.products.length === 1 ? '' : 's'}</Badge>}
                    {v.revisions.length > 0 && <Badge tone="blue">{v.revisions.length} change{v.revisions.length === 1 ? '' : 's'}</Badge>}
                  </div>
                  <div className="mt-2 text-xs text-slate-500">Waiting since {date(v.oldest)}</div>
                </div>
                <span aria-hidden className="text-xl text-slate-300">›</span>
              </button>
            ))}
          </div>
        )}
        {confirming && <Confirm c={confirming} busy={busy} onClose={() => setConfirming(null)} onGo={() => bulkApprove(confirming.products, confirming.revisions)} />}
      </>
    );
  }

  const keys = [...chosen.products.map((p: any) => `p:${p.id}`), ...chosen.revisions.map((r: any) => `r:${r.id}`)];
  const tickedHere = keys.filter((k) => picked.has(k));
  const allTicked = keys.length > 0 && tickedHere.length === keys.length;
  const pickedIds = (kind: 'p' | 'r') => tickedHere.filter((k) => k.startsWith(kind + ':')).map((k) => k.slice(2));

  return (
    <>
      <PageHeader title={chosen.name} subtitle="Everything this vendor has waiting. Open a product to check it before you decide; rejecting needs a reason they can read."
        actions={<button className="btn-secondary" onClick={() => { setSeller(''); setPicked(new Set()); }}>All vendors</button>} />
      <Outcome outcome={outcome} onClose={() => setOutcome(null)} />

      {keys.length > 0 && (
        <div className="sticky top-0 z-10 mb-4 flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 shadow-sm">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <input type="checkbox" checked={allTicked} onChange={() => setPicked((s) => { const n = new Set(s); keys.forEach((k) => (allTicked ? n.delete(k) : n.add(k))); return n; })} />
            Select all ({keys.length})
          </label>
          <span className="text-sm text-slate-500">{tickedHere.length} selected</span>
          <button className="btn-primary ml-auto" disabled={busy || tickedHere.length === 0}
            onClick={() => setConfirming({ products: pickedIds('p'), revisions: pickedIds('r'), label: `${tickedHere.length} selected item${tickedHere.length === 1 ? '' : 's'} from ${chosen.name}` })}>
            Approve selected ({tickedHere.length})
          </button>
          <button className="btn-secondary" disabled={busy || tickedHere.length === 0}
            onClick={() => setBulkRejecting({ products: pickedIds('p'), revisions: pickedIds('r'), label: `${tickedHere.length} selected item${tickedHere.length === 1 ? '' : 's'} from ${chosen.name}` })}>
            Reject selected ({tickedHere.length})
          </button>
        </div>
      )}

      <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">New products ({chosen.products.length})</h2>
      {!chosen.products.length ? <Card className="mb-8"><Empty>No new products waiting.</Empty></Card> : chosen.products.map((p: any) => (
        <Card key={p.id} className="mb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3"><input type="checkbox" className="mt-5" aria-label={`Select ${p.name}`} checked={picked.has(`p:${p.id}`)} onChange={() => toggle(`p:${p.id}`)} /><Thumb mediaId={p.media?.[0]?.mediaId} size={56} />
              <div><div className="text-lg font-semibold">{p.name} <span className="ml-1 font-mono text-xs font-normal text-slate-400">{p.code}</span></div><div className="text-sm text-slate-500">{p.category.name} · {p.skus.length} variation(s) · submitted {date(p.updatedAt)}</div>
                <button className="mt-1 text-sm text-brand hover:underline" onClick={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))}>{open[p.id] ? 'Hide details' : 'Check all details'}</button></div></div>
            <div className="flex gap-2">
              <button className="btn-secondary" onClick={() => setRejecting({ kind: 'product', id: p.id, name: p.name })}>Reject</button>
              <button className="btn-primary" disabled={busy} onClick={() => approve({ kind: 'product', id: p.id, name: p.name })}>Approve</button>
            </div>
          </div>
          {open[p.id] && <ProductDetail p={p} />}
        </Card>
      ))}

      <h2 className="mb-2 mt-8 text-sm font-semibold uppercase tracking-wide text-slate-500">Changes to approved products ({chosen.revisions.length})</h2>
      {!chosen.revisions.length ? <Card><Empty>No changes waiting.</Empty></Card> : chosen.revisions.map((r: any) => {
        const c = r.changes;
        const code = (id: string) => r.product.skus.find((s: any) => s.id === id)?.code ?? id;
        return (
          <Card key={r.id} className="mb-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3"><input type="checkbox" className="mt-5" aria-label={`Select the change to ${r.product.name}`} checked={picked.has(`r:${r.id}`)} onChange={() => toggle(`r:${r.id}`)} /><Thumb mediaId={r.product.media?.[0]?.mediaId} size={56} />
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
      })}
      {confirming && <Confirm c={confirming} busy={busy} onClose={() => setConfirming(null)} onGo={() => bulkApprove(confirming.products, confirming.revisions)} />}
      {bulkRejecting && <BulkReject c={bulkRejecting} busy={busy} onClose={() => setBulkRejecting(null)} onGo={(reason) => bulkReject(bulkRejecting.products, bulkRejecting.revisions, reason)} />}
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

/** One reason for everything ticked. The seller sees it in a single notification. */
function BulkReject({ c, busy, onClose, onGo }: { c: { products: string[]; revisions: string[]; label: string }; busy: boolean; onClose: () => void; onGo: (reason: string) => void }) {
  const [reason, setReason] = useState('');
  const n = c.products.length + c.revisions.length;
  return (
    <Modal title={`Reject ${n} item${n === 1 ? '' : 's'}?`} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">This rejects {c.label}. The seller gets one notification with this reason, so make it useful for all of them.</p>
      <Field label="Reason (shown to the seller)"><textarea className="input min-h-28" value={reason} onChange={(e) => setReason(e.target.value)} autoFocus /></Field>
      <div className="mt-4 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-danger" disabled={busy || reason.trim().length < 3} onClick={() => onGo(reason.trim())}>{busy ? 'Rejecting…' : `Reject ${n}`}</button></div>
    </Modal>
  );
}

function Confirm({ c, busy, onClose, onGo }: { c: { products: string[]; revisions: string[]; label: string }; busy: boolean; onClose: () => void; onGo: () => void }) {
  const n = c.products.length + c.revisions.length;
  return (
    <Modal title={`Approve ${n} item${n === 1 ? '' : 's'}?`} onClose={onClose}>
      <p className="text-sm text-slate-600">This approves {c.label}: {c.products.length} new product{c.products.length === 1 ? '' : 's'} and {c.revisions.length} change{c.revisions.length === 1 ? '' : 's'}. Each seller gets one notification. Items that cannot be approved are listed afterwards and stay in the queue.</p>
      <div className="mt-4 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button>
        <button className="btn-primary" disabled={busy} onClick={onGo}>{busy ? 'Approving…' : `Approve ${n}`}</button></div>
    </Modal>
  );
}

function Outcome({ outcome, onClose }: { outcome: any; onClose: () => void }) {
  if (!outcome) return null;
  const { approved, failed } = outcome;
  return (
    <div className={`mb-4 rounded-md p-3 text-sm ${failed.length ? 'bg-amber-50 text-amber-900' : 'bg-emerald-50 text-emerald-900'}`}>
      <div className="flex items-start justify-between gap-3">
        <b>{approved.products} product{approved.products === 1 ? '' : 's'} and {approved.revisions} change{approved.revisions === 1 ? '' : 's'} {outcome.verb ?? 'approved'}{failed.length ? `, ${failed.length} could not be` : ''}.</b>
        <button className="text-xs underline" onClick={onClose}>Close</button>
      </div>
      {failed.length > 0 && <ul className="mt-1 list-disc pl-5">{failed.map((f: any) => <li key={f.id}>{f.name}: {f.reason}</li>)}</ul>}
    </div>
  );
}
