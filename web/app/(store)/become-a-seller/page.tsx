'use client';
/**
 * The public page for someone thinking about selling here. Its job is to show the package prices,
 * so a seller can decide before signing up. Prices come from Admin > Packages, so changing a price
 * there changes this page with no code change.
 */
import { Fragment, useEffect, useState } from 'react';
import Link from 'next/link';
import { storeApi } from '@/lib/store';
import { withBase } from '@/lib/base';
import { Pic } from '@/components/store';
import { currentCurrency } from '@/lib/format';
import { useActiveCurrencies } from '@/components/currency';
import { MainPage } from '@/components/MainPage';
import { DEFAULT_CONTENT, FLAGS, FX, LOGO_SIZES, type BenefitsContent, type CompareContent, type MarketItem, type MarketplacesContent, type PackageInfo, type PackagesContent } from '@/lib/packages-content';

type Card = { id: string; name: string };

type Cur = 'TRY' | 'MYR';
const roundHundred = (n: number) => Math.round(n / 100) * 100;
const fmt = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 });


const Frame = ({ children }: { children: React.ReactNode }) => <div className="mx-auto max-w-6xl">{children}</div>;

/** The parts of this page that the admin can move or hide under Website > Pages. The heading at the top is a normal text block. */
export default function BecomeASellerPage() {
  return (
    <Frame>
      <MainPage slug="become-a-seller" parts={{ 'seller-login': <SellerLogin />, packages: (c: any) => <Packages content={c} />, marketplaces: (c: any) => <Marketplaces content={c} />, compare: (c: any) => <Compare content={c} />, benefits: (c: any) => <Benefits content={c} /> }} />
    </Frame>
  );
}

function SellerLogin() {
  return (
    <p className="text-center text-sm text-slate-500">
      Already selling with us? <Link href="/login" className="text-brand hover:underline">Seller login</Link>
    </p>
  );
}

function Packages({ content }: { content?: PackagesContent }) {
  const C = { ...DEFAULT_CONTENT.packages, ...(content ?? {}) };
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
      <section id="packages" className="scroll-mt-24 border-t border-slate-200 py-10">
        <div className="text-center">
          <h2 className="text-2xl font-bold text-slate-900 md:text-3xl">{C.title}</h2>
          <p className="mx-auto mt-3 max-w-2xl text-slate-600">
            {C.subtitle}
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
          {C.cards.map((p) => <PackageCard key={p.id} info={p} cur={cur} tryPrice={tryPrice(p)} linkId={idFor(p)} />)}
        </div>

        <p className="mt-6 text-center text-sm text-slate-500">
          Lira prices are converted from ringgit at the rate of {rate.date} and rounded.
          {FLAGS.invoiceCurrency && <> You are invoiced in {FLAGS.invoiceCurrency}.</>}
        </p>
      </section>
  );
}

function Marketplaces({ content }: { content?: MarketplacesContent }) {
  const C = { ...DEFAULT_CONTENT.marketplaces, ...(content ?? {}) };
  return (
      <section className="border-t border-slate-200 py-10 text-center">
        <h2 className="text-2xl font-bold text-slate-900 md:text-3xl">{C.title}</h2>
        <p className="mx-auto mt-3 max-w-2xl text-slate-600">
          {C.text}
        </p>
        <ul className="mt-6 flex flex-wrap justify-center gap-3">
          {C.items.filter((m) => m.live || content || FLAGS.showComingSoonMarketplaces).map((m) => (
            <li key={m.name} className={`flex items-center rounded-full border px-5 py-2.5 text-sm font-medium ${m.live ? 'border-slate-300 bg-white text-slate-800' : 'border-dashed border-slate-300 bg-slate-50 text-slate-400'}`}>
              <MarketLogo item={m} />{!m.live && <span className="ml-2 text-xs font-normal">coming soon</span>}
            </li>
          ))}
        </ul>
      </section>
  );
}

function Compare({ content }: { content?: CompareContent }) {
  const C = { ...DEFAULT_CONTENT.compare, ...(content ?? {}) };
  return (
      <section className="border-t border-slate-200 py-10">
        <h2 className="text-center text-2xl font-bold text-slate-900 md:text-3xl">{C.title}</h2>
        <div className="mt-8 overflow-x-auto rounded-md border border-slate-200">
          <table className="w-full min-w-[640px] border-collapse text-sm">
            <thead>
              <tr className="bg-slate-50 text-left">
                <th className="sticky left-0 z-10 bg-slate-50 px-4 py-3 font-semibold text-slate-900">What you get</th>
                {C.cols.map((n, i) => <th key={i} className="px-4 py-3 text-center font-semibold text-slate-900">{n}</th>)}
              </tr>
            </thead>
            <tbody>
              {C.groups.map((g, gi) => (
                <Fragment key={gi}>
                  <tr><th colSpan={C.cols.length + 1} className="sticky left-0 bg-slate-100 px-4 py-2 text-left text-xs font-semibold uppercase tracking-wide text-slate-600">{g.group}</th></tr>
                  {g.rows.map((r, ri) => (
                    <tr key={ri} className="border-t border-slate-100">
                      <th scope="row" className="sticky left-0 z-10 bg-white px-4 py-2.5 text-left font-normal text-slate-700">{r.label}</th>
                      {r.v.map((v, i) => (
                        <td key={i} className="px-4 py-2.5 text-center text-slate-800">
                          {v === '✓' ? <span className="text-brand" aria-label="Included">✓</span> : v === '–' || v === '' ? <span className="text-slate-300" aria-label="Not included">–</span> : v}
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
  );
}

function Benefits({ content }: { content?: BenefitsContent }) {
  const items = (content ?? DEFAULT_CONTENT.benefits).items;
  return (
      <section className="grid gap-4 border-t border-slate-200 py-10 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((b) => (
          <div key={b.h} className="card p-5">
            <div className="font-semibold text-slate-900">{b.h}</div>
            <p className="mt-2 text-sm text-slate-600">{b.p}</p>
          </div>
        ))}
      </section>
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

/**
 * A marketplace's logo. The admin uploads it under Website > Pages. Without an upload, a file in web/public/marketplaces/
 * named after the marketplace (shopee.png, tiktok-shop.png) is used, and without that the name is shown as text.
 */
function MarketLogo({ item }: { item: MarketItem }) {
  const [missing, setMissing] = useState(false);
  const file = item.name.toLowerCase().replace(/\s+/g, '-');
  const grey = item.live ? '' : 'opacity-40 grayscale';
  const h = (LOGO_SIZES[item.size ?? ''] ?? LOGO_SIZES.S).px;
  if (item.logoMediaId) return <Pic id={item.logoMediaId} fit alt={item.name} className={grey} style={{ height: h, width: h * 4 }} />;
  if (missing) return <span>{item.name}</span>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={withBase(`/marketplaces/${file}.png`)} alt={item.name} style={{ height: h }} className={`w-auto max-w-[480px] object-contain ${grey}`} onError={() => setMissing(true)} />
  );
}
