'use client';
import { PayInRinggit } from '@/components/currency';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Spinner, useAction } from '@/components/ui';
import { AddressForm, EMPTY_ADDRESS } from '@/components/account';
import { NeedLogin, PAY_LABEL } from '@/components/store';
import { money } from '@/lib/format';
import { clearRef, savedRef, storeApi, useCart, useCustomer } from '@/lib/store';

export default function Checkout() {
  const { user, loading, reload } = useCustomer();
  const cart = useCart();
  const router = useRouter();
  const { busy, run } = useAction();
  const [addressId, setAddressId] = useState('');
  const [adding, setAdding] = useState(false);
  const [method, setMethod] = useState<'COD' | 'BANK_TRANSFER'>('COD');
  const [note, setNote] = useState('');

  useEffect(() => { if (user && !addressId) setAddressId(user.addresses.find((a) => a.isDefault)?.id ?? user.addresses[0]?.id ?? ''); }, [user, addressId]);
  if (loading || cart.loading) return <Spinner />;
  if (!user) return <NeedLogin next="/checkout" />;
  const q = cart.quote;
  if (!q.sellers.length) return <div className="py-16 text-center"><p className="mb-4 text-slate-600">Your basket is empty.</p><Link href="/shop" className="btn-primary">Start shopping</Link></div>;
  if (q.hasProblems) return <div className="py-16 text-center"><p className="mb-4 text-slate-600">Some items in your basket changed. Please check them first.</p><Link href="/cart" className="btn-primary">Back to basket</Link></div>;

  const place = async () => {
    const r = await run(() => storeApi<any>('checkout', { body: { addressId, paymentMethod: method, note: note.trim() || undefined, affiliateCode: savedRef() } }));
    if (!r) return;
    clearRef();
    await cart.reload();
    router.replace(`/account/orders/${r.orders[0].number}?placed=${r.orders.map((o: any) => o.number).join(',')}`);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-6">
        <h1 className="text-xl font-semibold text-slate-900">Check out</h1>
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-3 font-semibold text-slate-900">Delivery address</h2>
          {user.addresses.length > 0 && !adding && (
            <div className="space-y-2">
              {user.addresses.map((a: any) => (
                <label key={a.id} className={`flex cursor-pointer gap-3 rounded border p-3 text-sm ${addressId === a.id ? 'border-brand bg-brand-soft/40' : 'border-slate-200'}`}>
                  <input type="radio" name="addr" checked={addressId === a.id} onChange={() => setAddressId(a.id)} />
                  <span><b>{a.recipient}</b> · {a.phone}<br />{[a.line1, a.line2].filter(Boolean).join(', ')}, {a.postcode} {a.city}, {a.state}</span>
                </label>
              ))}
              <button className="btn-secondary btn-sm" onClick={() => setAdding(true)}>Add another address</button>
            </div>
          )}
          {(adding || user.addresses.length === 0) && (
            <AddressForm initial={{ ...EMPTY_ADDRESS, recipient: user.name, phone: user.phone ?? '', isDefault: user.addresses.length === 0 }} onCancel={user.addresses.length ? () => setAdding(false) : undefined}
              onSaved={async (a) => { await reload(); setAddressId(a.id); setAdding(false); }} />
          )}
        </section>
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-3 font-semibold text-slate-900">Payment</h2>
          <div className="space-y-2 text-sm">
            {(['COD', 'BANK_TRANSFER'] as const).map((m) => (
              <label key={m} className={`flex cursor-pointer gap-3 rounded border p-3 ${method === m ? 'border-brand bg-brand-soft/40' : 'border-slate-200'}`}>
                <input type="radio" name="pay" checked={method === m} onChange={() => setMethod(m)} />
                <span><b>{PAY_LABEL[m]}</b><br /><span className="text-slate-500">{m === 'COD' ? 'Pay the courier when your parcel arrives.' : 'We show you our bank details after you place the order. The seller ships once we see your transfer.'}</span></span>
              </label>
            ))}
          </div>
        </section>
        <section className="rounded-lg border border-slate-200 bg-white p-4">
          <h2 className="mb-2 font-semibold text-slate-900">Note to the seller (optional)</h2>
          <textarea className="input" rows={2} maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
        </section>
      </div>
      <aside className="h-fit space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm lg:sticky lg:top-24">
        {q.sellers.map((g: any) => <div key={g.sellerId} className="flex justify-between"><span className="truncate pr-2">{g.sellerName} ({g.items.reduce((n: number, i: any) => n + i.qty, 0)})</span><span>{money(g.itemsMinor + g.shippingMinor)}</span></div>)}
        <div className="flex justify-between border-t border-slate-100 pt-2"><span>Items</span><span>{money(q.itemsMinor)}</span></div>
        <div className="flex justify-between"><span>Shipping</span><span>{money(q.shippingMinor)}</span></div>
        <div className="flex justify-between text-base font-semibold text-slate-900"><span>Total</span><span>{money(q.totalMinor)}</span></div>
        <PayInRinggit minor={q.totalMinor} />
        <button className="btn-primary w-full" disabled={busy || !addressId} onClick={place}>Place order</button>
        {q.sellers.length > 1 && <p className="text-xs text-slate-500">You will get {q.sellers.length} orders, one per seller.</p>}
      </aside>
    </div>
  );
}
