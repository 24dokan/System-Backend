'use client';
/**
 * Editing the text of a built-in part of a main page (Admin > Website > Pages). What is saved is `content` on the block;
 * "Back to the original" removes it, and the page shows the text that ships with the site again.
 */
import { useRef, useState } from 'react';
import { api } from '@/lib/api';
import { Field, Modal, useAction } from '@/components/ui';
import { useBannerPicture } from '@/components/BannerPicture';
import { BUILTIN_LABEL } from '@/components/blocks';
import { DEFAULT_CONTENT, LOGO_SIZES, type PartKey } from '@/lib/packages-content';

export const EDITABLE_PARTS: string[] = Object.keys(DEFAULT_CONTENT);
const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
const swap = <T,>(list: T[], i: number, by: -1 | 1): T[] => { const j = i + by; if (j < 0 || j >= list.length) return list; const o = [...list]; [o[i], o[j]] = [o[j], o[i]]; return o; };
const Row = ({ children }: { children: React.ReactNode }) => <div className="rounded border border-slate-200 p-3">{children}</div>;
const Del = ({ onClick }: { onClick: () => void }) => <button type="button" className="px-1 text-red-600" onClick={onClick} aria-label="Remove">✕</button>;
const Mv = ({ i, n, on }: { i: number; n: number; on: (by: -1 | 1) => void }) => (
  <span className="whitespace-nowrap">
    <button type="button" className="px-1 text-slate-500 disabled:opacity-30" disabled={i === 0} onClick={() => on(-1)} aria-label="Move up">▲</button>
    <button type="button" className="px-1 text-slate-500 disabled:opacity-30" disabled={i === n - 1} onClick={() => on(1)} aria-label="Move down">▼</button>
  </span>
);

export function BuiltinEditor({ block, onClose, onDone }: { block: any; onClose: () => void; onDone: () => void }) {
  const part = block.config?.part as PartKey;
  const { busy, run } = useAction();
  const [c, setC] = useState<any>(() => clone(block.config?.content ?? DEFAULT_CONTENT[part]));
  const save = async (content: unknown) => {
    const r = await run(() => api(`/api/website/blocks/${block.id}`, { method: 'PATCH', body: { config: content ? { content } : {} } }), content ? 'Saved' : 'Back to the original text');
    if (r) onDone();
  };
  return (
    <Modal title={`Edit: ${BUILTIN_LABEL[part] ?? part}`} onClose={onClose} wide>
      <div className="space-y-4">
        {part === 'marketplaces' && <Marketplaces c={c} set={setC} />}
        {part === 'benefits' && <Benefits c={c} set={setC} />}
        {part === 'packages' && <Packages c={c} set={setC} />}
        {part === 'compare' && <Compare c={c} set={setC} />}
        <div className="flex flex-wrap gap-2">
          <button className="btn-primary" disabled={busy} onClick={() => save(c)}>Save</button>
          <button className="btn-secondary" onClick={onClose}>Cancel</button>
          <button className="btn-secondary ml-auto" disabled={busy} onClick={() => { if (confirm('Put back the original text for this part? Your changes to it are lost.')) save(null); }}>Back to the original</button>
        </div>
      </div>
    </Modal>
  );
}

type P = { c: any; set: (c: any) => void };

function Logo({ id, onChange }: { id?: string; onChange: (id: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const url = useBannerPicture(id || null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const send = async (file?: File) => {
    if (input.current) input.current.value = '';
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { setProblem('Use a JPEG, PNG or WebP picture.'); return; }
    if (file.size > 4 * 1024 * 1024) { setProblem('That picture is over 4 MB.'); return; }
    setBusy(true); setProblem('');
    try {
      const slot = await api<any>('/api/media/upload-url', { body: { filename: file.name, mimeType: file.type, sizeBytes: file.size } });
      const res = await fetch(slot.uploadUrl, { method: slot.method, headers: slot.headers, body: file });
      if (!res.ok) throw new Error(`The upload failed (${res.status}).`);
      await api(`/api/media/${slot.id}/confirm`, { method: 'POST' });
      onChange(slot.id);
    } catch (e: any) { setProblem(e.message || 'The upload failed.'); } finally { setBusy(false); }
  };
  return (
    <div className="flex items-center gap-2">
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => send(e.target.files?.[0])} />
      <div className="grid h-10 w-24 shrink-0 place-items-center overflow-hidden rounded border border-slate-200 bg-slate-50 text-xs text-slate-400">
        {id ? (url ? <img src={url} alt="" className="max-h-full max-w-full object-contain" /> : '…') : 'No logo'}
      </div>
      <button type="button" className="btn-secondary btn-sm" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Uploading…' : id ? 'Replace' : 'Upload logo'}</button>
      {id && <button type="button" className="btn-secondary btn-sm" onClick={() => onChange('')}>Remove</button>}
      {problem && <span className="text-xs text-red-700">{problem}</span>}
    </div>
  );
}

function Marketplaces({ c, set }: P) {
  const items: any[] = c.items;
  const edit = (i: number, patch: object) => set({ ...c, items: items.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  return (
    <>
      <Field label="Heading"><input className="input" maxLength={120} value={c.title} onChange={(e) => set({ ...c, title: e.target.value })} /></Field>
      <Field label="Text under the heading"><textarea className="input" rows={2} maxLength={400} value={c.text} onChange={(e) => set({ ...c, text: e.target.value })} /></Field>
      <div className="space-y-2">
        {items.map((m, i) => (
          <Row key={i}>
            <div className="flex flex-wrap items-center gap-3">
              <input className="input !w-44" maxLength={40} placeholder="Name" value={m.name} onChange={(e) => edit(i, { name: e.target.value })} />
              <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={m.live} onChange={(e) => edit(i, { live: e.target.checked })} /> Live (untick for "coming soon")</label>
              <span className="ml-auto flex items-center gap-1"><Mv i={i} n={items.length} on={(by) => set({ ...c, items: swap(items, i, by) })} /><Del onClick={() => set({ ...c, items: items.filter((_, k) => k !== i) })} /></span>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <Logo id={m.logoMediaId} onChange={(id) => edit(i, { logoMediaId: id })} />
              <label className="flex items-center gap-1.5 text-sm text-slate-700">Logo size
                <select className="input !w-auto" value={m.size ?? 'S'} onChange={(e) => edit(i, { size: e.target.value })}>
                  {Object.entries(LOGO_SIZES).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
              </label>
            </div>
          </Row>
        ))}
      </div>
      {items.length < 12 && <button type="button" className="btn-secondary btn-sm" onClick={() => set({ ...c, items: [...items, { name: '', live: true }] })}>Add a marketplace</button>}
    </>
  );
}

function Benefits({ c, set }: P) {
  const items: any[] = c.items;
  const edit = (i: number, patch: object) => set({ ...c, items: items.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  return (
    <>
      <div className="space-y-2">
        {items.map((b, i) => (
          <Row key={i}>
            <div className="flex items-start gap-2">
              <div className="flex-1 space-y-2">
                <input className="input" maxLength={80} placeholder="Title" value={b.h} onChange={(e) => edit(i, { h: e.target.value })} />
                <textarea className="input" rows={2} maxLength={300} placeholder="Text" value={b.p} onChange={(e) => edit(i, { p: e.target.value })} />
              </div>
              <Mv i={i} n={items.length} on={(by) => set({ ...c, items: swap(items, i, by) })} /><Del onClick={() => set({ ...c, items: items.filter((_, k) => k !== i) })} />
            </div>
          </Row>
        ))}
      </div>
      {items.length < 8 && <button type="button" className="btn-secondary btn-sm" onClick={() => set({ ...c, items: [...items, { h: '', p: '' }] })}>Add a box</button>}
    </>
  );
}

function Packages({ c, set }: P) {
  const cards: any[] = c.cards;
  const edit = (i: number, patch: object) => set({ ...c, cards: cards.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
  const num = (v: string) => (v.trim() === '' ? null : Number(v));
  return (
    <>
      <Field label="Heading"><input className="input" maxLength={120} value={c.title} onChange={(e) => set({ ...c, title: e.target.value })} /></Field>
      <Field label="Text under the heading"><textarea className="input" rows={3} maxLength={600} value={c.subtitle} onChange={(e) => set({ ...c, subtitle: e.target.value })} /></Field>
      <div className="space-y-3">
        {cards.map((p, i) => (
          <Row key={i}>
            <div className="mb-2 flex items-center gap-2">
              <b className="text-sm text-slate-800">{p.name || 'New package'}</b>
              <span className="ml-auto flex items-center gap-1"><Mv i={i} n={cards.length} on={(by) => set({ ...c, cards: swap(cards, i, by) })} /><Del onClick={() => { if (confirm(`Remove ${p.name || 'this package'} from the page?`)) set({ ...c, cards: cards.filter((_, k) => k !== i) }); }} /></span>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name"><input className="input" maxLength={40} value={p.name} onChange={(e) => edit(i, { name: e.target.value })} /></Field>
              <Field label="Short line under the name"><input className="input" maxLength={100} value={p.tagline} onChange={(e) => edit(i, { tagline: e.target.value })} /></Field>
              <Field label="Price per year in ringgit (RM)" hint="Leave empty to show &quot;Let's talk&quot;."><input className="input" inputMode="decimal" value={p.priceMyr ?? ''} onChange={(e) => edit(i, { priceMyr: num(e.target.value) })} /></Field>
              <Field label="Price per year in lira (₺)" hint="Used only when no lira rate is set in Currencies."><input className="input" inputMode="decimal" value={p.priceTry ?? ''} onChange={(e) => edit(i, { priceTry: num(e.target.value) })} /></Field>
              <Field label="Button text"><input className="input" maxLength={40} value={p.cta} onChange={(e) => edit(i, { cta: e.target.value })} /></Field>
              <Field label="Stores line"><input className="input" maxLength={120} value={p.storesLabel} onChange={(e) => edit(i, { storesLabel: e.target.value })} /></Field>
            </div>
            <div className="mt-3 space-y-3">
              <Field label="Best for"><input className="input" maxLength={240} value={p.bestFor} onChange={(e) => edit(i, { bestFor: e.target.value })} /></Field>
              <Field label="What is included" hint="One line per item."><textarea className="input" rows={6} value={(p.features ?? []).join('\n')} onChange={(e) => edit(i, { features: e.target.value.split('\n') })} /></Field>
              <label className="flex items-center gap-1.5 text-sm"><input type="checkbox" checked={!!p.popular} onChange={(e) => set({ ...c, cards: cards.map((x, k) => ({ ...x, popular: e.target.checked && k === i })) })} /> Show the "Most popular" badge</label>
            </div>
          </Row>
        ))}
      </div>
      {cards.length < 6 && <button type="button" className="btn-secondary btn-sm" onClick={() => set({ ...c, cards: [...cards, { id: '', name: '', tagline: '', priceMyr: null, priceTry: null, cta: '', popular: false, bestFor: '', storesLabel: '', features: [] }] })}>Add a package</button>}
      <p className="text-xs text-slate-500">The buttons still open sign-up with the package that has the same name under Admin &gt; Packages.</p>
    </>
  );
}

function Compare({ c, set }: P) {
  const cols: string[] = c.cols;
  const groups: any[] = c.groups;
  const editGroup = (gi: number, g: any) => set({ ...c, groups: groups.map((x, k) => (k === gi ? g : x)) });
  const editRow = (gi: number, ri: number, r: any) => editGroup(gi, { ...groups[gi], rows: groups[gi].rows.map((x: any, k: number) => (k === ri ? r : x)) });
  return (
    <>
      <Field label="Heading"><input className="input" maxLength={120} value={c.title} onChange={(e) => set({ ...c, title: e.target.value })} /></Field>
      <Field label="Column names" hint="One per package, in order.">
        <div className="flex flex-wrap gap-2">{cols.map((n, i) => <input key={i} className="input !w-32" maxLength={40} value={n} onChange={(e) => set({ ...c, cols: cols.map((x, k) => (k === i ? e.target.value : x)) })} />)}</div>
      </Field>
      <p className="text-xs text-slate-500">In a cell, type ✓ for a tick, – for a dash, or any short text such as "Monthly". Copy the ✓ and – from here if your keyboard cannot type them.</p>
      <div className="space-y-3">
        {groups.map((g, gi) => (
          <Row key={gi}>
            <div className="mb-2 flex items-center gap-2">
              <input className="input !w-64 font-semibold" maxLength={60} placeholder="Group name" value={g.group} onChange={(e) => editGroup(gi, { ...g, group: e.target.value })} />
              <span className="ml-auto flex items-center gap-1"><Mv i={gi} n={groups.length} on={(by) => set({ ...c, groups: swap(groups, gi, by) })} /><Del onClick={() => { if (confirm('Remove this group and its rows?')) set({ ...c, groups: groups.filter((_, k) => k !== gi) }); }} /></span>
            </div>
            <div className="space-y-1.5">
              {g.rows.map((r: any, ri: number) => (
                <div key={ri} className="flex flex-wrap items-center gap-1.5">
                  <input className="input !w-64" maxLength={120} placeholder="What you get" value={r.label} onChange={(e) => editRow(gi, ri, { ...r, label: e.target.value })} />
                  {cols.map((_, ci) => <input key={ci} className="input !w-24 text-center" maxLength={40} value={r.v[ci] ?? ''} onChange={(e) => { const v = [...r.v]; while (v.length < cols.length) v.push(''); v[ci] = e.target.value; editRow(gi, ri, { ...r, v }); }} />)}
                  <Mv i={ri} n={g.rows.length} on={(by) => editGroup(gi, { ...g, rows: swap(g.rows, ri, by) })} /><Del onClick={() => editGroup(gi, { ...g, rows: g.rows.filter((_: any, k: number) => k !== ri) })} />
                </div>
              ))}
            </div>
            {g.rows.length < 24 && <button type="button" className="btn-secondary btn-sm mt-2" onClick={() => editGroup(gi, { ...g, rows: [...g.rows, { label: '', v: cols.map(() => '') }] })}>Add a row</button>}
          </Row>
        ))}
      </div>
      {groups.length < 8 && <button type="button" className="btn-secondary btn-sm" onClick={() => set({ ...c, groups: [...groups, { group: '', rows: [] }] })}>Add a group</button>}
    </>
  );
}
