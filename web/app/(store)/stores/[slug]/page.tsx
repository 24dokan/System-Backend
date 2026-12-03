'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Spinner, useLoad } from '@/components/ui';
import { Grid, Pager, Pic, ProductCard } from '@/components/store';
import { storeApi } from '@/lib/store';

export default function StorePage() {
  const { slug } = useParams<{ slug: string }>();
  const [page, setPage] = useState(1);
  const s = useLoad<any>(() => storeApi(`sellers/${encodeURIComponent(slug)}`), [slug]);
  const items = useLoad<any>(() => storeApi(`products?sellerSlug=${encodeURIComponent(slug)}&page=${page}&pageSize=24`), [slug, page]);
  useEffect(() => { if (s.data) document.title = s.data.metaTitle || `${s.data.name} - 24Dokan`; }, [s.data]);
  if (s.loading && !s.data) return <Spinner />;
  if (!s.data) return <p className="py-16 text-center text-slate-500">{s.error || 'Store not found.'}</p>;
  return (
    <div>
      <div className="mb-6 flex items-center gap-4 rounded-lg border border-slate-200 bg-white p-5">
        <Pic id={s.data.logoMediaId} className="h-16 w-16 rounded-full" alt="" />
        <div><h1 className="text-xl font-semibold text-slate-900">{s.data.name}</h1><div className="text-sm text-slate-500">{s.data.productCount} product{s.data.productCount === 1 ? '' : 's'}</div></div>
      </div>
      {!items.data ? <Spinner /> : (
        <>
          <Grid>{items.data.rows.map((p: any) => <ProductCard key={p.id} p={p} />)}</Grid>
          <Pager page={items.data.page} pageSize={items.data.pageSize} total={items.data.total} onPage={setPage} />
        </>
      )}
    </div>
  );
}
