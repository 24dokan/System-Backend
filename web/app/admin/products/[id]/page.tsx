'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Card, PageHeader, Spinner, StatusBadge, useLoad } from '@/components/ui';
import { ProductDetail } from '@/components/ProductDetail';

export default function ProductPage() {
  const { id } = useParams<{ id: string }>();
  const p = useLoad<any>(() => api(`/api/products/${id}`), [id]);
  if (p.error) return <div className="rounded bg-red-50 p-3 text-sm text-red-700">{p.error}</div>;
  if (!p.data) return <Spinner />;
  const d = p.data;
  return (
    <>
      <PageHeader title={d.name} subtitle={`${d.seller?.name ?? ''}${d.category?.name ? ' · ' + d.category.name : ''}`}
        actions={<>{<StatusBadge status={d.status} />}{(d.status === 'PENDING' || d.status === 'PENDING_REVISION') && <Link href="/admin/queue" className="btn-primary">Go to review queue</Link>}</>} />
      <Card><ProductDetail p={d} /></Card>
    </>
  );
}
