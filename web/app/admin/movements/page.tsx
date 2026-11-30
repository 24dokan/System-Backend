'use client';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, PageHeader, useLoad } from '@/components/ui';
import { ListLayout, Pager, PagerBar, PanelField, Paged, Table, qs, useDebounced } from '@/components/inventory';
import { date } from '@/lib/format';

const TYPES = ['RECEIVED', 'RESERVED', 'RELEASED', 'SHIPPED', 'RETURNED', 'RESTOCKED', 'DAMAGED', 'ADJUSTED'];
const tone: Record<string, string> = { RECEIVED: 'green', RETURNED: 'green', RESTOCKED: 'green', RESERVED: 'blue', RELEASED: 'gray', SHIPPED: 'purple', DAMAGED: 'red', ADJUSTED: 'red' };
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

export default function Movements() {
  const [search, setSearch] = useState('');
  const [type, setType] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [page, setPage] = useState(1);
  const ds = useDebounced(search);
  const list = useLoad<Paged<any>>(() => api(`/api/stock/movements${qs({ search: ds, type, from, to: to ? `${to}T23:59:59` : '', page, pageSize: 30 })}`), [ds, type, from, to, page]);
  const reset = () => { setSearch(''); setType(''); setFrom(''); setTo(''); setPage(1); };
  return (
    <>
      <PageHeader title="Stock movements" subtitle="A full history of every change to stock. Entries cannot be edited." />
      <ListLayout onReset={reset} panel={<>
        <PanelField label="SKU or order no."><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Type"><select className="input" value={type} onChange={(e) => { setType(e.target.value); setPage(1); }}>
          <option value="">All types</option>{TYPES.map((t) => <option key={t} value={t}>{t[0] + t.slice(1).toLowerCase()}</option>)}</select></PanelField>
        <PanelField label="From"><input type="date" className="input" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="To"><input type="date" className="input" value={to} onChange={(e) => { setTo(e.target.value); setPage(1); }} /></PanelField>
      </>}>
        {list.data && <PagerBar page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
        <Table head={['When', 'Type', 'SKU', 'Warehouse', 'Shelf', 'On hand', 'Reserved', 'On hand after', 'Reference', 'By']} empty={list.data && !list.data.rows.length ? 'No movements found.' : undefined}>
          {list.data?.rows.map((r) => (
            <tr key={r.id}>
              <td className="px-4 py-4 text-slate-500">{date(r.createdAt)}</td>
              <td className="px-4 py-4"><Badge tone={tone[r.type] ?? 'gray'}>{r.type[0] + r.type.slice(1).toLowerCase()}</Badge></td>
              <td className="px-4 py-4 font-mono">{r.sku}</td><td className="px-4 py-4">{r.warehouse}</td><td className="px-4 py-4">{r.location || '-'}</td>
              <td className="px-4 py-4">{r.onHandDelta ? signed(r.onHandDelta) : '-'}</td><td className="px-4 py-4">{r.reservedDelta ? signed(r.reservedDelta) : '-'}</td>
              <td className="px-4 py-4">{r.onHandAfter}</td><td className="px-4 py-4 font-mono">{r.ref ?? ''}{r.note ? <span className="ml-2 font-sans text-xs text-slate-400">{r.note}</span> : null}</td>
              <td className="px-4 py-4">{r.by}</td>
            </tr>
          ))}
        </Table>
        {list.data && <Pager page={list.data.page} pageSize={list.data.pageSize} total={list.data.total} onPage={setPage} />}
      </ListLayout>
    </>
  );
}
