'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { date } from '@/lib/format';
import { Card, Empty, PageHeader, Spinner, StatusBadge, useLoad } from '@/components/ui';
import { Table, useSort } from '@/components/inventory';

const STATUSES = ['', 'DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'PENDING_REVISION'];

export default function Products() {
  const [status, setStatus] = useState('');
  const [page, setPage] = useState(1);
  const { sort, toggle } = useSort();
  const { data, loading } = useLoad<any>(() => api(`/api/products?page=${page}&pageSize=15${status ? `&status=${status}` : ''}${sort ? `&sort=${sort}` : ''}`), [status, page, sort]);
  // Without a paid package a product can be drafted but never submitted, so say that before the draft is written.
  const plan = useLoad<any>(() => api('/api/subscriptions/usage'));

  return (
    <>
      <PageHeader title="My products" actions={<>
        <Link className="btn-secondary" href="/seller/pictures">Bulk pictures</Link>
        <Link className="btn-primary" href="/seller/products/new">Add product</Link>
      </>} />
      {plan.data && !plan.data.package && (
        <div className="mb-4 rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <b>No package yet.</b> You can write drafts, but a product can only be sent for review once a package is paid for and switched on.
          <Link href="/seller/plan" className="ml-1 font-medium underline">Choose a package</Link>.
        </div>
      )}
      <div className="mb-4 flex gap-3">
        <select className="input max-w-xs" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}>
          {STATUSES.map((s) => <option key={s} value={s}>{s ? s.replace('_', ' ').toLowerCase() : 'All statuses'}</option>)}
        </select>
      </div>
      <Card className="!p-0">
        {loading || !data ? <Spinner /> : data.items.length === 0 ? <Empty>No products yet. <Link className="text-brand" href="/seller/products/new">Add your first product</Link></Empty> : (
          <Table sort={sort} onSort={(f) => { toggle(f); setPage(1); }} head={[{ label: 'Code' }, { label: 'Product', sort: 'name' }, { label: 'Category', sort: 'category' }, { label: 'Variations', sort: 'variations' }, { label: 'Status', sort: 'status' }, { label: 'Created', sort: 'created' }]}>
              {data.items.map((p: any) => (
                <tr key={p.id}>
                  <td className="px-4 py-3 font-mono text-xs text-slate-600">{p.code}</td>
                  <td className="px-4 py-3"><Link className="font-medium text-brand hover:underline" href={`/seller/products/${p.id}`}>{p.name}</Link></td>
                  <td className="px-4 py-3">{p.category?.name}</td><td className="px-4 py-3">{p._count.skus}</td><td className="px-4 py-3"><StatusBadge status={p.status} /></td><td className="px-4 py-3 text-slate-500">{date(p.createdAt)}</td>
                </tr>
              ))}
          </Table>
        )}
      </Card>
      {data && data.total > data.pageSize && (
        <div className="mt-4 flex items-center justify-between text-sm">
          <span className="text-slate-500">{data.total} products</span>
          <div className="flex gap-2">
            <button className="btn-secondary btn-sm" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
            <button className="btn-secondary btn-sm" disabled={page * data.pageSize >= data.total} onClick={() => setPage(page + 1)}>Next</button>
          </div>
        </div>
      )}
    </>
  );
}
