'use client';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { Spinner, useAction, useLoad } from '@/components/ui';
import { NeedLogin, ORDER_LABEL, PAY_LABEL } from '@/components/store';
import { orderNo } from '@/components/orders';
import { date, money } from '@/lib/format';
import { storeApi, useCustomer } from '@/lib/store';

const EVENT: Record<string, string> = { CREATED: 'Order placed', PAID: 'Payment received', PACKED: 'Packed', READY_FOR_PICKUP: 'Ready for the courier', SHIPPED: 'Shipped', CANCELLED: 'Cancelled' };

function Detail() {
  const { number } = useParams<{ number: string }>();
  const placed = useSearchParams().get('placed');
  const { user, loading } = useCustomer();
  const { busy, run } = useAction();
  const o = useLoad<any>(() => (user ? storeApi(`orders/${number}`) : Promise.resolve(null)), [user?.id, number]);
  if (loading) return <Spinner />;
  if (!user) return <NeedLogin next={`/account/orders/${number}`} />;
  if (!o.data) return o.error ? <p className="text-red-600">{o.error}</p> : <Spinner />;
  const d = o.data;
  const placedNos = placed ? placed.split(',').filter((n) => /^\d+$/.test(n)) : [];
  return (
    <div className="mx-auto max-w-3xl space-y-4">
      {placedNos.length > 0 && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
          <b>Thank you! Your order was placed.</b>
          {placedNos.length > 1 && <> It was split into {placedNos.length} orders, one per seller: {placedNos.map((n, i) => <span key={n}>{i ? ', ' : ''}<Link href={`/account/orders/${n}`}>{orderNo(Number(n))}</Link></span>)}.</>}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold text-slate-900">Order {orderNo(d.number)}</h1>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm">{ORDER_LABEL[d.status] ?? d.status}</span>
      </div>
      {d.bank && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          <b>Please transfer {money(d.totalMinor)}</b> to:
          <dl className="mt-2 grid grid-cols-[8rem_1fr] gap-y-1">
            <dt>Bank</dt><dd>{d.bank.bankName}</dd><dt>Account name</dt><dd>{d.bank.accountName}</dd><dt>Account number</dt><dd className="font-mono">{d.bank.accountNumber}</dd>
            <dt>Reference</dt><dd className="font-mono">{orderNo(d.number)}</dd>
          </dl>
          {d.bank.referenceHint && <p className="mt-2">{d.bank.referenceHint}</p>}
          <p className="mt-2">The seller ships after we confirm your transfer.</p>
        </div>
      )}
      <section className="rounded-lg border border-slate-200 bg-white">
        <div className="border-b border-slate-100 px-4 py-2 text-sm">Sold by <Link href={`/stores/${d.seller.slug}`}>{d.seller.name}</Link> · {date(d.placedAt)}</div>
        <ul className="divide-y divide-slate-100">
          {d.items.map((i: any) => (
            <li key={i.id} className="flex justify-between gap-3 p-4 text-sm"><div><div className="text-slate-800">{i.productName}</div>{i.variationLabel && <div className="text-xs text-slate-500">{i.variationLabel}</div>}<div className="text-xs text-slate-500">{money(i.unitPriceMinor)} x {i.qty}</div></div><div>{money(i.unitPriceMinor * i.qty)}</div></li>
          ))}
        </ul>
        <div className="space-y-1 border-t border-slate-100 p-4 text-right text-sm">
          <div>Items {money(d.itemsMinor)}</div><div>Shipping {money(d.shippingMinor)}</div>
          <div className="text-base font-semibold text-slate-900">Total {money(d.totalMinor)}</div>
        </div>
      </section>
      <div className="grid gap-4 sm:grid-cols-2">
        <section className="rounded-lg border border-slate-200 bg-white p-4 text-sm"><h2 className="mb-1 font-semibold text-slate-900">Delivery</h2><div className="font-medium">{d.customerName}</div><div>{d.customerPhone}</div><div className="whitespace-pre-line text-slate-600">{d.address}</div>
          {(d.courier || d.trackingNo) && <div className="mt-2 text-slate-500">Courier {d.courier || '-'}{d.trackingNo ? ` · tracking ${d.trackingNo}` : ''}</div>}</section>
        <section className="rounded-lg border border-slate-200 bg-white p-4 text-sm"><h2 className="mb-1 font-semibold text-slate-900">Payment</h2>{d.paymentMethod ? PAY_LABEL[d.paymentMethod] : '-'}
          {d.paymentMethod === 'BANK_TRANSFER' && <div className={d.paidAt ? 'text-green-700' : 'text-amber-700'}>{d.paidAt ? `Received ${date(d.paidAt)}` : 'Waiting for your transfer'}</div>}</section>
      </div>
      <section className="rounded-lg border border-slate-200 bg-white p-4 text-sm"><h2 className="mb-2 font-semibold text-slate-900">Progress</h2>
        <ol className="space-y-1">{d.events.map((e: any, i: number) => <li key={i} className="flex justify-between"><span>{EVENT[e.action] ?? e.action}</span><span className="text-slate-500">{date(e.createdAt)}</span></li>)}</ol></section>
      {d.canCancel && <button className="btn-danger" disabled={busy} onClick={async () => { if (confirm('Cancel this order?') && (await run(() => storeApi<any>(`orders/${number}/cancel`, { body: {} }), 'Order cancelled'))) o.reload(); }}>Cancel order</button>}
      <div><Link href="/account/orders">Back to my orders</Link></div>
    </div>
  );
}
export default function OrderPage() { return <Suspense fallback={<Spinner />}><Detail /></Suspense>; }
