'use client';
import { PoweredBy } from '@/components/PoweredBy';
import { CurrencySwitch } from '@/components/currency';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ReactNode, useEffect, useState } from 'react';
import { storeApi, useCart, useCustomer } from '@/lib/store';
import { money } from '@/lib/format';
import { withBase } from '@/lib/base';

// ---------- pictures ----------
// Picture links are signed and expire, so keep them for a few minutes and share them between cards.
const urls = new Map<string, { url: string; at: number }>();
const inflight = new Map<string, Promise<string>>();
async function pictureUrl(id: string): Promise<string> {
  const hit = urls.get(id);
  if (hit && Date.now() - hit.at < 4 * 60_000) return hit.url;
  let p = inflight.get(id);
  if (!p) { p = storeApi<{ url: string }>(`media/${id}/url`).then((r) => { urls.set(id, { url: r.url, at: Date.now() }); return r.url; }).finally(() => inflight.delete(id)); inflight.set(id, p); }
  return p;
}
/** The signed link for a picture, for the places that need it as a background rather than an <img>. */
export function usePictureUrl(id?: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { setUrl(null); if (id) pictureUrl(id).then(setUrl).catch(() => setUrl(null)); }, [id]);
  return url;
}

/** `fit` shows the whole picture at its own size (never enlarged past it), centred, so small photos stay sharp instead of being stretched to fill the box. */
export function Pic({ id, className = '', alt = '', fit = false, style }: { id?: string | null; className?: string; alt?: string; fit?: boolean; style?: React.CSSProperties }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => { setUrl(null); setFailed(false); if (id) pictureUrl(id).then(setUrl).catch(() => setFailed(true)); }, [id]);
  if (!id || failed) return <div className={`grid place-items-center bg-slate-100 text-xs text-slate-400 ${className}`}>No photo</div>;
  if (!url) return <div className={`animate-pulse bg-slate-100 ${className}`} />;
  // Positioned inside the box so max-h/max-w measure the box, not the picture: a big photo shrinks to fit, a small one is not enlarged.
  if (fit) return <div className={`relative ${className}`} style={style}><img src={url} alt={alt} className="absolute inset-0 m-auto h-auto max-h-full w-auto max-w-full object-contain" /></div>;
  return <img src={url} alt={alt} className={`object-cover ${className}`} loading="lazy" />;
}

// ---------- price ----------
export function Price({ now, was, from, big }: { now: number; was?: number | null; from?: boolean; big?: boolean }) {
  return (
    <span className="inline-flex flex-wrap items-baseline gap-x-2">
      <span className={`font-semibold ${was ? 'text-red-600' : 'text-slate-900'} ${big ? 'text-2xl' : ''}`}>{from ? 'From ' : ''}{money(now)}</span>
      {was ? <span className={`text-slate-400 line-through ${big ? 'text-base' : 'text-xs'}`}>{money(was)}</span> : null}
    </span>
  );
}

export function ProductCard({ p }: { p: any }) {
  const off = p.compareAtMinor ? Math.round((1 - p.priceMinor / p.compareAtMinor) * 100) : 0;
  return (
    <Link href={`/p/${p.slug || p.id}`} className="group block overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-700 transition hover:shadow-md">
      <div className="relative aspect-square overflow-hidden bg-white">
        <Pic id={p.mediaId} alt={p.name} fit className="h-full w-full bg-white transition group-hover:scale-105" />
        {off > 0 && <span className="absolute left-2 top-2 rounded bg-red-600 px-1.5 py-0.5 text-xs font-semibold text-white">-{off}%</span>}
        {!p.inStock && <span className="absolute right-2 top-2 rounded bg-slate-900/75 px-1.5 py-0.5 text-xs font-medium text-white">Sold out</span>}
      </div>
      <div className="space-y-1 p-3">
        <div className="line-clamp-2 min-h-[2.5rem] text-sm text-slate-800">{p.name}</div>
        <Price now={p.priceMinor} was={p.compareAtMinor} from={p.priceVaries} />
        <div className="truncate text-xs text-slate-500">{p.seller.name}</div>
      </div>
    </Link>
  );
}

export function Grid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-7">{children}</div>;
}

export function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (n: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="mt-6 flex items-center justify-center gap-3 text-sm">
      <button className="btn-secondary" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages}</span>
      <button className="btn-secondary" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

// ---------- page frame ----------
function SearchBox() {
  const router = useRouter();
  const [q, setQ] = useState('');
  return (
    <form className="flex flex-1" onSubmit={(e) => { e.preventDefault(); router.push(q.trim() ? `/shop?search=${encodeURIComponent(q.trim())}` : '/shop'); }}>
      <input className="input rounded-r-none" placeholder="Search products, brands and stores" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search" />
      <button className="btn-primary rounded-l-none" type="submit">Search</button>
    </form>
  );
}

/** The bar under the header: every top-level category, with its sub-categories in a drop-down panel (hover, or tap on a phone). */
function CategoryBar({ cats }: { cats: any[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const router = useRouter();
  const cur = cats.find((c) => c.id === open);
  return (
    <div className="relative border-t border-slate-100 bg-slate-50" onMouseLeave={() => setOpen(null)}>
      <nav className="w-full flex items-center gap-1 overflow-x-auto px-4 md:px-8 text-sm" aria-label="Categories">
        <Link href="/shop" className="whitespace-nowrap rounded px-3 py-2.5 font-semibold text-slate-800 hover:bg-white hover:text-brand">All products</Link>
        {cats.map((c) => (
          <button key={c.id} onMouseEnter={() => setOpen(c.children.length ? c.id : null)} onFocus={() => setOpen(c.children.length ? c.id : null)}
            onClick={() => (c.children.length && open !== c.id ? setOpen(c.id) : router.push(`/shop?categoryId=${c.id}`))}
            className={`whitespace-nowrap rounded px-3 py-2.5 ${open === c.id ? 'bg-white text-brand' : 'text-slate-700 hover:bg-white hover:text-brand'}`} aria-expanded={open === c.id}>
            {c.name}{c.children.length > 0 && <span className="ml-1 text-xs text-slate-400">▾</span>}
          </button>
        ))}
        <span className="ml-auto flex shrink-0 gap-1 pl-4">
          <Link href="/campaigns" className="whitespace-nowrap rounded px-3 py-2.5 text-red-600 hover:bg-white">Campaigns</Link>
          <Link href="/stores" className="whitespace-nowrap rounded px-3 py-2.5 text-slate-700 hover:bg-white hover:text-brand">Stores</Link>
        </span>
      </nav>
      {cur && (
        <div className="absolute inset-x-0 top-full z-40 border-b border-slate-200 bg-white shadow-lg">
          <div className="w-full grid gap-x-8 gap-y-4 px-4 md:px-8 py-5 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2 lg:col-span-4"><Link href={`/shop?categoryId=${cur.id}`} onClick={() => setOpen(null)} className="font-semibold">All {cur.name} <span className="font-normal text-slate-400">({cur.productCount})</span></Link></div>
            {cur.children.map((k: any) => (
              <div key={k.id}>
                <Link href={`/shop?categoryId=${k.id}`} onClick={() => setOpen(null)} className="font-medium text-slate-900 hover:text-brand">{k.name}</Link>
                <ul className="mt-1 space-y-1">{k.children.slice(0, 6).map((g: any) => <li key={g.id}><Link href={`/shop?categoryId=${g.id}`} onClick={() => setOpen(null)} className="text-sm text-slate-600 hover:text-brand">{g.name}</Link></li>)}</ul>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function StoreHeader() {
  const { user, logout } = useCustomer();
  const { count } = useCart();
  const [cats, setCats] = useState<any[]>([]);
  useEffect(() => { storeApi<any[]>('categories').then(setCats).catch(() => {}); }, []);
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white">
      <div className="w-full flex flex-wrap items-center gap-x-4 gap-y-2 px-4 md:px-8 py-3">
        <Link href="/" aria-label="24Dokan home" className="shrink-0"><img src={withBase('/logo.png')} alt="24Dokan" width={168} height={36} className="h-9 w-auto" /><PoweredBy /></Link>
        <div className="order-3 flex w-full md:order-none md:w-auto md:flex-1"><SearchBox /></div>
        <nav className="ml-auto flex items-center gap-4 text-sm">
          <Link href="/become-a-seller" className="hidden text-slate-700 hover:text-brand lg:inline">Sell on 24Dokan</Link>
          <CurrencySwitch />
          {user ? (
            <>
              <Link href="/account" className="text-slate-700 hover:text-brand">Hi, {user.name.split(' ')[0]}</Link>
              <Link href="/account/orders" className="hidden text-slate-700 hover:text-brand sm:inline">My orders</Link>
              <button className="btn-secondary btn-sm whitespace-nowrap font-medium" onClick={logout}>Log out</button>
            </>
          ) : (
            <><Link href="/account/login" className="text-slate-700 hover:text-brand">Log in</Link><Link href="/account/register" className="btn-secondary btn-sm">Sign up</Link></>
          )}
          <Link href="/cart" className="relative rounded px-2 py-1 text-slate-700 hover:text-brand" aria-label="Basket">
            Basket{count > 0 && <span className="ml-1 rounded-full bg-brand px-1.5 py-0.5 text-xs text-white">{count}</span>}
          </Link>
        </nav>
      </div>
      <CategoryBar cats={cats} />
    </header>
  );
}

export function StoreFooter() {
  return (
    <footer className="mt-12 border-t border-slate-200 bg-white">
      <div className="w-full grid gap-6 px-4 md:px-8 py-8 text-sm text-slate-600 sm:grid-cols-3">
        <div><div className="mb-2"><img src={withBase('/logo.png')} alt="24Dokan" width={140} height={30} className="h-7 w-auto" /><PoweredBy /></div>Shop from many local sellers in one basket. Pay by cash on delivery or bank transfer.</div>
        <div><div className="mb-2 font-semibold text-slate-800">Shopping</div>
          <ul className="space-y-1"><li><Link href="/shop">All products</Link></li><li><Link href="/account/orders">My orders</Link></li><li><Link href="/cart">Basket</Link></li><li><Link href="/campaigns">Campaigns</Link></li><li><Link href="/stores">Stores</Link></li></ul></div>
        <div><div className="mb-2 font-semibold text-slate-800">Sell with us</div>
          <ul className="space-y-1"><li><Link href="/become-a-seller">Packages and prices</Link></li><li><Link href="/register">Open a seller account</Link></li><li><Link href="/login">Seller and staff login</Link></li></ul></div>
      </div>
    </footer>
  );
}

/** Message shown when a page needs a shopper account. */
export function NeedLogin({ next }: { next: string }) {
  return (
    <div className="mx-auto max-w-md rounded-lg border border-slate-200 bg-white p-8 text-center">
      <p className="mb-4 text-slate-700">Please log in to continue.</p>
      <Link className="btn-primary" href={`/account/login?next=${encodeURIComponent(next)}`}>Log in</Link>
      <p className="mt-3 text-sm text-slate-500">New here? <Link href={`/account/register?next=${encodeURIComponent(next)}`}>Create an account</Link></p>
    </div>
  );
}

export const ORDER_LABEL: Record<string, string> = { TO_PACK: 'Being prepared', PACKED: 'Packed', WAITING_PICKUP: 'Waiting for the courier', SHIPPED: 'On its way', CANCELLED: 'Cancelled' };
export const PAY_LABEL: Record<string, string> = { COD: 'Cash on delivery', BANK_TRANSFER: 'Bank transfer' };
