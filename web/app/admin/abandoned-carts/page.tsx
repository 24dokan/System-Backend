'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api } from '@/lib/api';
import { Badge, Modal, PageHeader, Spinner, useAction, useLoad } from '@/components/ui';
import { ListLayout, PagerBar, PanelField, Table, qs, useDebounced } from '@/components/inventory';
import { Tile } from '@/components/accounting';
import { useAuth } from '@/lib/auth';
import { date, money } from '@/lib/format';

const idle = (h: number) => (h >= 48 ? `${Math.floor(h / 24)} days` : `${h} hours`);

export default function Abandoned() {
  const { can } = useAuth();
  const [hours, setHours] = useState('24');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [open, setOpen] = useState<string | null>(null);
  const s = useDebounced(search);
  useEffect(() => { const v = new URLSearchParams(window.location.search).get('cart'); if (v) setOpen(v); }, []);
  const list = useLoad<any>(() => api(`/api/carts/abandoned${qs({ hours, search: s, page, pageSize: 25 })}`), [hours, s, page]);
  const d = list.data;
  return (
    <>
      <PageHeader title="Abandoned carts" subtitle="Baskets with items that nobody has touched for a while. Remind the shopper to finish buying." />
      {d && <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-3"><Tile label="Abandoned baskets" value={d.total.toLocaleString()} /><Tile label="Value left behind" value={money(d.totalValueMinor)} /></div>}
      <ListLayout onReset={() => { setHours('24'); setSearch(''); setPage(1); }} panel={<>
        <PanelField label="Customer or email"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Untouched for"><select className="input" value={hours} onChange={(e) => { setHours(e.target.value); setPage(1); }}><option value="1">1 hour or more</option><option value="24">1 day or more</option><option value="72">3 days or more</option><option value="168">7 days or more</option></select></PanelField>
      </>}>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        {d && <PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
        <Table head={['Shopper', 'Items', 'Value', 'Untouched for', 'Reminders', '']} empty={d && !d.rows.length ? 'No abandoned baskets.' : undefined}>
          {d?.rows.map((r: any) => (
            <tr key={r.id}>
              <td className="px-4 py-3">{r.customer ? <Link className="font-medium text-brand" href={`/admin/customers/${r.customer.id}`}>{r.who}</Link> : <span className="font-medium">{r.who}</span>}<div className="text-xs text-slate-500">{r.contact ?? 'No email known'}</div></td>
              <td className="px-4 py-3">{r.itemCount}</td><td className="px-4 py-3">{money(r.valueMinor)}</td><td className="px-4 py-3">{idle(r.idleHours)}</td>
              <td className="px-4 py-3">{r.remindersSent ? <Badge tone="blue">{r.remindersSent} sent</Badge> : <span className="text-slate-400">None</span>}</td>
              <td className="px-4 py-3 text-right"><button className="btn-secondary btn-sm" onClick={() => setOpen(r.id)}>View</button></td>
            </tr>
          ))}
        </Table>
      </ListLayout>
      {open && <CartModal id={open} canRemind={can('customers.manage')} onClose={() => setOpen(null)} onChanged={() => list.reload()} />}
    </>
  );
}

function CartModal({ id, canRemind, onClose, onChanged }: { id: string; canRemind: boolean; onClose: () => void; onChanged: () => void }) {
  const c = useLoad<any>(() => api(`/api/carts/${id}`), [id]);
  const { busy, run } = useAction();
  const remind = async () => { if (await run(() => api(`/api/carts/${id}/remind`, { method: 'POST' }), 'Reminder recorded')) { c.reload(); onChanged(); } };
  const d = c.data;
  return (
    <Modal title="Basket" onClose={onClose} wide>
      {c.error && <div className="rounded bg-red-50 p-3 text-sm text-red-700">{c.error}</div>}
      {!d ? !c.error && <Spinner /> : <>
        <p className="mb-3 text-sm text-slate-600">{d.customer ? `${d.customer.name} (${d.customer.email})` : d.email ?? 'Guest, no email'} · last changed {date(d.updatedAt)} · {d.status === 'CONVERTED' ? 'bought' : 'not bought'}</p>
        <Table head={['SKU', 'Product', 'Qty', 'Price', 'Total']}>
          {d.items.map((i: any) => <tr key={i.id}><td className="px-4 py-3 font-mono">{i.code}</td><td className="px-4 py-3">{i.product}</td><td className="px-4 py-3">{i.qty}</td><td className="px-4 py-3">{money(i.unitPriceMinor)}</td><td className="px-4 py-3">{money(i.unitPriceMinor * i.qty)}</td></tr>)}
        </Table>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="text-sm"><b>Total {money(d.valueMinor)}</b>{d.remindersSent > 0 && <span className="ml-3 text-slate-500">Reminded {d.remindersSent} time(s), last {date(d.lastReminderAt)}</span>}</div>
          {canRemind && d.status === 'ACTIVE' && <button className="btn-primary" disabled={busy} onClick={remind}>Record a reminder</button>}
        </div>
        <p className="mt-2 text-xs text-slate-500">Reminders are recorded here. The email itself is sent once the email service is connected.</p>
      </>}
    </Modal>
  );
}
