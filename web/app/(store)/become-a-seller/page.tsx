'use client';
/**
 * The public page for someone thinking about selling here. Its job is to show the package prices,
 * so a seller can decide before signing up. Prices come from Admin > Packages, so changing a price
 * there changes this page with no code change.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { storeApi } from '@/lib/store';
import { money } from '@/lib/format';

type Card = {
  id: string;
  name: string;
  tagline: string | null;
  priceMinor: number | null;
  currency: string;
  per: string | null;
  isContactUs: boolean;
  isPopular: boolean;
  limits: string[];
  transactionFeePercent: number;
  pickupFeeMinor: number;
  features: { label: string; groupName: string | null; included: boolean; note: string | null }[];
};

const STEPS = [
  { title: 'Open an account', body: 'Tell us your brand name and email. It takes a minute and costs nothing.' },
  { title: 'We check your details', body: 'Our team reviews your business details. You can start adding products while you wait.' },
  { title: 'Pick a package', body: 'Choose the package that fits, then pay by bank transfer. We switch it on once the payment clears.' },
  { title: 'Start selling', body: 'Your store page goes live on 24Dokan and your products appear in the shop and in search.' },
];

export default function BecomeASellerPage() {
  const [cards, setCards] = useState<Card[] | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    storeApi<Card[]>('packages').then(setCards).catch(() => setFailed(true));
  }, []);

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
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link href="/register" className="btn-primary px-5 py-2.5">Open a seller account</Link>
          <a href="#packages" className="btn-secondary px-5 py-2.5">See the prices</a>
        </div>
        <p className="mt-3 text-sm text-slate-500">
          Already selling with us? <Link href="/login" className="text-brand hover:underline">Seller login</Link>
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

      {/* Packages and prices */}
      <section id="packages" className="scroll-mt-24 border-t border-slate-200 py-10">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900 md:text-3xl">Packages and prices</h2>
          <p className="mx-auto mt-3 max-w-2xl text-slate-600">
            Pick the package that matches how much you sell. You can move to a bigger one at any time.
          </p>
        </div>

        {failed && (
          <div className="mx-auto mt-8 max-w-xl rounded border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
            We could not load the prices just now. Please refresh the page, or{' '}
            <Link href="/register" className="font-medium underline">open an account</Link> and we will talk you through them.
          </div>
        )}

        {!cards && !failed && (
          <div className="mt-8 grid gap-5 md:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <div key={i} className="card h-80 animate-pulse bg-slate-100" />)}
          </div>
        )}

        {cards && cards.length === 0 && (
          <p className="mt-8 text-center text-slate-600">
            Our packages are being updated. <Link href="/register" className="text-brand hover:underline">Open an account</Link> and we will be in touch with the prices.
          </p>
        )}

        {cards && cards.length > 0 && (
          <div className={`mt-8 grid gap-5 md:grid-cols-2 ${cards.length >= 4 ? 'xl:grid-cols-4' : 'lg:grid-cols-3'}`}>
            {cards.map((c) => <PackageCard key={c.id} card={c} />)}
          </div>
        )}

        <p className="mt-6 text-center text-sm text-slate-500">
          Prices are in Malaysian Ringgit. The transaction fee is taken from each order before we settle it to you.
        </p>
      </section>

      {/* How it works */}
      <section className="border-t border-slate-200 py-10">
        <h2 className="text-center text-2xl font-bold text-slate-900 md:text-3xl">How you get started</h2>
        <ol className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {STEPS.map((s, i) => (
            <li key={s.title} className="card p-5">
              <div className="flex h-8 w-8 items-center justify-center rounded-full bg-brand-soft font-semibold text-brand">{i + 1}</div>
              <div className="mt-3 font-semibold text-slate-900">{s.title}</div>
              <p className="mt-1.5 text-sm text-slate-600">{s.body}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Close */}
      <section className="my-10 rounded border border-slate-200 bg-brand-soft px-6 py-10 text-center">
        <h2 className="text-2xl font-bold text-slate-900">Ready to open your store?</h2>
        <p className="mx-auto mt-3 max-w-xl text-slate-700">
          Signing up is free. You only pay once you have picked a package and we have switched it on.
        </p>
        <Link href="/register" className="btn-primary mt-6 px-5 py-2.5">Open a seller account</Link>
      </section>
    </div>
  );
}

function PackageCard({ card: c }: { card: Card }) {
  return (
    <div className={`card relative flex flex-col p-5 ${c.isPopular ? 'border-brand ring-1 ring-brand' : ''}`}>
      {c.isPopular && (
        <div className="absolute -top-3 left-5 rounded-full bg-brand px-2.5 py-0.5 text-xs font-medium text-white">Most popular</div>
      )}
      <div className="text-lg font-bold text-slate-900">{c.name}</div>
      {c.tagline && <p className="mt-1 text-sm text-slate-600">{c.tagline}</p>}

      <div className="mt-4">
        {c.isContactUs ? (
          <div className="text-2xl font-bold text-slate-900">Let&rsquo;s talk</div>
        ) : (
          <>
            <span className="text-3xl font-bold text-slate-900">{money(c.priceMinor, c.currency)}</span>
            {c.per && <span className="ml-1.5 text-sm text-slate-500">{c.per}</span>}
          </>
        )}
      </div>

      <dl className="mt-4 space-y-1.5 border-t border-slate-200 pt-4 text-sm">
        {c.limits.map((l) => (
          <div key={l} className="flex gap-2 text-slate-700"><Tick on /> <span>{l}</span></div>
        ))}
        <div className="flex gap-2 text-slate-700">
          <Tick on />
          <span>{c.transactionFeePercent > 0 ? `${c.transactionFeePercent}% transaction fee` : 'No transaction fee'}</span>
        </div>
        {c.pickupFeeMinor > 0 && (
          <div className="flex gap-2 text-slate-700"><Tick on /> <span>{money(c.pickupFeeMinor, c.currency)} per pickup</span></div>
        )}
      </dl>

      {c.features.length > 0 && (
        <ul className="mt-4 space-y-1.5 border-t border-slate-200 pt-4 text-sm">
          {c.features.map((f) => (
            <li key={f.label} className={`flex gap-2 ${f.included ? 'text-slate-700' : 'text-slate-400'}`}>
              <Tick on={f.included} />
              <span>
                {f.label}
                {f.note && <span className="text-slate-500"> ({f.note})</span>}
              </span>
            </li>
          ))}
        </ul>
      )}

      <Link href="/register" className={`mt-5 w-full ${c.isPopular ? 'btn-primary' : 'btn-secondary'}`}>
        {c.isContactUs ? 'Talk to us' : `Start with ${c.name}`}
      </Link>
    </div>
  );
}

/** A tick for something the package includes, a cross for something it does not. */
function Tick({ on }: { on: boolean }) {
  return (
    <span aria-hidden className={`mt-0.5 shrink-0 ${on ? 'text-brand' : 'text-slate-300'}`}>
      {on ? '✓' : '✕'}
    </span>
  );
}
