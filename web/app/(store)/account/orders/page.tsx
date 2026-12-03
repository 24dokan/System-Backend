'use client';
import Link from 'next/link';
import { useState } from 'react';
import { Spinner, useLoad } from '@/components/ui';
import { NeedLogin, ORDER_LABEL, PAY_LABEL, Pager } from '@/components/store';
import { date, money } from '@/lib/format';
import { orderNo } from '@/components/orders';
import { storeApi, useCustomer } from '@/lib/store';

export default function Orders() {
  const { user, loading } = useCustomer();
  const [page, setPage] = useState(1);
  const r = useLoad<any>(() => (user ? storeApi(`orders?page=${page}`) : Promise.resolve(null)), [user?.id, page]);
  if (loading) return <Spinner />;
  if (!user) return <NeedLogin next="/account/orders" />;
  if (!r.data) return r.error ? <p className="text-red-600">{r.error}</p> : <Spinner />;
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-4 text-xl font-semibold text-slate-900">My orders</h1>
      {r.data.rows.length === 0 ? <div className="rounded-lg border border-dashed border-slate-300 bg-white p-10 text-center text-slate-500">No orders yet. <Link href="/shop">Start shopping</Link></div> : (
        <ul className="space-y-3">
          {r.data.rows.map((o: any) => (
            <li key={o.id}>
              <Link href={`/account/orders/${o.number}`} className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-4 text-slate-700 hover:shadow-sm">
                <div className="min-w-0">
                  <div className="font-medium text-slate-900">Order {orderNo(o.number)} <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-normal">{ORDER_LABEL[o.status] ?? o.status}</span></div>
                  <div className="truncate text-sm text-slate-500">{o.firstItem}{o.itemCount > 1 ? ` and ${o.itemCount - 1} more` : ''} · {o.seller}</div>
                  <div className="text-xs text-slate-400">{date(o.placedAt)} · {o.paymentMethod ? PAY_LABEL[o.paymentMethod] : ''}{o.paymentMethod === 'BANK_TRANSFER' && !o.paidAt && o.status !== 'CANCELLED' ? ' · waiting for payment' : ''}</div>
                </div>
                <div className="font-semibold text-slate-900">{money(o.totalMinor)}</div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pager page={r.data.page} pageSize={r.data.pageSize} total={r.data.total} onPage={setPage} />
    </div>
  );
}
