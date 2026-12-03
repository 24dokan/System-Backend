'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Spinner, useLoad } from '@/components/ui';
import { Grid, Pager, ProductCard } from '@/components/store';
import { StoreHeaderCard } from '@/components/StoreCard';
import { storeApi } from '@/lib/store';

const SORTS: [string, string][] = [['newest', 'Newest'], ['price_asc', 'Price: low to high'], ['price_desc', 'Price: high to low']];

export default function StorePage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState('newest');
  const s = useLoad<any>(() => storeApi(`sellers/${encodeURIComponent(slug)}`), [slug]);
  const items = useLoad<any>(() => storeApi(`products?sellerSlug=${encodeURIComponent(slug)}&sort=${sort}&page=${page}&pageSize=24`), [slug, page, sort]);
  useEffect(() => { if (s.data) document.title = s.data.metaTitle || `${s.data.name} - 24Dokan`; }, [s.data]);
  if (s.loading && !s.data) return <Spinner />;
  if (!s.data) return <p className="py-16 text-center text-slate-500">{s.error || 'Store not found.'}</p>;
  return (
    <div>
      <StoreHeaderCard s={s.data} />
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-slate-900">Products</h2>
        <select className="input w-auto" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }} aria-label="Sort by">{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
      {!items.data ? <Spinner /> : (
        <>
          <Grid>{items.data.rows.map((p: any) => <ProductCard key={p.id} p={p} />)}</Grid>
          <Pager page={items.data.page} pageSize={items.data.pageSize} total={items.data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
