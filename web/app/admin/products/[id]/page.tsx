'use client';
/**
 * A product seen from the back office. Staff who may manage products get the same editor the seller has,
 * working on that seller's behalf; everyone else sees the read-only details.
 */
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { Card, PageHeader, Spinner, StatusBadge, useLoad } from '@/components/ui';
import { ProductDetail } from '@/components/ProductDetail';
import { ProductEditor } from '@/components/ProductEditor';

export default function AdminProductPage() {
  const { id } = useParams<{ id: string }>();
  const { can } = useAuth();
  const p = useLoad<any>(() => api(`/api/products/${id}`), [id]);
  if (p.error) return <div className="rounded bg-red-50 p-3 text-sm text-red-700">{p.error}</div>;
  if (!p.data) return <Spinner />;
  const d = p.data;
  if (can('products.manage')) {
    return (
      <>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-slate-600">Editing for <b>{d.seller?.name}</b>. Everything you change is saved on their account and recorded under your name.</span>
          <Link href="/admin/products" className="btn-secondary btn-sm">All products</Link>
        </div>
        <ProductEditor id={id} sellerId={d.sellerId} />
      </>
    );
  }
  return (
    <>
      <PageHeader title={d.name} subtitle={`${d.seller?.name ?? ''}${d.category?.name ? ' · ' + d.category.name : ''}`}
        actions={<>{<StatusBadge status={d.status} />}{(d.status === 'PENDING' || d.status === 'PENDING_REVISION') && <Link href="/admin/queue" className="btn-primary">Go to review queue</Link>}</>} />
      <Card><ProductDetail p={d} /></Card>
    </>
  );
}
