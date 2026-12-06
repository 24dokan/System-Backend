'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { api } from '@/lib/api';
import { Lifecycle } from '@/components/payouts';
import { PageHeader, useLoad } from '@/components/ui';

/** One vendor's payments, by stage. Pay chosen orders, or the whole thing. */
export default function VendorPayments() {
  const { sellerId } = useParams<{ sellerId: string }>();
  const seller = useLoad<any>(() => api(`/api/sellers/${sellerId}`).catch(() => null), [sellerId]);
  return (
    <>
      <PageHeader title={seller.data?.name ?? 'Vendor payments'} subtitle="Their shipped orders by lifecycle stage. Tick orders to pay them one by one, or pay the whole thing."
        actions={<Link className="btn-secondary" href={`/admin/settlements?sellerId=${sellerId}`}>Payout records</Link>} />
      <Lifecycle admin sellerId={sellerId} />
    </>
  );
}
