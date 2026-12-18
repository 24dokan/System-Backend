'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, PageHeader, useAction, useLoad } from '@/components/ui';
import { Table } from '@/components/inventory';
import { Tile } from '@/components/accounting';
import { dayOf } from '@/components/marketing';
import { useAuth } from '@/lib/auth';
import { fromMinor, money, toMinor } from '@/lib/format';
import Thumb from '@/components/Thumb';
import { qs, useDebounced } from '@/components/inventory';

const CHANNEL: Record<string, string> = { EMAIL: 'Email', BANNER: 'Banner', SOCIAL: 'Social media', PROMOTION: 'Promotion', AFFILIATE: 'Affiliates', OTHER: 'Other' };
const STATUS: Record<string, [string, string]> = { DRAFT: ['gray', 'Draft'], ACTIVE: ['green', 'Running'], ENDED: ['blue', 'Ended'] };

export default function Campaigns() {
  const { can } = useAuth();
  const manage = can('marketing.manage');
  const [status, setStatus] = useState('');
  const list = useLoad<any>(() => api(`/api/campaigns${status ? `?status=${status}` : ''}`), [status]);
  const { busy, run } = useAction();
  const [edit, setEdit] = useState<any>(null);
  const [picking, setPicking] = useState<any>(null);
  const d = list.data;
  const del = async (c: any) => { if (confirm(`Delete "${c.name}"?`) && (await run(() => api(`/api/campaigns/${c.id}`, { method: 'DELETE' }), 'Campaign deleted'))) list.reload(); };
  return (
    <>
      <PageHeader title="Campaigns" subtitle="Plan marketing pushes and track the budget against what was spent."
        actions={<><select className="input w-auto" aria-label="Status" value={status} onChange={(e) => setStatus(e.target.value)}><option value="">All</option>{Object.entries(STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select>{manage && <button className="btn-primary" onClick={() => setEdit({})}>New campaign</button>}</>} />
      {d && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3"><Tile label="Budget" value={money(d.totals.budgetMinor)} /><Tile label="Spent" value={money(d.totals.spentMinor)} /></div>}
      <Card>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        <Table head={['Campaign', 'Channel', 'Dates', 'Status', 'Budget used', '']} empty={d && !d.rows.length ? 'No campaigns.' : undefined}>
          {d?.rows.map((c: any) => (
            <tr key={c.id}>
              <td className="px-4 py-3"><div className="font-medium">{c.name}</div><div className="text-xs text-slate-500">{c.goal ?? ''}{c.bannerTitle ? ` · banner: ${c.bannerTitle}` : ''}{c.bookingCount ? ` · ${c.bookingCount} ad booking(s)` : ''}</div></td>
              <td className="px-4 py-3">{CHANNEL[c.channel]}</td>
              <td className="px-4 py-3">{c.startsAt || c.endsAt ? `${dayOf(c.startsAt) || '?'} to ${dayOf(c.endsAt) || 'open'}` : '-'}</td>
              <td className="px-4 py-3"><Badge tone={STATUS[c.status][0]}>{STATUS[c.status][1]}</Badge></td>
              <td className="px-4 py-3">{c.usedPercent === null ? <span className="text-slate-400">No budget</span> : <span className={c.usedPercent > 100 ? 'font-medium text-red-700' : ''}>{money(c.spentMinor)} of {money(c.budgetMinor)} ({c.usedPercent}%)</span>}</td>
              <td className="px-4 py-3 text-right whitespace-nowrap"><button className="btn-secondary btn-sm mr-2" onClick={() => setPicking(c)}>Products</button>{manage && <><button className="btn-secondary btn-sm mr-2" onClick={() => setEdit(c)}>Edit</button><button className="btn-secondary btn-sm" disabled={busy} onClick={() => del(c)}>Delete</button></>}</td>
            </tr>
          ))}
        </Table>
      </Card>
      {picking && <CampaignProducts c={picking} manage={manage} onClose={() => setPicking(null)} />}
      {edit && <CampaignForm c={edit} onClose={() => setEdit(null)} onDone={() => { setEdit(null); list.reload(); }} />}
    </>
  );
}

function CampaignForm({ c, onClose, onDone }: { c: any; onClose: () => void; onDone: () => void }) {
  const { busy, run } = useAction();
  const banners = useLoad<any[]>(() => api('/api/banners'));
  const [f, setF] = useState({ name: c.name ?? '', channel: c.channel ?? 'OTHER', status: c.status ?? 'DRAFT', startsAt: dayOf(c.startsAt), endsAt: dayOf(c.endsAt), budget: c.budgetMinor ? fromMinor(c.budgetMinor) : '', spent: c.spentMinor ? fromMinor(c.spentMinor) : '', goal: c.goal ?? '', notes: c.notes ?? '', bannerId: c.bannerId ?? '' });
  const budget = f.budget ? toMinor(f.budget) : 0, spent = f.spent ? toMinor(f.spent) : 0;
  const bad = (f.startsAt && f.endsAt && f.endsAt < f.startsAt) || budget === null || spent === null;
  const go = async () => {
    const body: any = { name: f.name.trim(), channel: f.channel, status: f.status, budgetMinor: budget, spentMinor: spent, goal: f.goal.trim() || undefined, notes: f.notes.trim() || undefined };
    if (c.id) { body.startsAt = f.startsAt || null; body.endsAt = f.endsAt || null; body.bannerId = f.bannerId || null; }
    else { if (f.startsAt) body.startsAt = f.startsAt; if (f.endsAt) body.endsAt = f.endsAt; if (f.bannerId) body.bannerId = f.bannerId; }
    if (await run(() => (c.id ? api(`/api/campaigns/${c.id}`, { method: 'PATCH', body }) : api('/api/campaigns', { method: 'POST', body })), 'Campaign saved')) onDone();
  };
  return (
    <Modal title={c.id ? 'Edit campaign' : 'New campaign'} onClose={onClose} wide>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="md:col-span-2"><Field label="Name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field></div>
        <Field label="Channel"><select className="input" value={f.channel} onChange={(e) => setF({ ...f, channel: e.target.value })}>{Object.entries(CHANNEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Status"><select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>{Object.entries(STATUS).map(([k, [, l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="Starts"><input type="date" className="input" value={f.startsAt} onChange={(e) => setF({ ...f, startsAt: e.target.value })} /></Field>
        <Field label="Ends"><input type="date" className="input" value={f.endsAt} onChange={(e) => setF({ ...f, endsAt: e.target.value })} /></Field>
        <Field label="Budget (RM)"><input className="input" inputMode="decimal" value={f.budget} onChange={(e) => setF({ ...f, budget: e.target.value })} /></Field>
        <Field label="Spent so far (RM)"><input className="input" inputMode="decimal" value={f.spent} onChange={(e) => setF({ ...f, spent: e.target.value })} /></Field>
        <Field label="Goal"><input className="input" value={f.goal} onChange={(e) => setF({ ...f, goal: e.target.value })} /></Field>
        <Field label="Banner used"><select className="input" value={f.bannerId} onChange={(e) => setF({ ...f, bannerId: e.target.value })}><option value="">None</option>{banners.data?.map((b) => <option key={b.id} value={b.id}>{b.title}</option>)}</select></Field>
        <div className="md:col-span-2"><Field label="Notes"><textarea className="input" rows={3} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field></div>
        {bad && <p className="text-sm text-red-600 md:col-span-2">Check the dates and money amounts.</p>}
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Cancel</button><button className="btn-primary" disabled={busy || f.name.trim().length < 2 || !!bad} onClick={go}>Save campaign</button></div>
    </Modal>
  );
}

/** Choose the products shown on a campaign page. Tick from the left, order on the right. */
function CampaignProducts({ c, manage, onClose }: { c: any; manage: boolean; onClose: () => void }) {
  const { busy, run } = useAction();
  const current = useLoad<any[]>(() => api(`/api/campaigns/${c.id}/products`));
  const [chosen, setChosen] = useState<any[] | null>(null);
  const [q, setQ] = useState('');
  const dq = useDebounced(q, 250);
  const found = useLoad<any>(() => api(`/api/products${qs({ status: 'APPROVED', search: dq, pageSize: 50 })}`), [dq]);
  const [ticked, setTicked] = useState<Record<string, any>>({});
  const list = chosen ?? current.data ?? [];
  const taken = new Set(list.map((p) => p.id));
  const shown: any[] = (found.data?.items ?? []).filter((p: any) => !taken.has(p.id));
  const card = (p: any) => ({ id: p.id, name: p.name, code: p.code, seller: p.seller?.name ?? '', mediaId: p.media?.[0]?.mediaId ?? null });
  const move = (i: number, d: number) => { const n = [...list]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; setChosen(n); };
  const picked = Object.values(ticked);
  const save = async () => { if (await run(() => api(`/api/campaigns/${c.id}/products`, { method: 'PUT', body: { productIds: list.map((p) => p.id) } }), 'Campaign products saved')) onClose(); };
  return (
    <Modal title={`Products in "${c.name}"`} onClose={onClose} wide>
      <p className="mb-3 text-sm text-slate-500">These are the products shoppers see on the campaign page, in this order. With none chosen, the page shows whatever is on sale.</p>
      <div className="grid gap-4 md:grid-cols-2">
        {manage && (
          <div>
            <div className="mb-2 flex flex-wrap gap-2">
              <input className="input flex-1" placeholder="Search approved products" value={q} onChange={(e) => setQ(e.target.value)} />
              <button className="btn-primary btn-sm" disabled={!picked.length} onClick={() => { setChosen([...list, ...picked.map(card)]); setTicked({}); }}>Add {picked.length || ''} selected</button>
            </div>
            <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
              {!found.data ? <div className="p-3 text-sm text-slate-400">Loading…</div> : !shown.length ? <div className="p-3 text-sm text-slate-500">No more approved products found.</div> : shown.map((p: any) => (
                <label key={p.id} className="flex cursor-pointer items-center gap-3 border-b border-slate-100 px-3 py-2 text-sm last:border-0 hover:bg-slate-50">
                  <input type="checkbox" checked={!!ticked[p.id]} onChange={() => setTicked((t) => { const n = { ...t }; if (n[p.id]) delete n[p.id]; else n[p.id] = p; return n; })} />
                  <Thumb mediaId={p.media?.[0]?.mediaId} size={32} />
                  <span className="flex-1">{p.name}<span className="block text-xs text-slate-400">{p.code}</span></span>
                </label>
              ))}
            </div>
          </div>
        )}
        <div>
          <div className="mb-2 text-sm font-medium text-slate-700">On the campaign page ({list.length})</div>
          <div className="max-h-80 overflow-auto rounded-md border border-slate-200">
            {!list.length ? <div className="p-3 text-sm text-slate-500">Nothing chosen yet.</div> : list.map((p, i) => (
              <div key={p.id} className="flex items-center gap-2 border-b border-slate-100 px-3 py-2 text-sm last:border-0">
                <Thumb mediaId={p.mediaId} size={32} />
                <span className="flex-1">{p.name}<span className="block text-xs text-slate-400">{p.code}{p.seller ? ` · ${p.seller}` : ''}</span></span>
                {manage && <>
                  <button className="btn-secondary btn-sm" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">↑</button>
                  <button className="btn-secondary btn-sm" disabled={i === list.length - 1} onClick={() => move(i, 1)} aria-label="Move down">↓</button>
                  <button className="btn-secondary btn-sm" onClick={() => setChosen(list.filter((x) => x.id !== p.id))}>Remove</button>
                </>}
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>{manage ? 'Cancel' : 'Close'}</button>{manage && <button className="btn-primary" disabled={busy || chosen === null} onClick={save}>Save products</button>}</div>
    </Modal>
  );
}
