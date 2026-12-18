'use client';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Spinner, useAction } from '@/components/ui';
import { Pic, Price } from '@/components/store';
import { money } from '@/lib/format';
import { useCart } from '@/lib/store';

const PROBLEM: Record<string, string> = { UNAVAILABLE: 'No longer for sale', OUT_OF_STOCK: 'Sold out', NOT_ENOUGH: 'Not enough in stock' };

export default function CartPage() {
  const { quote: q, loading, set } = useCart();
  const router = useRouter();
  const { busy, run } = useAction();
  if (loading) return <Spinner />;
  if (!q.sellers.length) return <div className="py-16 text-center"><p className="mb-4 text-slate-600">Your basket is empty.</p><Link href="/shop" className="btn-primary">Start shopping</Link></div>;
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_20rem]">
      <div className="space-y-4">
        <h1 className="text-xl font-semibold text-slate-900">Your basket</h1>
        {q.sellers.map((g: any) => (
          <section key={g.sellerId} className="rounded-lg border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-4 py-2 text-sm font-medium text-slate-800">{g.sellerName}</div>
            <ul className="divide-y divide-slate-100">
              {g.items.map((i: any) => (
                <li key={i.skuId} className="flex gap-3 p-4">
                  <Link href={`/p/${i.slug || i.productId}`}><Pic id={i.mediaId} fit className="h-20 w-20 shrink-0 rounded border border-slate-100 bg-white" /></Link>
                  <div className="min-w-0 flex-1">
                    <Link href={`/p/${i.slug || i.productId}`} className="line-clamp-2 text-sm text-slate-800">{i.productName}</Link>
                    {i.variation && <div className="text-xs text-slate-500">{i.variation}</div>}
                    {i.problem && <div className="mt-1 text-xs font-medium text-red-600">{PROBLEM[i.problem]}{i.problem === 'NOT_ENOUGH' ? ` (only ${i.available} left)` : ''}</div>}
                    <div className="mt-2 flex items-center gap-3">
                      <div className="flex items-center rounded border border-slate-300">
                        <button className="px-2.5 py-1" disabled={busy} onClick={() => run(() => set(i.skuId, i.qty - 1))} aria-label="Fewer">-</button>
                        <span className="w-7 text-center text-sm">{i.qty}</span>
                        <button className="px-2.5 py-1" disabled={busy || (i.available > 0 && i.qty >= i.available)} onClick={() => run(() => set(i.skuId, i.qty + 1))} aria-label="More">+</button>
                      </div>
                      <button className="text-xs text-slate-500 underline" disabled={busy} onClick={() => run(() => set(i.skuId, 0))}>Remove</button>
                    </div>
                  </div>
                  <div className="text-right text-sm"><Price now={i.unitPriceMinor} was={i.compareAtMinor} /><div className="mt-1 text-slate-500">{money(i.lineMinor)}</div></div>
                </li>
              ))}
            </ul>
            <div className="flex justify-between border-t border-slate-100 px-4 py-2 text-sm text-slate-600">
              <span>{g.shippingMinor === 0 ? 'Free shipping' : `Shipping ${money(g.shippingMinor)}`}</span>
              {g.freeShippingGapMinor > 0 && <span>Add {money(g.freeShippingGapMinor)} more from this seller for free shipping</span>}
            </div>
          </section>
        ))}
      </div>
      <aside className="h-fit space-y-2 rounded-lg border border-slate-200 bg-white p-4 text-sm lg:sticky lg:top-24">
        <div className="flex justify-between"><span>Items ({q.itemCount})</span><span>{money(q.itemsMinor)}</span></div>
        <div className="flex justify-between"><span>Shipping</span><span>{money(q.shippingMinor)}</span></div>
        <div className="flex justify-between border-t border-slate-100 pt-2 text-base font-semibold text-slate-900"><span>Total</span><span>{money(q.totalMinor)}</span></div>
        {q.hasProblems && <p className="text-xs text-red-600">Remove or change the items marked above before you check out.</p>}
        <button className="btn-primary w-full" disabled={q.hasProblems || q.itemsMinor === 0} onClick={() => router.push('/checkout')}>Check out</button>
        <p className="text-xs text-slate-500">Each seller ships its own parcel, so you get one order per seller. Pay by cash on delivery or bank transfer.</p>
      </aside>
    </div>
  );
}
