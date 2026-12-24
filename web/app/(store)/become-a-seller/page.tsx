'use client';
/**
 * The public page for someone thinking about selling here. Its job is to show the package prices,
 * so a seller can decide before signing up. Prices come from Admin > Packages, so changing a price
 * there changes this page with no code change.
 */
import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { storeApi } from '@/lib/store';
import { currentCurrency } from '@/lib/format';
import { useActiveCurrencies } from '@/components/currency';
import { COMPARE, FLAGS, FX, INCLUDED, MARKETPLACES, PACKAGES, type PackageInfo } from '@/lib/packages-content';

type Card = { id: string; name: string };

type Cur = 'TRY' | 'MYR';
const roundHundred = (n: number) => Math.round(n / 100) * 100;
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });

export default function BecomeASellerPage() {
  const [cards, setCards] = useState<Card[]>([]);
  const [cur, setCur] = useState<Cur>('TRY');
  const list = useActiveCurrencies();

  // The ids of the live packages, so the buttons open sign-up with the right one chosen.
  useEffect(() => { storeApi<Card[]>('packages').then((c) => setCards(Array.isArray(c) ? c : [])).catch(() => {}); }, []);
  useEffect(() => { if (currentCurrency() === 'MYR') setCur('MYR'); }, []);

  // The lira rate is the one kept in Admin > Currencies, so it can change without a deploy. The brief's rate is the fallback.
  const lira = list.find((r) => r.code === 'TRY' && r.rateToBase > 0);
  const rate = lira ? { value: 1 / (lira.rateToBase), date: 'today' } : { value: FX.MYR_TRY, date: FX.date };
  const tryPrice = (p: PackageInfo) => (p.priceMyr === null ? null : lira ? roundHundred(p.priceMyr * rate.value) : p.priceTry);
  const idFor = (p: PackageInfo) => cards.find((c) => c.name.trim().toLowerCase() === p.name.toLowerCase())?.id;

  return (
    <div className="mx-auto max-w-6xl">
      {/* Why sell here */}
      <section className="py-10 text-center md:py-16">
        <h1 className="text-3xl font-bold text-slate-900 md:text-5xl">Sell on 24Dokan</h1>
        <p className="mx-auto mt-4 max-w-2xl text-slate-600 md:text-lg">
          Put your products in front of shoppers who are already buying from local sellers. You get your own store
          page, your own prices and your own stock, in a marketplace that handles the basket, the checkout and the
          payment for you.
        </p>
        <p className="mt-6 text-sm text-slate-500">
          Already selling with us? <Link href="/login" className="text-brand hover:underline">Seller login</Link>
        </p>
      </section>

      {/* Packages and prices */}
      <section id="packages" className="scroll-mt-24 border-t border-slate-200 py-10">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900 md:text-3xl">Packages and prices</h2>
          <p className="mx-auto mt-3 max-w-2xl text-slate-600">
            Every package works the same way: you send stock to our Kuala Lumpur warehouse, we list it and sell it, and we pay you every week.
            Each step up adds more marketplace stores and more of our team working on your brand.
          </p>
          <div className="mt-5 inline-flex rounded-md border border-slate-300 p-0.5 text-sm" role="group" aria-label="Show prices in">
            {(['TRY', 'MYR'] as Cur[]).map((c) => (
              <button key={c} type="button" onClick={() => setCur(c)} aria-pressed={cur === c}
                className={`rounded px-3 py-1 font-medium ${cur === c ? 'bg-brand text-white' : 'text-slate-600 hover:bg-slate-100'}`}>
                {c === 'TRY' ? '₺ TRY' : 'RM MYR'}
              </button>
            ))}
          </div>
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
          {PACKAGES.map((p) => <PackageCard key={p.id} info={p} cur={cur} tryPrice={tryPrice(p)} linkId={idFor(p)} />)}
        </div>

        <p className="mt-6 text-center text-sm text-slate-500">
          Lira prices are converted from ringgit at the rate of {rate.date} and rounded.
          {FLAGS.invoiceCurrency && <> You are invoiced in {FLAGS.invoiceCurrency}.</>}
        </p>
      </section>

      {/* Choose your marketplaces */}
      <section className="border-t border-slate-200 py-10 text-center">
        <h2 className="text-2xl font-bold text-slate-900 md:text-3xl">Choose your marketplaces</h2>
        <p className="mx-auto mt-3 max-w-2xl text-slate-600">
          Your 24Dokan store always counts as one of your stores. You choose the others with us from the marketplaces below.
        </p>
        <ul className="mt-6 flex flex-wrap justify-center gap-3">
          {MARKETPLACES.filter((m) => m.live || FLAGS.showComingSoonMarketplaces).map((m) => (
            <li key={m.name} className={`rounded-full border px-4 py-2 text-sm font-medium ${m.live ? 'border-slate-300 bg-white text-slate-800' : 'border-dashed border-slate-300 bg-slate-50 text-slate-400'}`}>
              {m.name}{!m.live && <span className="ml-2 text-xs font-normal">coming soon</span>}
            </li>
          ))}
        </ul>
      </section>

      {/* Compare packages */}
      <section className="border-t border-slate-200 py-10">
        <h2 className="text-center text-2xl font-bold text-slate-900 md:text-3xl">Compare packages</h2>
        <div className="mt-8 overflow-x-auto rounded-md border border-slate-200">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3 font-semibold text-slate-900">What you get</th>
                {PACKAGES.map((p) => <th key={p.id} className="px-4 py-3 text-center font-semibold text-slate-900">{p.name}</th>)}
              </tr>
            </thead>
            <tbody>
              {COMPARE.map((g) => (
                <Fragment key={g.group}>
                  <tr><th colSpan={5} className="sticky left-0 bg-slate-100 px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">{g.group}</th></tr>
                  {g.rows.map((r) => (
                    <tr key={r.label} className="border-t border-slate-100">
                      <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-normal text-slate-700">{r.label}</th>
                      {r.v.map((v, i) => (
                        <td key={i} className="px-4 py-2.5 text-center text-slate-800">
                          {v === true ? <span className="text-brand" aria-label="Included">✓</span> : v === false ? <span className="text-slate-300" aria-label="Not included">–</span> : v}
                        </td>
                      ))}
                    </tr>
                  ))}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Included in every package */}
      <section className="border-t border-slate-200 py-10">
        <h2 className="text-center text-2xl font-bold text-slate-900 md:text-3xl">Included in every package</h2>
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {INCLUDED.map((i) => (
            <div key={i.title} className="card p-5">
              <div className="font-semibold text-slate-900">
                {i.title}
                {i.myr !== undefined && <span> {cur === 'TRY' ? `₺${fmt(Math.round(i.myr * rate.value))}` : `RM ${fmt(i.myr)}`} {i.unit}</span>}
              </div>
              {i.myr !== undefined && cur === 'TRY' && <div className="text-xs text-slate-500">(RM {fmt(i.myr)})</div>}
              <p className="mt-2 text-sm text-slate-600">{i.text}</p>
            </div>
          ))}
        </div>
        <p className="mt-6 text-center text-sm text-slate-500">
          Marketplace commission is already built into the selling price on every channel. 24Dokan takes no commission on top.
        </p>
      </section>

      {/* What a seller gets */}
      <section className="grid gap-4 border-t border-slate-200 py-10 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { h: 'Your own store page', p: 'A page with your banner, your logo and everything you sell, at its own address shoppers can share.' },
          { h: 'One basket, many sellers', p: 'Shoppers buy from you and from other sellers in one go. You only ever handle your own orders.' },
          { h: 'Stock that adds up', p: 'Products, variations, warehouses and stock movements, so what the shop shows is what you actually have.' },
          { h: 'Paid out on a schedule', p: 'We collect the money, take the agreed fee and settle the rest to your bank account.' },
        ].map((b) => (
          <div key={b.h} className="card p-5">
            <div className="font-semibold text-slate-900">{b.h}</div>
            <p className="mt-2 text-sm text-slate-600">{b.p}</p>
          </div>
        ))}
      </section>

    </div>
  );
}

function PackageCard({ info: p, cur, tryPrice, linkId }: { info: PackageInfo; cur: Cur; tryPrice: number | null; linkId?: string }) {
  const custom = p.priceMyr === null;
  return (
    <div className={`card relative flex flex-col p-5 ${p.popular ? 'border-brand ring-1 ring-brand' : ''}`}>
      {p.popular && <div className="absolute -top-3 left-5 rounded-full bg-brand px-2.5 py-0.5 text-xs font-medium text-white">Most popular</div>}
      <div className="text-lg font-bold text-slate-900">{p.name}</div>
      <p className="mt-1 text-sm text-slate-600">{p.tagline}</p>

      <div className="mt-4 flex h-16 flex-col justify-end">
        {custom ? (
          <div className="text-2xl font-bold text-slate-900">Let&rsquo;s talk</div>
        ) : (
          <>
            <div>
              <span className="text-3xl font-bold text-slate-900">{cur === 'TRY' && tryPrice !== null ? `₺${fmt(tryPrice)}` : `RM ${fmt(p.priceMyr!)}`}</span>
              <span className="ml-1.5 text-sm text-slate-500">per year</span>
            </div>
            {cur === 'TRY' && <div className="text-xs text-slate-500">RM {fmt(p.priceMyr!)}</div>}
          </>
        )}
      </div>

      <Link href={linkId ? `/register?package=${linkId}` : '/register'} className={`mt-4 w-full ${p.popular ? 'btn-primary' : 'btn-secondary'}`}>{p.cta}</Link>

      <div className="mt-4 rounded bg-red-50 p-3 text-sm text-slate-700"><b className="text-slate-900">Best for:</b> {p.bestFor}</div>
      <div className="mt-3 rounded border border-red-300 px-3 py-2 text-sm font-bold text-slate-900">{p.storesLabel}</div>

      <ul className="mt-4 space-y-1.5 border-t border-slate-200 pt-4 text-sm">
        {p.features.map((f) => (
          <li key={f} className="flex gap-2 text-slate-700"><Tick on /> <span>{f}</span></li>
        ))}
      </ul>
    </div>
  );
}

/** A tick for something the package includes, a cross for something it does not. */
function Tick({ on }: { on?: boolean }) {
  return (
    <span aria-hidden className="mt-0.5 shrink-0 text-brand">
      ✓
    </span>
  );
}
