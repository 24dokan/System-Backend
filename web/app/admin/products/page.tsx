'use client';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { Badge, PageHeader, StatusBadge, useLoad } from '@/components/ui';
import { ListLayout, PagerBar, PanelField, Table, qs, useDebounced, useQuerySearch, useSort } from '@/components/inventory';
import Thumb from '@/components/Thumb';
import { flattenCategories, money } from '@/lib/format';
import { useAuth } from '@/lib/auth';
import { WorkAsPicker } from '@/components/WorkAs';

const STATUSES = ['DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'PENDING_REVISION', 'SUSPENDED'];

export default function AllProducts() {
  const { can } = useAuth();
  const [picking, setPicking] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [sellerId, setSeller] = useState('');
  const [categoryId, setCategory] = useState('');
  const [page, setPage] = useState(1);
  const { sort, toggle } = useSort();
  useQuerySearch(setSearch);
  const s = useDebounced(search);
  const sellers = useLoad<any[]>(() => api('/api/sellers/options'));
  const cats = useLoad<any[]>(() => api('/api/categories'));
  const list = useLoad<any>(() => api(`/api/products${qs({ search: s, status, sellerId, categoryId, sort, page, pageSize: 25 })}`), [s, status, sellerId, categoryId, page, sort]);
  const reset = () => { setSearch(''); setStatus(''); setSeller(''); setCategory(''); setPage(1); };
  const d = list.data;
  return (
    <>
      <PageHeader title="All products" subtitle="Every product from every seller, in any state. Use the review queue to approve new ones." actions={can('sellers.act_as') && <button className="btn-primary" onClick={() => setPicking(true)}>Add a product for a seller</button>} />
      {picking && <WorkAsPicker title="Add a product for a seller" next="/seller/products/new" sellers={sellers.data ?? []} onClose={() => setPicking(false)} />}
      <ListLayout onReset={reset} panel={<>
        <PanelField label="Name, SKU or seller"><input className="input" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1); }} /></PanelField>
        <PanelField label="Status"><select className="input" value={status} onChange={(e) => { setStatus(e.target.value); setPage(1); }}><option value="">All</option>{STATUSES.map((x) => <option key={x} value={x}>{x.replace('_', ' ').toLowerCase()}</option>)}</select></PanelField>
        <PanelField label="Seller"><select className="input" value={sellerId} onChange={(e) => { setSeller(e.target.value); setPage(1); }}><option value="">All</option>{sellers.data?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></PanelField>
        <PanelField label="Category"><select className="input" value={categoryId} onChange={(e) => { setCategory(e.target.value); setPage(1); }}><option value="">All</option>{flattenCategories(cats.data ?? []).map((c) => <option key={c.id} value={c.id}>{'— '.repeat(c.depth)}{c.label}</option>)}</select></PanelField>
      </>}>
        {list.error && <div className="mb-3 rounded bg-red-50 p-3 text-sm text-red-700">{list.error}</div>}
        {d && <PagerBar page={d.page} pageSize={d.pageSize} total={d.total} onPage={setPage} />}
        <Table sort={sort} onSort={(f) => { toggle(f); setPage(1); }} head={[{ label: 'Product', sort: 'name' }, { label: 'Seller', sort: 'seller' }, { label: 'Category', sort: 'category' }, { label: 'Status', sort: 'status' }, { label: 'Variations', sort: 'variations' }, 'Price', 'In stock']} empty={d && !d.items.length ? 'No products match.' : undefined}>
          {d?.items.map((p: any) => (
            <tr key={p.id}>
              <td className="px-4 py-3"><Link href={`/admin/products/${p.id}`} className="flex items-center gap-3"><Thumb mediaId={p.media?.[0]?.mediaId} size={44} /><span className="font-medium text-brand">{p.name}</span></Link></td>
              <td className="px-4 py-3">{p.seller?.name ?? '-'}</td>
              <td className="px-4 py-3">{p.category?.name ?? '-'}</td>
              <td className="px-4 py-3"><StatusBadge status={p.status} /></td>
              <td className="px-4 py-3">{p._count?.skus ?? p.skus?.length ?? 0}</td>
              <td className="px-4 py-3">{p.minPriceMinor == null ? '-' : p.minPriceMinor === p.maxPriceMinor ? money(p.minPriceMinor) : `${money(p.minPriceMinor)} – ${money(p.maxPriceMinor)}`}</td>
              <td className="px-4 py-3"><Badge tone={p.sellableStock > 0 ? 'green' : 'red'}>{p.sellableStock ?? 0}</Badge></td>
            </tr>
          ))}
        </Table>
      </ListLayout>
    </>
  );
}
