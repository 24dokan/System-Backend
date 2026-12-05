'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { PageHeader, useAction, useLoad } from '@/components/ui';
import { ListLayout, Pager, PagerBar, PanelField, Paged, Table, qs, useDebounced, useQuerySearch, useSort } from '@/components/inventory';
import { OrderBadge, SOURCES, SOURCE_LABEL, STATUS_LABEL, orderNo } from '@/components/orders';
import { date, money } from '@/lib/format';
import { useAuth } from '@/lib/auth';

export default function Orders() {
  const { can } = useAuth();
  const [status, setStatus] = useState('');
  const [source, setSource] = useState('');
  const [search, setSearch] = useState('');
  const [sellerId, setSellerId] = useState('');
  const sellers = useLoad<any[]>(() => api('/api/sellers/options'));
  const [page, setPage] = useState(1);
  const { sort, toggle } = useSort();
  const [picked, setPicked] = useState<string[]>([]);
  useQuerySearch(setSearch);
  const ds = useDebounced(search);
  const list = useLoad<Paged<any> & { counts: Record<string, number> }>(() => api(`/api/orders${qs({ status, source, sellerId, search: ds, sort, page, pageSize: 25 })}`), [status, source, sellerId, ds, page, sort]);
  const { busy, run } = useAction();
  const togglePick = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const act = async (step: 'pack' | 'ready' | 'ship') => {
    const r = await run(() => api<any>(`/api/orders/${step}`, { method: 'POST', body: { ids: picked } }));
    if (r) { alert(`${r.done} order(s) updated${r.skipped.length ? `. ${r.skipped.length} skipped: ${r.skipped[0].reason}` : ''}`); setPicked([]); list.reload(); }
  };
  const counts = list.data?.counts ?? {};
  const reset = () => { setStatus(''); setSource(''); setSellerId(''); setSearch(''); setPage(1); };
  return (
    <>
      <PageHeader title="Orders" subtitle="All orders from every marketplace, packed from our warehouse."
        actions={can('orders.manage') && <>
          <Link className="btn-secondary" href="/admin/orders/pick-list">Pick list</Link>
          <Link className="btn-secondary" href="/admin/orders/import">Bulk import</Link>
          <Link className="btn-primary" href="/admin/orders/new">Create order</Link></>} />
      <div className="mb-3 flex flex-wrap gap-2">
        {[['', 'All'], ...Object.entries(STATUS_LABEL)].map(([k, l]) => (
          <button key={k} className={status === k ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => { setStatus(k); setPage(1); setPicked([]); }}>
            {l}{k && counts[k] ? ` (${counts[k]})` : ''}
          </button>
        ))}
      </div>
      <ListLayout onReset={reset} panel={<>
        <PanelField label="Customer, order no., seller or SKU"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Seller"><select className="input" value={sellerId} onChange={(e) => { setSellerId(e.target.value); setPage(1); }}>
          <option value="">All sellers</option>{sellers.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></PanelField>
        <PanelField label="Source"><select className="input" value={source} onChange={(e) => { setSource(e.target.value); setPage(1); }}>
          <option value="">All sources</option>{SOURCES.map((x) => <option key={x} value={x}>{SOURCE_LABEL[x]}</option>)}</select></PanelField>
      </>}>
        <div className="flex flex-wrap items-center justify-between gap-3">
          {list.data ? <PagerBar page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} /> : <span />}
          {picked.length > 0 && can('orders.manage') && <div className="mb-3 flex items-center gap-2 text-sm">
            <span className="text-slate-500">{picked.length} selected</span>
            <button className="btn-secondary btn-sm" disabled={busy} onClick={() => act('pack')}>Mark packed</button>
            <button className="btn-secondary btn-sm" disabled={busy} onClick={() => act('ready')}>Ready for pickup</button>
            <button className="btn-primary btn-sm" disabled={busy} onClick={() => act('ship')}>Mark shipped</button></div>}
        </div>
        <Table head={[<input key="all" type="checkbox" aria-label="Select all" checked={!!list.data?.rows.length && picked.length === list.data.rows.length} onChange={(e) => setPicked(e.target.checked ? list.data!.rows.map((o) => o.id) : [])} />, { label: 'ID', sort: 'number' }, { label: 'Status', sort: 'status' }, { label: 'Date', sort: 'date' }, { label: 'Customer', sort: 'customer' }, { label: 'Seller', sort: 'seller' }, 'Items', { label: 'Shipping', sort: 'shipping' }, { label: 'Total', sort: 'total' }]}
          sort={sort} onSort={(f) => { toggle(f); setPage(1); }} empty={list.data && !list.data.rows.length ? 'No orders found.' : undefined}>
          {list.data?.rows.map((o) => (
            <tr key={o.id}>
              <td className="px-4 py-4"><input type="checkbox" aria-label="Select" checked={picked.includes(o.id)} onChange={() => togglePick(o.id)} /></td>
              <td className="px-4 py-4"><Link className="text-brand hover:underline" href={`/admin/orders/${o.id}`}>Order {orderNo(o.number)}</Link><div className="text-xs text-slate-400">{SOURCE_LABEL[o.source]}{o.externalRef ? ` · ${o.externalRef}` : ''}</div></td>
              <td className="px-4 py-4"><OrderBadge status={o.status} /></td>
              <td className="px-4 py-4 text-slate-600">{date(o.placedAt)}</td>
              <td className="px-4 py-4">{o.customerName}</td><td className="px-4 py-4">{o.seller}<div className="text-xs text-slate-400">{o.warehouse}</div></td>
              <td className="px-4 py-4">{o.itemCount}</td><td className="px-4 py-4 text-right">{money(o.shippingMinor, o.currency)}</td><td className="px-4 py-4 text-right font-medium">{money(o.totalMinor, o.currency)}{o.currency !== 'MYR' && <div className="text-xs font-normal text-slate-400">{o.currency}</div>}</td>
            </tr>
          ))}
        </Table>
        {list.data && <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
      </ListLayout>
    </>
  );
}
