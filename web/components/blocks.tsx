'use client';
import Link from 'next/link';
import { isExternal, safeHref } from '@/lib/safe-link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Grid, Pic, ProductCard, usePictureUrl } from '@/components/store';
import { storeApi } from '@/lib/store';
import { withBase } from '@/lib/base';

// Draws the blocks of a page built in Admin > Website. The server sends each block with its data.
// `preview` is used by the admin: it also shows switched-off blocks and banners that are not live, with a label.

const tag = (text: string) => <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-normal text-amber-800">{text}</span>;

function Heading({ title, href, preview, off }: { title?: string | null; href?: string; preview?: boolean; off?: boolean }) {
  if (!title && !off) return null;
  return (
    <div className="mb-3 flex items-baseline justify-between">
      <h2 className="text-lg font-semibold text-slate-900">{title}{preview && off && tag('Hidden on the shop')}</h2>
      {safeHref(href) && <Link href={safeHref(href)!} className="text-sm">See all</Link>}
    </div>
  );
}

function BannerCard({ b, preview }: { b: any; preview?: boolean }) {
  // An uploaded picture is the usual case; imageUrl is only for banners made before uploading existed.
  const uploaded = usePictureUrl(b.mediaId);
  const picture = uploaded || b.imageUrl || null;
  const body = (
    <div className="relative flex h-full min-h-[11rem] flex-col justify-center overflow-hidden rounded-lg px-6 py-8 text-white md:min-h-[16rem] md:px-12" style={{ background: b.colour || '#0f766e', backgroundImage: picture ? `url(${picture})` : undefined, backgroundSize: 'cover', backgroundPosition: 'center' }}>
      {picture && <div className="absolute inset-0 bg-gradient-to-r from-black/60 via-black/25 to-transparent" />}
      <div className="relative text-2xl font-bold drop-shadow md:text-4xl">{b.title}</div>
      {b.subtitle && <div className="relative mt-2 text-sm opacity-95 drop-shadow md:text-lg">{b.subtitle}</div>}
      {preview && b.live === false && <span className="absolute right-2 top-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-800">Not live now</span>}
    </div>
  );
  // Anything that is not a plain page link or an http(s) address is drawn as a picture with no link
  // at all, so a "javascript:" link saved by someone with access to the banners cannot run here.
  const href = preview ? null : safeHref(b.linkUrl);
  if (!href) return body;
  const click = () => { storeApi(`banners/${b.id}/click`, { method: 'POST', body: {} }).catch(() => {}); };
  return isExternal(href)
    ? <a href={href} onClick={click} rel="noopener noreferrer nofollow" className="block text-white">{body}</a>
    : <Link href={href} onClick={click} className="block text-white">{body}</Link>;
}

function Banners({ block, preview }: { block: any; preview?: boolean }) {
  const list: any[] = block.data ?? [];
  const [i, setI] = useState(0);
  const slider = block.config.layout === 'SLIDER' && list.length > 1;
  useEffect(() => {
    if (!slider) return;
    const t = setInterval(() => setI((x) => (x + 1) % list.length), 5000);
    return () => clearInterval(t);
  }, [slider, list.length]);
  if (!list.length) return preview ? <p className="rounded border border-dashed border-slate-300 p-4 text-sm text-slate-500">No banners to show here yet.</p> : null;
  if (!slider) return <div className={`grid gap-3 ${list.length > 1 ? 'md:grid-cols-2' : ''}`}>{list.map((b) => <BannerCard key={b.id} b={b} preview={preview} />)}</div>;
  const cur = list[Math.min(i, list.length - 1)];
  return (
    <div>
      <BannerCard b={cur} preview={preview} />
      <div className="mt-2 flex justify-center gap-2">{list.map((b, k) => <button key={b.id} aria-label={`Banner ${k + 1}`} onClick={() => setI(k)} className={`h-2 w-2 rounded-full ${k === i ? 'bg-brand' : 'bg-slate-300'}`} />)}</div>
    </div>
  );
}

/** Where "See all" goes when nobody typed a link: the shop page for the same list. */
function seeAllFor(c: any): string | undefined {
  if (c?.source === 'NEW') return '/shop?sort=newest';
  if (c?.source === 'SALE') return '/shop?onSale=1';
  if (c?.source === 'CATEGORY' && c.categoryId) return `/shop?categoryId=${c.categoryId}`;
  return undefined;
}

function Products({ block, preview }: { block: any; preview?: boolean }) {
  const items: any[] = block.data ?? [];
  if (!items.length) return preview ? <><Heading title={block.title} preview off={block.inactive} /><p className="rounded border border-dashed border-slate-300 p-4 text-sm text-slate-500">No products match this block right now.</p></> : null;
  return (
    <>
      <Heading title={block.title} href={block.config.seeAllUrl || seeAllFor(block.config)} preview={preview} off={block.inactive} />
      {block.config.layout === 'ROW'
        ? <div className="flex gap-3 overflow-x-auto pb-2">{items.map((p) => <div key={p.id} className="w-44 shrink-0 sm:w-52"><ProductCard p={p} /></div>)}</div>
        : <Grid>{items.map((p) => <ProductCard key={p.id} p={p} />)}</Grid>}
    </>
  );
}

function Categories({ block, preview }: { block: any; preview?: boolean }) {
  const items: any[] = block.data ?? [];
  if (!items.length) return null;
  return (
    <>
      <Heading title={block.title} preview={preview} off={block.inactive} />
      {block.config.style === 'TILES'
        ? <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">{items.map((c) => <Link key={c.id} href={`/shop?categoryId=${c.id}`} className="rounded-lg border border-slate-200 bg-white p-4 text-center text-sm font-medium text-slate-800 hover:border-brand hover:text-brand">{c.name}<div className="text-xs font-normal text-slate-400">{c.productCount} items</div></Link>)}</div>
        : <div className="flex flex-wrap gap-2">{items.map((c) => <Link key={c.id} href={`/shop?categoryId=${c.id}`} className="rounded-full border border-slate-200 bg-white px-4 py-1.5 text-sm text-slate-700 hover:border-brand hover:text-brand">{c.name} <span className="text-slate-400">{c.productCount}</span></Link>)}</div>}
    </>
  );
}

function Stores({ block, preview }: { block: any; preview?: boolean }) {
  const items: any[] = block.data ?? [];
  if (!items.length) return null;
  return (
    <>
      <Heading title={block.title} href="/stores" preview={preview} off={block.inactive} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {items.map((s) => (
          <Link key={s.id} href={`/stores/${s.slug}`} className="group overflow-hidden rounded-lg border border-slate-200 bg-white text-slate-700 hover:shadow-md">
            <div className="h-20 bg-brand-soft"><Pic id={s.bannerMediaId} className="h-full w-full" /></div>
            <div className="-mt-6 flex items-end gap-3 px-3 pb-3"><Pic id={s.logoMediaId} className="h-12 w-12 shrink-0 rounded-full border-2 border-white" /><div className="min-w-0 pt-6"><div className="truncate font-medium text-slate-900">{s.name}</div><div className="text-xs text-slate-500">{s.productCount} products</div></div></div>
          </Link>
        ))}
      </div>
    </>
  );
}

const PRELUDE = `(function(){var n=0,p={};window.addEventListener('message',function(e){var m=e.data;if(m&&m.t==='res'&&p[m.id]){m.ok?p[m.id].ok(m.data):p[m.id].no(new Error(m.error));delete p[m.id]}});window.dokan={get:function(u){return new Promise(function(ok,no){var id=++n;p[id]={ok:ok,no:no};parent.postMessage({t:'get',id:id,path:u},'*')})},go:function(u){parent.postMessage({t:'go',path:u},'*')},resize:function(h){parent.postMessage({t:'resize',h:h},'*')}}})();`;
/** Only read-only, public shop endpoints can be called from a widget. */
export const WIDGET_GET = /^\/api\/store\/(pages|categories|products|filters|sellers|campaigns|media)(\/[A-Za-z0-9_\-.]+)*(\?[A-Za-z0-9_\-.=&%,:+]*)?$/;
export const widgetDoc = (w: { html: string; css: string; js: string }) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>${w.css.replace(/<\/style/gi, '<\\/style')}</style></head><body>${w.html}<script>${PRELUDE}</script><script>${w.js.replace(/<\/script/gi, '<\\/script')}</script></body></html>`;

/** Runs a developer's widget in a sandboxed frame. The frame cannot reach this page, cookies or the shopper's login; it can only ask this page for public data. */
export function WidgetFrame({ w }: { w: { html: string; css: string; js: string; heightPx: number } }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const router = useRouter();
  const [h, setH] = useState(w.heightPx);
  useEffect(() => setH(w.heightPx), [w.heightPx]);
  useEffect(() => {
    const onMsg = async (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      const m = e.data ?? {};
      const reply = (x: object) => ref.current?.contentWindow?.postMessage({ t: 'res', id: m.id, ...x }, '*');
      if (m.t === 'get') {
        if (typeof m.path !== 'string' || m.path.includes('..') || !WIDGET_GET.test(m.path)) return reply({ ok: false, error: 'This address cannot be read from a widget' });
        // credentials: 'omit' is the part that matters: even if the address check above were ever got
        // round, the request carries no login, so a widget can only ever read what a passer-by can.
        try {
          const r = await fetch(withBase(m.path), { credentials: 'omit' });
          reply(r.ok ? { ok: true, data: await r.json() } : { ok: false, error: `Request failed (${r.status})` });
        } catch { reply({ ok: false, error: 'Network error' }); }
      } else if (m.t === 'go' && typeof m.path === 'string' && /^\/[^/\\]/.test(m.path)) router.push(m.path);
      else if (m.t === 'resize') { const n = Number(m.h); if (Number.isFinite(n)) setH(Math.max(40, Math.min(1600, Math.round(n)))); }
    };
    window.addEventListener('message', onMsg);
    return () => window.removeEventListener('message', onMsg);
  }, [router]);
  return <iframe ref={ref} title="Custom widget" sandbox="allow-scripts" srcDoc={widgetDoc(w)} style={{ height: h }} className="w-full rounded-lg border-0 bg-white" />;
}

function TextBlock({ block }: { block: any }) {
  const c = block.config;
  return <div className={`rounded-lg bg-white p-6 ${c.align === 'CENTER' ? 'text-center' : ''}`}>{c.heading && <h2 className="text-xl font-semibold text-slate-900">{c.heading}</h2>}{c.body && <p className="mt-2 whitespace-pre-line text-slate-600">{c.body}</p>}</div>;
}

function renderPart(part: React.ReactNode | ((content: any) => React.ReactNode) | undefined, content: any): React.ReactNode {
  return typeof part === 'function' ? part(content) : part;
}

export function BlockView({ block, preview, parts }: { block: any; preview?: boolean; parts?: Record<string, React.ReactNode | ((content: any) => React.ReactNode)> }) {
  let inner: React.ReactNode = null;
  switch (block.type) {
    case 'BANNERS': inner = <Banners block={block} preview={preview} />; break;
    case 'PRODUCTS': inner = <Products block={block} preview={preview} />; break;
    case 'CATEGORIES': inner = <Categories block={block} preview={preview} />; break;
    case 'STORES': inner = <Stores block={block} preview={preview} />; break;
    case 'TEXT': inner = <TextBlock block={block} />; break;
    case 'BUILTIN': inner = renderPart(parts?.[block.config?.part], block.config?.content) ?? (preview ? <p className="rounded border border-dashed border-slate-300 p-4 text-sm text-slate-500">Built-in part of this page: {BUILTIN_LABEL[block.config?.part] ?? block.config?.part}</p> : null); break;
    case 'WIDGET': inner = block.data ? <WidgetFrame w={block.data} /> : preview ? <p className="rounded border border-dashed border-slate-300 p-4 text-sm text-slate-500">This widget is switched off or was deleted.</p> : null; break;
  }
  if (inner === null) return null;
  return <section className={`mt-6 first:mt-0 ${preview && block.inactive ? 'opacity-50' : ''}`}>{inner}</section>;
}

/** Names of the built-in parts of the main pages, shown in the preview and in the builder. */
export const BUILTIN_LABEL: Record<string, string> = {
  'seller-login': 'Seller login link', packages: 'Packages and prices', marketplaces: 'Choose your marketplaces', compare: 'Compare packages', benefits: 'What a seller gets',
  'stores-list': 'List of all stores', 'campaigns-list': 'List of campaigns', 'shop-main': 'Product search and filters',
};

export function PageView({ page, preview, parts }: { page: any; preview?: boolean; parts?: Record<string, React.ReactNode | ((content: any) => React.ReactNode)> }) {
  return <>{page.blocks.map((b: any) => <BlockView key={b.id} block={b} preview={preview} parts={parts} />)}</>;
}
