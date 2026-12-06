'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Card, Field, Modal, useAction, useLoad } from '@/components/ui';
import { Pager, PagerBar, Table, qs, useSort } from '@/components/inventory';
import { SOURCE_LABEL, orderNo } from '@/components/orders';
import { useAuth } from '@/lib/auth';
import { money } from '@/lib/format';

/**
 * Payout stages. An order is payable 21 days after it ships:
 * holding (first two weeks) → coming soon (the last week) → due → late (a few days past due) → in a payout → paid.
 * The colours are the same everywhere: grey, blue, amber, red, purple, green.
 */
export const STAGE_ORDER = ['LATE', 'DUE', 'COMING_SOON', 'HOLDING', 'IN_PAYOUT', 'PAID'] as const;
const LOOK: Record<string, { tile: string; row: string; dot: string }> = {
  gray: { tile: 'border-slate-300 bg-slate-50', row: 'bg-slate-50/60', dot: 'bg-slate-400' },
  blue: { tile: 'border-sky-300 bg-sky-50', row: 'bg-sky-50/60', dot: 'bg-sky-500' },
  amber: { tile: 'border-amber-300 bg-amber-50', row: 'bg-amber-50/70', dot: 'bg-amber-500' },
  red: { tile: 'border-red-300 bg-red-50', row: 'bg-red-50/70', dot: 'bg-red-500' },
  purple: { tile: 'border-violet-300 bg-violet-50', row: 'bg-violet-50/60', dot: 'bg-violet-500' },
  green: { tile: 'border-emerald-300 bg-emerald-50', row: 'bg-emerald-50/50', dot: 'bg-emerald-500' },
};
const TONE_OF: Record<string, string> = { ALL: 'gray', HOLDING: 'gray', COMING_SOON: 'blue', DUE: 'amber', LATE: 'red', IN_PAYOUT: 'purple', PAID: 'green' };
const LABEL_OF: Record<string, string> = { ALL: 'All payouts', HOLDING: 'Holding', COMING_SOON: 'Coming soon', DUE: 'Due', LATE: 'Late', IN_PAYOUT: 'In a payout', PAID: 'Paid' };
const PAYABLE = ['HOLDING', 'COMING_SOON', 'DUE', 'LATE'];
const day = (s?: string | null) => (s ? new Date(s).toLocaleDateString('en-MY', { dateStyle: 'medium' }) : '-');

export const StageBadge = ({ stage }: { stage: string }) => <Badge tone={TONE_OF[stage] ?? 'gray'}>{LABEL_OF[stage] ?? stage}</Badge>;
export const stageLook = (stage: string) => LOOK[TONE_OF[stage] ?? 'gray'];

/** What each colour means, shown once above the lists. */
export function StageKey() {
  return (
    <div className="mb-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
      {STAGE_ORDER.map((s) => <span key={s} className="flex items-center gap-1.5"><span className={`h-2.5 w-2.5 rounded-full ${stageLook(s).dot}`} />{LABEL_OF[s]}</span>)}
      <span className="text-slate-400">· payable 21 days after shipping</span>
    </div>
  );
}

/**
 * The stages for one vendor, or for everyone. Pick a stage to see its orders. Admin can pay chosen orders one by one,
 * or the whole thing at once. A seller sees the same screen for their own orders, without the buttons.
 */
export function Lifecycle({ sellerId, admin, currency }: { sellerId?: string; admin: boolean; currency: string }) {
  const { can } = useAuth();
  const [stage, setStage] = useState('ALL');
  const [page, setPage] = useState(1);
  const { sort, toggle } = useSort();
  const [picked, setPicked] = useState<Record<string, any>>({});
  const [modal, setModal] = useState<null | { mode: 'orders' } | { mode: 'all' }>(null);
  const data = useLoad<any>(() => api(`/api/accounting/lifecycle${qs({ sellerId, currency, stage, sort, page, pageSize: 25 })}`), [sellerId, currency, stage, sort, page]);
  const d = data.data;
  const manage = admin && can('accounting.manage');
  const pickedRows = Object.values(picked);
  const pickStage = (s: string) => { setStage(s); setPage(1); setPicked({}); };
  const toggleRow = (r: any) => setPicked((p) => { const { [r.id]: had, ...rest } = p; return had ? rest : { ...p, [r.id]: r }; });
  const canPick = manage && (stage === 'ALL' || PAYABLE.includes(stage));
  const payable = d ? d.stages.filter((s: any) => PAYABLE.includes(s.stage)).reduce((n: number, s: any) => n + s.count, 0) : 0;

  return (
    <>
      <StageKey />
      {data.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{data.error}</div>}
      <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
        {d?.stages && (
          <button type="button" onClick={() => pickStage('ALL')} title="Every shipped order, whatever stage it is in"
            className={`rounded-lg border-2 border-slate-400 bg-white p-3 text-left transition ${stage === 'ALL' ? 'ring-2 ring-brand ring-offset-1' : 'hover:shadow-sm'}`}>
            <div className="text-xs font-medium text-slate-600">All payouts</div>
            <div className="mt-1 text-xl font-semibold text-slate-900">{money(d.stages.reduce((n: number, x: any) => n + x.netMinor, 0), currency)}</div>
            <div className="text-xs text-slate-500">{d.stages.reduce((n: number, x: any) => n + x.count, 0)} orders</div>
          </button>
        )}
        {(d?.stages ? STAGE_ORDER.map((k) => d.stages.find((x: any) => x.stage === k)) : []).filter(Boolean).map((s: any) => (
          <button key={s.stage} type="button" onClick={() => pickStage(s.stage)} title={s.hint}
            className={`rounded-lg border-2 p-3 text-left transition ${LOOK[s.tone].tile} ${stage === s.stage ? 'ring-2 ring-brand ring-offset-1' : 'hover:shadow-sm'}`}>
            <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><span className={`h-2.5 w-2.5 rounded-full ${LOOK[s.tone].dot}`} />{s.label}</div>
            <div className="mt-1 text-xl font-semibold text-slate-900">{money(s.netMinor, currency)}</div>
            <div className="text-xs text-slate-500">{s.count} order{s.count === 1 ? '' : 's'}</div>
          </button>
        ))}
      </div>
      {d?.otherCurrencies?.length > 0 && (
        <p className="mb-3 rounded border border-amber-200 bg-amber-50 p-2 text-xs text-amber-900">
          This view is in {currency}. Orders waiting in other currencies: {d.otherCurrencies.map((o: any) => `${o.orders} in ${o.currency}`).join(', ')}. Switch the currency above to see them.
        </p>
      )}
      <Card className="!p-0">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
          <div className="flex items-center gap-2"><StageBadge stage={stage} /><span className="text-sm text-slate-600">{stage === 'ALL' ? 'Every shipped order. Pick a stage above to narrow it down.' : d?.stages?.find((x: any) => x.stage === stage)?.hint}</span></div>
          {manage && (
            <div className="flex flex-wrap items-center gap-2">
              {pickedRows.length > 0 && <span className="text-sm text-slate-500">{pickedRows.length} chosen · {money(pickedRows.reduce((n: number, r: any) => n + r.netMinor, 0), currency)}</span>}
              <button className="btn-secondary" disabled={!pickedRows.length} onClick={() => setModal({ mode: 'orders' })}>Pay the chosen orders</button>
              {sellerId && <button className="btn-primary" disabled={!payable} onClick={() => setModal({ mode: 'all' })}>Pay the whole thing</button>}
            </div>
          )}
        </div>
        {d?.rows && <div className="px-4 pt-3"><PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} /></div>}
        <Table sort={sort} onSort={(f) => { toggle(f); setPage(1); }}
          head={[...(canPick ? [''] : []), { label: 'Order', sort: 'number' }, ...(!sellerId ? [{ label: 'Vendor', sort: 'seller' }] : []), { label: 'Shipped', sort: 'shipped' }, { label: 'Payable from', sort: 'due' }, 'Stage',
            { label: 'Items', sort: 'items' }, { label: 'Commission', sort: 'commission' }, 'Seller gets', 'Payout']}
          empty={d?.rows && !d.rows.length ? (stage === 'ALL' ? 'No shipped orders yet.' : `No orders are ${LABEL_OF[stage]?.toLowerCase()} right now.`) : undefined}>
          {d?.rows?.map((r: any) => (
            <tr key={r.id} className={stageLook(r.stage).row}>
              {canPick && <td className="px-4 py-3"><input type="checkbox" aria-label={`Choose order ${r.number}`} disabled={!!r.settlement} title={r.settlement ? 'Already in a payout' : undefined} checked={!!picked[r.id]} onChange={() => toggleRow(r)} /></td>}
              <td className="px-4 py-3"><Link className="font-medium text-brand hover:underline" href={`${admin ? '/admin' : '/seller'}/orders/${r.id}`}>{orderNo(r.number)}</Link><div className="text-xs text-slate-400">{SOURCE_LABEL[r.source]}{r.externalRef ? ` · ${r.externalRef}` : ''}</div></td>
              {!sellerId && <td className="px-4 py-3">{admin ? <Link className="text-brand hover:underline" href={`/admin/accounting/${r.sellerId}`}>{r.seller}</Link> : r.seller}</td>}
              <td className="px-4 py-3">{day(r.shippedAt)}</td><td className="px-4 py-3">{day(r.dueAt)}</td><td className="px-4 py-3"><StageBadge stage={r.stage} /></td>
              <td className="px-4 py-3">{money(r.itemsMinor, r.currency)}</td><td className="px-4 py-3">{money(r.commissionMinor, r.currency)}</td><td className="px-4 py-3 font-semibold">{money(r.netMinor, r.currency)}</td>
              <td className="px-4 py-3">{r.settlement ? (admin ? <Link className="text-brand hover:underline" href={`/admin/settlements/${r.settlement.id}`}>{r.settlement.code}</Link> : r.settlement.code) : '-'}</td>
            </tr>
          ))}
        </Table>
        {d?.rows && <Pager page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
      </Card>
      {modal && <PayModal mode={modal.mode} sellerId={sellerId} picks={pickedRows} currency={currency} onClose={() => setModal(null)} onDone={() => { setModal(null); setPicked({}); data.reload(); }} />}
    </>
  );
}

/**
 * Creates a payout. "Chosen orders" pays only the orders ticked (one payout per vendor). "Whole thing" pays what the vendor
 * is owed: everything waiting, or only the orders already due or late. A bank reference marks it paid straight away.
 */
function PayModal({ mode, sellerId, picks, currency, onClose, onDone }: { mode: 'orders' | 'all'; sellerId?: string; picks: any[]; currency: string; onClose: () => void; onDone: () => void }) {
  const router = useRouter();
  const { busy, run } = useAction();
  const [scope, setScope] = useState<'due' | 'all'>('due');
  const [markPaid, setMarkPaid] = useState(false);
  const [reference, setReference] = useState('');
  const [paidOn, setPaidOn] = useState('');
  const [note, setNote] = useState('');
  const [pv, setPv] = useState<any>(null);
  useEffect(() => {
    if (mode !== 'all' || !sellerId) return;
    setPv(null);
    api(`/api/accounting/preview${qs({ sellerId, currency, dueOnly: scope === 'due' })}`).then(setPv).catch(() => setPv({ orderCount: 0 }));
  }, [mode, sellerId, currency, scope]);

  const bySeller = new Map<string, any[]>();
  for (const p of picks) bySeller.set(p.sellerId, [...(bySeller.get(p.sellerId) ?? []), p]);
  const early = picks.filter((p) => p.stage === 'HOLDING' || p.stage === 'COMING_SOON').length;
  const total = mode === 'orders' ? picks.reduce((n, p) => n + p.netMinor, 0) : pv?.netMinor ?? 0;
  const ready = mode === 'orders' ? picks.length > 0 : !!pv?.orderCount;
  const refOk = !markPaid || reference.trim().length >= 3;
  const common = { currency, ...(note.trim() ? { note: note.trim() } : {}), ...(markPaid ? { reference: reference.trim(), ...(paidOn ? { paidOn } : {}) } : {}) };

  const go = async () => {
    const made = await run(async () => {
      const out: any[] = [];
      if (mode === 'orders') for (const [id, rows] of bySeller) out.push(await api('/api/settlements', { body: { ...common, sellerId: id, orderIds: rows.map((r) => r.id) } }));
      else out.push(await api('/api/settlements', { body: { ...common, sellerId, dueOnly: scope === 'due' } }));
      return out;
    }, markPaid ? 'Payout paid' : 'Payout created');
    if (!made) return;
    onDone();
    if (made.length === 1) router.push(`/admin/settlements/${made[0].id}`);
  };

  return (
    <Modal title={mode === 'orders' ? `Pay ${picks.length} chosen order${picks.length === 1 ? '' : 's'}` : 'Pay the whole thing'} onClose={onClose}>
      {mode === 'all' && (
        <div className="mb-4 space-y-2 text-sm">
          <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={scope === 'due'} onChange={() => setScope('due')} /><span><b>Everything that is due or late</b><br /><span className="text-slate-500">Orders still being held stay for later.</span></span></label>
          <label className="flex items-start gap-2"><input type="radio" className="mt-1" checked={scope === 'all'} onChange={() => setScope('all')} /><span><b>Everything shipped so far</b><br /><span className="text-slate-500">Including orders that are not payable yet.</span></span></label>
        </div>
      )}
      <div className="mb-4 rounded-md bg-slate-50 p-3 text-sm">
        {mode === 'all' && !pv ? 'Working it out…' : !ready ? 'Nothing to pay.' : <>
          <div>{mode === 'orders' ? `${picks.length} order(s) · ${bySeller.size} vendor(s) · ${bySeller.size} payout(s) will be created` : `${pv.orderCount} order(s) · items ${money(pv.grossMinor, currency)} · commission ${money(pv.commissionMinor, currency)}`}</div>
          <div className="font-semibold">Vendor gets {money(total, currency)}</div>
          {mode === 'orders' && early > 0 && <div className="mt-1 text-amber-800">{early} of these are not payable yet (still inside the 21-day hold).</div>}
        </>}
      </div>
      <Field label="Note (optional)"><input className="input" value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <label className="mt-3 flex items-center gap-2 text-sm"><input type="checkbox" checked={markPaid} onChange={(e) => setMarkPaid(e.target.checked)} /> The bank transfer is already made. Mark it as paid now.</label>
      {markPaid && (
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Bank transfer reference"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
          <Field label="Date paid" hint="Empty means today."><input type="date" className="input" value={paidOn} onChange={(e) => setPaidOn(e.target.value)} /></Field>
        </div>
      )}
      {markPaid && bySeller.size > 1 && <p className="mt-2 text-xs text-amber-800">The same bank reference will be used for each vendor&apos;s payout. Make payouts one vendor at a time if they have separate references.</p>}
      <div className="mt-5 flex justify-end gap-2"><button className="btn-secondary" onClick={onClose}>Back</button><button className="btn-primary" disabled={busy || !ready || !refOk} onClick={go}>{markPaid ? 'Create and mark as paid' : 'Create payout'}</button></div>
    </Modal>
  );
}

/** Every vendor with the amount in each stage. Click a vendor to see their orders by stage. */
export function VendorStages({ currency }: { currency: string }) {
  const [search, setSearch] = useState('');
  const { sort, toggle } = useSort();
  const list = useLoad<any>(() => api(`/api/accounting/vendors${qs({ currency, search: search.trim(), sort })}`), [currency, search, sort]);
  const d = list.data;
  const cell = (r: any, stage: string) => {
    const c = r.stages[stage];
    return c.count ? <div className={`rounded px-2 py-1 ${LOOK[TONE_OF[stage]].tile} border`}><div className="font-medium">{money(c.netMinor, currency)}</div><div className="text-xs text-slate-500">{c.count} order{c.count === 1 ? '' : 's'}</div></div> : <span className="text-slate-300">-</span>;
  };
  return (
    <>
      <StageKey />
      <input className="input mb-3 max-w-xs" placeholder="Search vendor" value={search} onChange={(e) => setSearch(e.target.value)} />
      {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
      <Card className="!p-0">
        <Table sort={sort} onSort={toggle} empty={d && !d.rows.length ? 'No vendors.' : undefined}
          head={[{ label: 'Vendor', sort: 'seller' }, { label: 'Late', sort: 'late' }, { label: 'Due', sort: 'due' }, { label: 'Coming soon', sort: 'comingSoon' }, { label: 'Holding', sort: 'holding' }, { label: 'In a payout', sort: 'inPayout' }, { label: 'Paid', sort: 'paid' }, '']}>
          {d?.rows.map((r: any) => (
            <tr key={r.sellerId} className={r.stages.LATE.count ? 'bg-red-50/40' : r.stages.DUE.count ? 'bg-amber-50/40' : ''}>
              <td className="px-4 py-3 font-medium"><Link className="text-brand hover:underline" href={`/admin/accounting/${r.sellerId}`}>{r.seller}</Link>{r.sellerStatus === 'SUSPENDED' && <> <Badge tone="red">Suspended</Badge></>}</td>
              {['LATE', 'DUE', 'COMING_SOON', 'HOLDING', 'IN_PAYOUT', 'PAID'].map((s) => <td key={s} className="px-4 py-3">{cell(r, s)}</td>)}
              <td className="whitespace-nowrap px-4 py-3 text-right"><Link className="btn-secondary btn-sm" href={`/admin/accounting/${r.sellerId}`}>View payments</Link></td>
            </tr>
          ))}
        </Table>
      </Card>
    </>
  );
}
