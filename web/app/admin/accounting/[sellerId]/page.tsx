'use client';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useState } from 'react';
import { api } from '@/lib/api';
import { useActiveCurrencies } from '@/components/currency';
import { Lifecycle } from '@/components/payouts';
import { PageHeader, useLoad } from '@/components/ui';

/** One vendor's payments, by stage. Pay chosen orders, or the whole thing. */
export default function VendorPayments() {
  const { sellerId } = useParams<{ sellerId: string }>();
  const [currency, setCurrency] = useState('MYR');
  const currencies = useActiveCurrencies();
  const seller = useLoad<any>(() => api(`/api/sellers/${sellerId}`).catch(() => null), [sellerId]);
  return (
    <>
      <PageHeader title={seller.data?.name ?? 'Vendor payments'} subtitle="Their shipped orders by payout stage. Tick orders to pay them one by one, or pay the whole thing."
        actions={<>
          {currencies.length > 1 && <select className="input w-auto" aria-label="Currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>{currencies.map((c) => <option key={c.code} value={c.code}>{c.code}</option>)}</select>}
          <Link className="btn-secondary" href={`/admin/settlements?sellerId=${sellerId}`}>Payout records</Link></>} />
      <Lifecycle admin sellerId={sellerId} currency={currency} />
    </>
  );
}
